import rawQuestions from './domande_am.json'
import type {
  DuelVerdict,
  ErrorReviewItem,
  GameMode,
  ModeConfig,
  PlayerState,
  QuizQuestion,
} from '../types/quiz'

export const ALL_QUESTIONS: QuizQuestion[] = rawQuestions as QuizQuestion[]

export const QUESTION_BY_ID: ReadonlyMap<number, QuizQuestion> = new Map(
  ALL_QUESTIONS.map((q) => [q.id, q]),
)

export const MODE_CONFIGS: Record<GameMode, ModeConfig> = {
  light: {
    id: 'light',
    label: 'Light',
    subtitle: 'Sfida rapida · 10 domande · 10 min',
    questionCount: 10,
    timeLimitSeconds: 600,
    maxErrorsAllowed: 1,
    minCorrectToPass: 9,
  },
  full: {
    id: 'full',
    label: 'Esame Reale',
    subtitle: 'Simulazione ufficiale AM · 30 domande · 30 min',
    questionCount: 30,
    timeLimitSeconds: 1800,
    maxErrorsAllowed: 3,
    minCorrectToPass: 27,
  },
}

/**
 * Estrae `count` ID domanda univoci con algoritmo Fisher-Yates.
 * Garantisce assenza di duplicati e distribuzione uniforme su tutto il dataset ministeriale.
 */
export function drawRandomQuestionIds(count: number): number[] {
  const pool = ALL_QUESTIONS.map((q) => q.id)
  if (count > pool.length) {
    throw new Error(`Richieste ${count} domande ma il pool ne contiene ${pool.length}`)
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  return pool.slice(0, count)
}

export function resolveQuestions(questionIds: number[]): QuizQuestion[] {
  return questionIds
    .map((id) => QUESTION_BY_ID.get(id))
    .filter((q): q is QuizQuestion => Boolean(q))
}

export function evaluateAnswers(
  questionIds: number[],
  answers: (boolean | null)[],
  maxErrorsAllowed: number,
): {
  correctCount: number
  errorCount: number
  unansweredCount: number
  passed: boolean
} {
  let correctCount = 0
  let unansweredCount = 0

  for (let i = 0; i < questionIds.length; i++) {
    const q = QUESTION_BY_ID.get(questionIds[i])
    const given = answers[i] ?? null
    if (given === null) {
      unansweredCount++
    } else if (q && given === q.risposta_corretta) {
      correctCount++
    }
  }

  const errorCount = questionIds.length - correctCount
  const passed = errorCount <= maxErrorsAllowed

  return { correctCount, errorCount, unansweredCount, passed }
}

export function buildErrorReview(
  questionIds: number[],
  answers: (boolean | null)[],
): ErrorReviewItem[] {
  const items: ErrorReviewItem[] = []
  for (let i = 0; i < questionIds.length; i++) {
    const question = QUESTION_BY_ID.get(questionIds[i])
    if (!question) continue
    const userAnswer = answers[i] ?? null
    if (userAnswer === null || userAnswer !== question.risposta_corretta) {
      items.push({ index: i, question, userAnswer })
    }
  }
  return items
}

/**
 * Regole ufficiali di vittoria Duello 1v1:
 * 1. Vince chi ha meno errori (più risposte esatte).
 * 2. A parità di errori, vince chi ha impiegato meno tempo.
 * 3. Se anche il tempo è identico, è Pareggio.
 */
export function computeDuelVerdict(host: PlayerState, guest: PlayerState): DuelVerdict {
  const hostErrors = host.errorCount ?? Number.MAX_SAFE_INTEGER
  const guestErrors = guest.errorCount ?? Number.MAX_SAFE_INTEGER

  if (hostErrors < guestErrors) {
    return {
      winnerRole: 'host',
      reason: 'score',
      hostOutcome: 'win',
      guestOutcome: 'loss',
    }
  }
  if (guestErrors < hostErrors) {
    return {
      winnerRole: 'guest',
      reason: 'score',
      hostOutcome: 'loss',
      guestOutcome: 'win',
    }
  }

  const hostTime = host.elapsedSeconds ?? Number.MAX_SAFE_INTEGER
  const guestTime = guest.elapsedSeconds ?? Number.MAX_SAFE_INTEGER

  if (hostTime < guestTime) {
    return {
      winnerRole: 'host',
      reason: 'time',
      hostOutcome: 'win',
      guestOutcome: 'loss',
    }
  }
  if (guestTime < hostTime) {
    return {
      winnerRole: 'guest',
      reason: 'time',
      hostOutcome: 'loss',
      guestOutcome: 'win',
    }
  }

  return {
    winnerRole: 'draw',
    reason: 'tie',
    hostOutcome: 'draw',
    guestOutcome: 'draw',
  }
}

export function formatSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}
