const NICKNAME_KEY = 'duello_am_nickname_v1'
const LOCAL_UID_KEY = 'duello_am_tab_uid_v1'

export interface QuizDraft {
  answers: (boolean | null)[]
  currentIndex: number
  updatedAt: number
}

function draftKey(roomId: string, roundNumber: number, uid: string): string {
  return `duello_am_draft_${roomId}_r${roundNumber}_${uid}`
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
    localStorage.setItem(NICKNAME_KEY, nickname.trim())
  } catch {
    // Ignore storage quota errors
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
