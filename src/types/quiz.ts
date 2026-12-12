export interface QuizQuestion {
  id: number
  codice_ministeriale: string
  argomento: string
  quesito: string
  domanda: string
  risposta_corretta: boolean
  immagine: string | null
}

export type GameMode = 'light' | 'full'

export type RoomStatus = 'waiting' | 'ready' | 'countdown' | 'playing' | 'completed'

export type PlayerRole = 'host' | 'guest'

export interface ModeConfig {
  id: GameMode
  label: string
  subtitle: string
  questionCount: number
  timeLimitSeconds: number
  maxErrorsAllowed: number
  minCorrectToPass: number
}

export interface PlayerState {
  uid: string
  email: string
  nickname: string
  joinedAt: number
  finished: boolean
  finishedAt: number | null
  elapsedSeconds: number | null
  /** Array allineato a questionIds: true = VERO, false = FALSO, null = Non risposta */
  answers: (boolean | null)[]
  correctCount: number | null
  errorCount: number | null
  passed: boolean | null
}

export interface RoomDoc {
  id: string
  mode: GameMode
  status: RoomStatus
  questionIds: number[]
  timeLimitSeconds: number
  maxErrorsAllowed: number
  createdAt: number
  countdownEndsAt: number | null
  startedAt: number | null
  roundNumber: number
  host: PlayerState
  guest: PlayerState | null
}

export type DuelOutcome = 'win' | 'loss' | 'draw'

export interface DuelVerdict {
  winnerRole: PlayerRole | 'draw'
  reason: 'score' | 'time' | 'tie'
  hostOutcome: DuelOutcome
  guestOutcome: DuelOutcome
}

export interface ErrorReviewItem {
  index: number
  question: QuizQuestion
  userAnswer: boolean | null
}

export type AttemptType = 'duel' | 'solo'

export interface PlayerProfile {
  email: string
  nickname: string
  createdAt: number
  lastActiveAt: number
  totalTests: number
  passedTests: number
  failedTests: number
  duelTests: number
  duelWins: number
  duelLosses: number
  duelDraws: number
  soloTests: number
  soloPassed: number
  /** ID univoci delle domande ministeriali (1..1582) già sottoposte a questo profilo */
  seenQuestionIds: number[]
}

export interface TestAttempt {
  id: string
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
  completedAt: number
}
