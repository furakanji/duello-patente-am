import { doc, onSnapshot, runTransaction, setDoc } from 'firebase/firestore'
import { drawRandomQuestionIds, evaluateAnswers, MODE_CONFIGS } from '../data/quizPool'
import type { GameMode, PlayerRole, PlayerState, RoomDoc } from '../types/quiz'
import { db, ensureAuthUid, isFirebaseConfigured } from './firebase'
import { registerOrUpdatePlayer } from './profileService'
import { isValidEmail, normalizeEmail } from './storage'

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const LOCAL_ROOMS_PREFIX = 'duello_am_local_room_'
const LOCAL_CHANNEL_NAME = 'duello_am_local_sync_v1'
const COUNTDOWN_DURATION_MS = 3000

function generateRoomId(length = 6): string {
  let code = ''
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length]
  }
  return code
}

function createInitialPlayer(
  uid: string,
  email: string,
  nickname: string,
  questionCount: number,
): PlayerState {
  return {
    uid,
    email: normalizeEmail(email),
    nickname: nickname.trim().slice(0, 24),
    joinedAt: Date.now(),
    finished: false,
    finishedAt: null,
    elapsedSeconds: null,
    answers: Array<boolean | null>(questionCount).fill(null),
    correctCount: null,
    errorCount: null,
    passed: null,
  }
}

// ============================================================================
// Local Multi-Tab Sync Driver (attivo solo se .env Firebase non è configurato)
// ============================================================================

let broadcastChannel: BroadcastChannel | null = null
const localListeners = new Map<string, Set<(room: RoomDoc | null) => void>>()

function getLocalChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(LOCAL_CHANNEL_NAME)
  }
  return broadcastChannel
}

function readLocalRoom(roomId: string): RoomDoc | null {
  try {
    const raw = localStorage.getItem(LOCAL_ROOMS_PREFIX + roomId)
    if (!raw) return null
    return JSON.parse(raw) as RoomDoc
  } catch {
    return null
  }
}

function notifyLocalListeners(roomId: string, room: RoomDoc | null): void {
  const listeners = localListeners.get(roomId)
  if (!listeners) return
  for (const cb of listeners) {
    cb(room)
  }
}

function writeLocalRoom(room: RoomDoc): void {
  localStorage.setItem(LOCAL_ROOMS_PREFIX + room.id, JSON.stringify(room))
  notifyLocalListeners(room.id, room)
  getLocalChannel()?.postMessage({ type: 'room_update', roomId: room.id, room })
}

// ============================================================================
// Unified Realtime Room API (Firebase Firestore in produzione, Local in Demo)
// ============================================================================

export async function createRoom(
  mode: GameMode,
  nickname: string,
  email: string,
): Promise<{ roomId: string; uid: string }> {
  if (!isValidEmail(email)) {
    throw new Error('Inserisci un indirizzo email valido prima di creare la sfida.')
  }
  const uid = await ensureAuthUid()
  const cleanEmail = normalizeEmail(email)
  const cleanNickname = nickname.trim().slice(0, 24)
  const config = MODE_CONFIGS[mode]
  const roomId = generateRoomId()
  const questionIds = drawRandomQuestionIds(config.questionCount)

  const newRoom: RoomDoc = {
    id: roomId,
    mode,
    status: 'waiting',
    questionIds,
    timeLimitSeconds: config.timeLimitSeconds,
    maxErrorsAllowed: config.maxErrorsAllowed,
    createdAt: Date.now(),
    countdownEndsAt: null,
    startedAt: null,
    roundNumber: 1,
    host: createInitialPlayer(uid, cleanEmail, cleanNickname, config.questionCount),
    guest: null,
  }

  if (isFirebaseConfigured && db) {
    await setDoc(doc(db, 'rooms', roomId), newRoom)
  } else {
    writeLocalRoom(newRoom)
  }

  // Registra/aggiorna profilo giocatore in background senza bloccare l'accesso
  void registerOrUpdatePlayer(cleanEmail, cleanNickname).catch(() => {})

  return { roomId, uid }
}

export async function joinRoom(
  roomId: string,
  nickname: string,
  email: string,
): Promise<{ uid: string; role: PlayerRole }> {
  if (!isValidEmail(email)) {
    throw new Error('Inserisci un indirizzo email valido prima di entrare nella sfida.')
  }
  const uid = await ensureAuthUid()
  const cleanRoomId = roomId.trim().toUpperCase()
  const cleanEmail = normalizeEmail(email)
  const cleanNickname = nickname.trim().slice(0, 24)

  if (!cleanNickname) {
    throw new Error('Inserisci un nickname valido.')
  }

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    const role = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) {
        throw new Error('Stanza non trovata. Verifica il link di invito.')
      }
      const room = snap.data() as RoomDoc
      if (room.host.uid === uid) {
        return 'host' as PlayerRole
      }
      if (room.guest) {
        if (room.guest.uid === uid) {
          return 'guest' as PlayerRole
        }
        throw new Error('Questa stanza è già al completo (2/2 giocatori).')
      }
      const guest = createInitialPlayer(uid, cleanEmail, cleanNickname, room.questionIds.length)
      tx.update(roomRef, {
        guest,
        status: 'ready',
      })
      return 'guest' as PlayerRole
    })
    void registerOrUpdatePlayer(cleanEmail, cleanNickname).catch(() => {})
    return { uid, role }
  }

  // Local fallback
  const room = readLocalRoom(cleanRoomId)
  if (!room) {
    throw new Error('Stanza non trovata. Verifica il link di invito.')
  }
  if (room.host.uid === uid) {
    return { uid, role: 'host' }
  }
  if (room.guest) {
    if (room.guest.uid === uid) {
      return { uid, role: 'guest' }
    }
    throw new Error('Questa stanza è già al completo (2/2 giocatori).')
  }
  const updated: RoomDoc = {
    ...room,
    guest: createInitialPlayer(uid, cleanEmail, cleanNickname, room.questionIds.length),
    status: 'ready',
  }
  writeLocalRoom(updated)
  void registerOrUpdatePlayer(cleanEmail, cleanNickname).catch(() => {})
  return { uid, role: 'guest' }
}

export async function updatePlayerEmail(
  roomId: string,
  role: PlayerRole,
  email: string,
): Promise<void> {
  if (!isValidEmail(email)) {
    throw new Error('Inserisci un indirizzo email valido per continuare.')
  }
  const cleanRoomId = roomId.trim().toUpperCase()
  const cleanEmail = normalizeEmail(email)

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    let nickname = ''
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const room = snap.data() as RoomDoc
      const player = role === 'host' ? room.host : room.guest
      if (!player) return
      nickname = player.nickname
      tx.update(roomRef, {
        [role]: { ...player, email: cleanEmail },
      })
    })
    if (nickname) {
      void registerOrUpdatePlayer(cleanEmail, nickname).catch(() => {})
    }
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room) return
  const player = role === 'host' ? room.host : room.guest
  if (!player) return
  writeLocalRoom({
    ...room,
    [role]: { ...player, email: cleanEmail },
  })
  void registerOrUpdatePlayer(cleanEmail, player.nickname).catch(() => {})
}

export function subscribeRoom(
  roomId: string,
  onUpdate: (room: RoomDoc | null) => void,
  onError: (err: Error) => void,
): () => void {
  const cleanRoomId = roomId.trim().toUpperCase()

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    return onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null)
          return
        }
        onUpdate(snap.data() as RoomDoc)
      },
      (err) => {
        onError(err)
      },
    )
  }

  // Local fallback
  let roomListeners = localListeners.get(cleanRoomId)
  if (!roomListeners) {
    roomListeners = new Set()
    localListeners.set(cleanRoomId, roomListeners)
  }
  roomListeners.add(onUpdate)
  onUpdate(readLocalRoom(cleanRoomId))

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ROOMS_PREFIX + cleanRoomId) {
      onUpdate(readLocalRoom(cleanRoomId))
    }
  }
  const channel = getLocalChannel()
  const handleChannel = (e: MessageEvent) => {
    if (e.data?.type === 'room_update' && e.data?.roomId === cleanRoomId) {
      onUpdate(e.data.room as RoomDoc)
    }
  }

  window.addEventListener('storage', handleStorage)
  channel?.addEventListener('message', handleChannel)

  return () => {
    roomListeners?.delete(onUpdate)
    if (roomListeners && roomListeners.size === 0) {
      localListeners.delete(cleanRoomId)
    }
    window.removeEventListener('storage', handleStorage)
    channel?.removeEventListener('message', handleChannel)
  }
}

export async function startMatchCountdown(roomId: string): Promise<void> {
  const cleanRoomId = roomId.trim().toUpperCase()
  const countdownEndsAt = Date.now() + COUNTDOWN_DURATION_MS

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const room = snap.data() as RoomDoc
      if (room.status !== 'ready' || !room.guest) return
      tx.update(roomRef, {
        status: 'countdown',
        countdownEndsAt,
      })
    })
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room || room.status !== 'ready' || !room.guest) return
  writeLocalRoom({
    ...room,
    status: 'countdown',
    countdownEndsAt,
  })
}

export async function activatePlaying(roomId: string): Promise<void> {
  const cleanRoomId = roomId.trim().toUpperCase()
  const now = Date.now()

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const room = snap.data() as RoomDoc
      if (room.status !== 'countdown') return
      tx.update(roomRef, {
        status: 'playing',
        startedAt: now,
        countdownEndsAt: null,
      })
    })
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room || room.status !== 'countdown') return
  writeLocalRoom({
    ...room,
    status: 'playing',
    startedAt: now,
    countdownEndsAt: null,
  })
}

export async function submitPlayerAnswers(
  roomId: string,
  role: PlayerRole,
  answers: (boolean | null)[],
  forcedByTimeout = false,
): Promise<void> {
  const cleanRoomId = roomId.trim().toUpperCase()
  const now = Date.now()

  const buildUpdatedRoom = (room: RoomDoc): RoomDoc | null => {
    if (room.status !== 'playing') return null
    const player = role === 'host' ? room.host : room.guest
    if (!player || player.finished) return null

    const normalizedAnswers = room.questionIds.map((_, idx) => {
      const val = answers[idx]
      return typeof val === 'boolean' ? val : null
    })

    const evaluation = evaluateAnswers(room.questionIds, normalizedAnswers, room.maxErrorsAllowed)
    const elapsedSeconds = forcedByTimeout
      ? room.timeLimitSeconds
      : Math.min(
          room.timeLimitSeconds,
          Math.max(1, Math.round((now - (room.startedAt ?? now)) / 1000)),
        )

    const updatedPlayer: PlayerState = {
      ...player,
      finished: true,
      finishedAt: now,
      elapsedSeconds,
      answers: normalizedAnswers,
      correctCount: evaluation.correctCount,
      errorCount: evaluation.errorCount,
      passed: evaluation.passed,
    }

    const otherPlayer = role === 'host' ? room.guest : room.host
    const bothFinished = Boolean(otherPlayer?.finished)

    return {
      ...room,
      [role]: updatedPlayer,
      status: bothFinished ? 'completed' : 'playing',
    }
  }

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const room = snap.data() as RoomDoc
      const updated = buildUpdatedRoom(room)
      if (!updated) return
      tx.update(roomRef, {
        [role]: updated[role],
        status: updated.status,
      })
    })
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room) return
  const updated = buildUpdatedRoom(room)
  if (!updated) return
  writeLocalRoom(updated)
}

/**
 * Chiude in sicurezza la partita se il tempo limite è scaduto (con margine di grazia)
 * e l'altro giocatore non ha inviato la scheda (es. browser chiuso).
 */
export async function finalizeExpiredRoom(roomId: string): Promise<void> {
  const cleanRoomId = roomId.trim().toUpperCase()
  const now = Date.now()

  const applyExpiry = (room: RoomDoc): RoomDoc | null => {
    if (room.status !== 'playing' || !room.startedAt || !room.guest) return null
    const deadlineMs = room.startedAt + room.timeLimitSeconds * 1000 + 2500
    if (now < deadlineMs) return null

    const finalizeIfPending = (player: PlayerState): PlayerState => {
      if (player.finished) return player
      const normalizedAnswers = room.questionIds.map((_, i) =>
        typeof player.answers[i] === 'boolean' ? player.answers[i] : null,
      )
      const evaluation = evaluateAnswers(room.questionIds, normalizedAnswers, room.maxErrorsAllowed)
      return {
        ...player,
        finished: true,
        finishedAt: now,
        elapsedSeconds: room.timeLimitSeconds,
        answers: normalizedAnswers,
        correctCount: evaluation.correctCount,
        errorCount: evaluation.errorCount,
        passed: evaluation.passed,
      }
    }

    return {
      ...room,
      host: finalizeIfPending(room.host),
      guest: finalizeIfPending(room.guest),
      status: 'completed',
    }
  }

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const updated = applyExpiry(snap.data() as RoomDoc)
      if (!updated) return
      tx.update(roomRef, {
        host: updated.host,
        guest: updated.guest,
        status: 'completed',
      })
    })
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room) return
  const updated = applyExpiry(room)
  if (!updated) return
  writeLocalRoom(updated)
}

export async function startRematch(roomId: string, nextMode?: GameMode): Promise<void> {
  const cleanRoomId = roomId.trim().toUpperCase()

  const buildRematch = (room: RoomDoc): RoomDoc | null => {
    if (!room.guest) return null
    const mode = nextMode ?? room.mode
    const config = MODE_CONFIGS[mode]
    const questionIds = drawRandomQuestionIds(config.questionCount)
    const emptyAnswers = Array<boolean | null>(config.questionCount).fill(null)

    return {
      ...room,
      mode,
      status: 'countdown',
      questionIds,
      timeLimitSeconds: config.timeLimitSeconds,
      maxErrorsAllowed: config.maxErrorsAllowed,
      countdownEndsAt: Date.now() + COUNTDOWN_DURATION_MS,
      startedAt: null,
      roundNumber: (room.roundNumber ?? 1) + 1,
      host: {
        ...room.host,
        finished: false,
        finishedAt: null,
        elapsedSeconds: null,
        answers: [...emptyAnswers],
        correctCount: null,
        errorCount: null,
        passed: null,
      },
      guest: {
        ...room.guest,
        finished: false,
        finishedAt: null,
        elapsedSeconds: null,
        answers: [...emptyAnswers],
        correctCount: null,
        errorCount: null,
        passed: null,
      },
    }
  }

  if (isFirebaseConfigured && db) {
    const roomRef = doc(db, 'rooms', cleanRoomId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef)
      if (!snap.exists()) return
      const updated = buildRematch(snap.data() as RoomDoc)
      if (!updated) return
      tx.set(roomRef, updated)
    })
    return
  }

  const room = readLocalRoom(cleanRoomId)
  if (!room) return
  const updated = buildRematch(room)
  if (!updated) return
  writeLocalRoom(updated)
}
