const NICKNAME_KEY = 'duello_am_nickname_v1'
const EMAIL_KEY = 'duello_am_email_v1'
const LOCAL_UID_KEY = 'duello_am_tab_uid_v1'
const SOLO_DRAFT_KEY = 'duello_am_solo_draft_v1'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export interface QuizDraft {
  answers: (boolean | null)[]
  currentIndex: number
  updatedAt: number
}

export interface SoloSessionDraft {
  sessionId: string
  email: string
  nickname: string
  questionIds: number[]
  startedAt: number
  timeLimitSeconds: number
  maxErrorsAllowed: number
  answers: (boolean | null)[]
  currentIndex: number
}

function draftKey(roomId: string, roundNumber: number, uid: string): string {
  return `duello_am_draft_${roomId}_r${roundNumber}_${uid}`
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function isValidEmail(raw: string): boolean {
  const clean = normalizeEmail(raw)
  return clean.length <= 120 && EMAIL_RE.test(clean)
}

export function emailToDocId(email: string): string {
  return normalizeEmail(email).replace(/\//g, '_')
}

export function deriveDefaultNickname(email: string): string {
  const local = normalizeEmail(email).split('@')[0] ?? 'Giocatore'
  const cleaned = local.replace(/[._-]+/g, ' ').trim()
  if (!cleaned) return 'Giocatore'
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
    .slice(0, 24)
}

export function getSavedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname.trim().slice(0, 24))
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedEmail(): string {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveEmail(email: string): void {
  try {
    localStorage.setItem(EMAIL_KEY, normalizeEmail(email))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedAccount(): void {
  try {
    localStorage.removeItem(EMAIL_KEY)
    localStorage.removeItem(NICKNAME_KEY)
  } catch {
    // Ignore
  }
}

/**
 * Restituisce un UID stabile per scheda browser usato solo in Modalità Demo Locale
 * (quando Firebase non è configurato), così due schede sullo stesso browser
 * possono giocare come Host e Invitato distinti preservando la sessione al refresh.
 */
export function getOrCreateLocalSessionUid(): string {
  try {
    const existing = sessionStorage.getItem(LOCAL_UID_KEY)
    if (existing) return existing
    const generated = `local_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
    sessionStorage.setItem(LOCAL_UID_KEY, generated)
    return generated
  } catch {
    return `local_${Math.random().toString(36).slice(2, 10)}`
  }
}

export function loadQuizDraft(
  roomId: string,
  roundNumber: number,
  uid: string,
  expectedLength: number,
): QuizDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(roomId, roundNumber, uid))
    if (!raw) return null
    const parsed = JSON.parse(raw) as QuizDraft
    if (!Array.isArray(parsed.answers) || parsed.answers.length !== expectedLength) {
      return null
    }
    const normalized = parsed.answers.map((v) => (typeof v === 'boolean' ? v : null))
    const currentIndex =
      typeof parsed.currentIndex === 'number' &&
      parsed.currentIndex >= 0 &&
      parsed.currentIndex < expectedLength
        ? parsed.currentIndex
        : 0
    return {
      answers: normalized,
      currentIndex,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    }
  } catch {
    return null
  }
}

export function saveQuizDraft(
  roomId: string,
  roundNumber: number,
  uid: string,
  answers: (boolean | null)[],
  currentIndex: number,
): void {
  try {
    const payload: QuizDraft = {
      answers,
      currentIndex,
      updatedAt: Date.now(),
    }
    localStorage.setItem(draftKey(roomId, roundNumber, uid), JSON.stringify(payload))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearQuizDraft(roomId: string, roundNumber: number, uid: string): void {
  try {
    localStorage.removeItem(draftKey(roomId, roundNumber, uid))
  } catch {
    // Ignore
  }
}

export function loadSoloDraft(): SoloSessionDraft | null {
  try {
    const raw = localStorage.getItem(SOLO_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SoloSessionDraft
    if (
      !parsed.sessionId ||
      !parsed.email ||
      !isValidEmail(parsed.email) ||
      !Array.isArray(parsed.questionIds) ||
      parsed.questionIds.length === 0 ||
      !Array.isArray(parsed.answers) ||
      parsed.answers.length !== parsed.questionIds.length
    ) {
      return null
    }
    return {
      ...parsed,
      answers: parsed.answers.map((v) => (typeof v === 'boolean' ? v : null)),
      currentIndex:
        typeof parsed.currentIndex === 'number' &&
        parsed.currentIndex >= 0 &&
        parsed.currentIndex < parsed.questionIds.length
          ? parsed.currentIndex
          : 0,
    }
  } catch {
    return null
  }
}

export function saveSoloDraft(draft: SoloSessionDraft): void {
  try {
    localStorage.setItem(SOLO_DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Ignore
  }
}

export function clearSoloDraft(): void {
  try {
    localStorage.removeItem(SOLO_DRAFT_KEY)
  } catch {
    // Ignore
  }
}
