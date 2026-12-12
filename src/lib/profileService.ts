import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  where,
} from 'firebase/firestore'
import type {
  AttemptType,
  DuelOutcome,
  GameMode,
  PlayerProfile,
  TestAttempt,
} from '../types/quiz'
import { db, ensureAuthUid, isFirebaseConfigured } from './firebase'
import { emailToDocId, normalizeEmail } from './storage'

export interface RecordAttemptInput {
  attemptId: string
  email: string
  nickname: string
  type: AttemptType
  mode: GameMode
  roomId: string | null
  roundNumber: number | null
  opponentNickname: string | null
  opponentEmail: string | null
  duelOutcome: DuelOutcome | null
  totalQuestions: number
  correctCount: number
  errorCount: number
  maxErrorsAllowed: number
  passed: boolean
  elapsedSeconds: number
  questionIds: number[]
  completedAt?: number
}

function createEmptyProfile(email: string, nickname: string, now: number): PlayerProfile {
  return {
    email,
    nickname: nickname.trim().slice(0, 24),
    createdAt: now,
    lastActiveAt: now,
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
    duelTests: 0,
    duelWins: 0,
    duelLosses: 0,
    duelDraws: 0,
    soloTests: 0,
    soloPassed: 0,
    seenQuestionIds: [],
  }
}

function mergeSeenQuestionIds(existing: number[] | undefined, incoming: number[]): number[] {
  const merged = new Set<number>(Array.isArray(existing) ? existing : [])
  for (const id of incoming) {
    if (typeof id === 'number' && Number.isFinite(id)) {
      merged.add(id)
    }
  }
  return Array.from(merged).sort((a, b) => a - b)
}

function applyAttemptToProfile(
  existing: PlayerProfile | null,
  attempt: TestAttempt,
): PlayerProfile {
  const base = existing ?? createEmptyProfile(attempt.email, attempt.nickname, attempt.completedAt)
  const isDuel = attempt.type === 'duel'
  const isSolo = attempt.type === 'solo'

  return {
    ...base,
    email: attempt.email,
    nickname: attempt.nickname || base.nickname,
    lastActiveAt: Math.max(base.lastActiveAt, attempt.completedAt),
    totalTests: base.totalTests + 1,
    passedTests: base.passedTests + (attempt.passed ? 1 : 0),
    failedTests: base.failedTests + (attempt.passed ? 0 : 1),
    duelTests: base.duelTests + (isDuel ? 1 : 0),
    duelWins: base.duelWins + (isDuel && attempt.duelOutcome === 'win' ? 1 : 0),
    duelLosses: base.duelLosses + (isDuel && attempt.duelOutcome === 'loss' ? 1 : 0),
    duelDraws: base.duelDraws + (isDuel && attempt.duelOutcome === 'draw' ? 1 : 0),
    soloTests: base.soloTests + (isSolo ? 1 : 0),
    soloPassed: base.soloPassed + (isSolo && attempt.passed ? 1 : 0),
    seenQuestionIds: mergeSeenQuestionIds(base.seenQuestionIds, attempt.questionIds),
  }
}

// ============================================================================
// Local Demo Storage Fallback (attivo solo se .env Firebase non è configurato)
// Usa una chiave separata per documento (come Firestore) per evitare race tra schede
// ============================================================================

const LOCAL_PROFILE_PREFIX = 'duello_am_local_profile_'
const LOCAL_ATTEMPT_PREFIX = 'duello_am_local_attempt_'

function readLocalProfile(docId: string): PlayerProfile | null {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_PREFIX + docId)
    return raw ? (JSON.parse(raw) as PlayerProfile) : null
  } catch {
    return null
  }
}

function writeLocalProfile(docId: string, profile: PlayerProfile): void {
  try {
    localStorage.setItem(LOCAL_PROFILE_PREFIX + docId, JSON.stringify(profile))
  } catch {
    // Ignore
  }
}

function readAllLocalProfiles(): PlayerProfile[] {
  const list: PlayerProfile[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(LOCAL_PROFILE_PREFIX)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      list.push(JSON.parse(raw) as PlayerProfile)
    }
  } catch {
    // Ignore
  }
  return list
}

function readLocalAttempt(attemptId: string): TestAttempt | null {
  try {
    const raw = localStorage.getItem(LOCAL_ATTEMPT_PREFIX + attemptId)
    return raw ? (JSON.parse(raw) as TestAttempt) : null
  } catch {
    return null
  }
}

function writeLocalAttempt(attempt: TestAttempt): void {
  try {
    localStorage.setItem(LOCAL_ATTEMPT_PREFIX + attempt.id, JSON.stringify(attempt))
  } catch {
    // Ignore
  }
}

function readAllLocalAttempts(): TestAttempt[] {
  const list: TestAttempt[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(LOCAL_ATTEMPT_PREFIX)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      list.push(JSON.parse(raw) as TestAttempt)
    }
  } catch {
    // Ignore
  }
  return list
}

// ============================================================================
// Public API (Firebase Firestore in produzione, Local in Demo)
// ============================================================================

export async function registerOrUpdatePlayer(
  rawEmail: string,
  nickname: string,
): Promise<PlayerProfile> {
  const email = normalizeEmail(rawEmail)
  const docId = emailToDocId(email)
  const cleanNick = nickname.trim().slice(0, 24)
  const now = Date.now()

  if (isFirebaseConfigured && db) {
    await ensureAuthUid()
    const profileRef = doc(db, 'players', docId)
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef)
      if (snap.exists()) {
        const existing = snap.data() as PlayerProfile
        const updated: PlayerProfile = {
          ...existing,
          email,
          nickname: cleanNick || existing.nickname,
          lastActiveAt: now,
          seenQuestionIds: Array.isArray(existing.seenQuestionIds)
            ? existing.seenQuestionIds
            : [],
        }
        tx.set(profileRef, updated)
        return updated
      }
      const fresh = createEmptyProfile(email, cleanNick, now)
      tx.set(profileRef, fresh)
      return fresh
    })
  }

  const existing = readLocalProfile(docId)
  const updated: PlayerProfile = existing
    ? {
        ...existing,
        email,
        nickname: cleanNick || existing.nickname,
        lastActiveAt: now,
      }
    : createEmptyProfile(email, cleanNick, now)
  writeLocalProfile(docId, updated)
  return updated
}

/**
 * Registra in modo idempotente un test completato (1v1 o Solo 30) nello storico `attempts`
 * e aggiorna statistiche e copertura domande uniche (`seenQuestionIds`) su `players/{emailId}`.
 */
export async function recordTestAttempt(input: RecordAttemptInput): Promise<PlayerProfile | null> {
  const email = normalizeEmail(input.email)
  if (!email) return null

  const docId = emailToDocId(email)
  const completedAt = input.completedAt ?? Date.now()

  const attempt: TestAttempt = {
    id: input.attemptId,
    email,
    nickname: input.nickname.trim().slice(0, 24),
    type: input.type,
    mode: input.mode,
    roomId: input.roomId,
    roundNumber: input.roundNumber,
    opponentNickname: input.opponentNickname,
    opponentEmail: input.opponentEmail ? normalizeEmail(input.opponentEmail) : null,
    duelOutcome: input.duelOutcome,
    totalQuestions: input.totalQuestions,
    correctCount: input.correctCount,
    errorCount: input.errorCount,
    maxErrorsAllowed: input.maxErrorsAllowed,
    passed: input.passed,
    elapsedSeconds: input.elapsedSeconds,
    questionIds: input.questionIds,
    completedAt,
  }

  if (isFirebaseConfigured && db) {
    await ensureAuthUid()
    const attemptRef = doc(db, 'attempts', input.attemptId)
    const profileRef = doc(db, 'players', docId)

    return runTransaction(db, async (tx) => {
      const attemptSnap = await tx.get(attemptRef)
      const profileSnap = await tx.get(profileRef)

      // Idempotente: se già salvato (es. refresh schermata risultati), non conteggia due volte
      if (attemptSnap.exists()) {
        return profileSnap.exists() ? (profileSnap.data() as PlayerProfile) : null
      }

      const existingProfile = profileSnap.exists()
        ? (profileSnap.data() as PlayerProfile)
        : null
      const nextProfile = applyAttemptToProfile(existingProfile, attempt)

      tx.set(attemptRef, attempt)
      tx.set(profileRef, nextProfile)
      return nextProfile
    })
  }

  if (readLocalAttempt(input.attemptId)) {
    return readLocalProfile(docId)
  }
  const nextProfile = applyAttemptToProfile(readLocalProfile(docId), attempt)
  writeLocalAttempt(attempt)
  writeLocalProfile(docId, nextProfile)
  return nextProfile
}

export async function getPlayerProfile(rawEmail: string): Promise<PlayerProfile | null> {
  const email = normalizeEmail(rawEmail)
  if (!email) return null
  const docId = emailToDocId(email)

  if (isFirebaseConfigured && db) {
    await ensureAuthUid()
    const snap = await getDoc(doc(db, 'players', docId))
    return snap.exists() ? (snap.data() as PlayerProfile) : null
  }

  return readLocalProfile(docId)
}

export async function getPlayerAttempts(rawEmail: string): Promise<TestAttempt[]> {
  const email = normalizeEmail(rawEmail)
  if (!email) return []

  if (isFirebaseConfigured && db) {
    await ensureAuthUid()
    // Query per uguaglianza + ordinamento client-side: non richiede alcun indice composito su Firestore!
    const q = query(collection(db, 'attempts'), where('email', '==', email))
    const snap = await getDocs(q)
    const rows = snap.docs.map((d) => d.data() as TestAttempt)
    return rows.sort((a, b) => b.completedAt - a.completedAt)
  }

  const attempts = readAllLocalAttempts().filter((a) => a.email === email)
  return attempts.sort((a, b) => b.completedAt - a.completedAt)
}

export async function getAllProfilesForAdmin(): Promise<PlayerProfile[]> {
  if (isFirebaseConfigured && db) {
    await ensureAuthUid()
    const snap = await getDocs(collection(db, 'players'))
    const rows = snap.docs.map((d) => d.data() as PlayerProfile)
    return rows.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }

  return readAllLocalProfiles().sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}
