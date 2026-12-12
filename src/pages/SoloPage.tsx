import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Grid2x2,
  History,
  Home,
  Loader2,
  Mail,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  User,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react'
import { ImageLightbox } from '../components/ImageLightbox'
import { MobileShell } from '../components/MobileShell'
import {
  ALL_QUESTIONS,
  buildErrorReview,
  drawRandomQuestionIds,
  evaluateAnswers,
  formatSeconds,
  MODE_CONFIGS,
  resolveQuestions,
} from '../data/quizPool'
import {
  getPlayerProfile,
  recordTestAttempt,
  registerOrUpdatePlayer,
} from '../lib/profileService'
import {
  clearSoloDraft,
  deriveDefaultNickname,
  emailToDocId,
  getSavedEmail,
  getSavedNickname,
  isValidEmail,
  loadSoloDraft,
  normalizeEmail,
  saveEmail,
  saveNickname,
  saveSoloDraft,
  type SoloSessionDraft,
} from '../lib/storage'
import type { PlayerProfile } from '../types/quiz'

interface SoloResult {
  sessionId: string
  email: string
  nickname: string
  questionIds: number[]
  answers: (boolean | null)[]
  correctCount: number
  errorCount: number
  maxErrorsAllowed: number
  passed: boolean
  elapsedSeconds: number
}

function generateSessionId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function SoloPage() {
  const navigate = useNavigate()
  const fullConfig = MODE_CONFIGS.full // 30 domande, 1800s (30 min), max 3 errori

  const [email, setEmail] = useState(() => getSavedEmail())
  const [nickname, setNickname] = useState(() => getSavedNickname())
  const [formError, setFormError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [session, setSession] = useState<SoloSessionDraft | null>(() => loadSoloDraft())
  const [result, setResult] = useState<SoloResult | null>(null)

  const [showGrid, setShowGrid] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [zoomImage, setZoomImage] = useState<{ src: string; caption: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorsExpanded, setErrorsExpanded] = useState(true)
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const existing = loadSoloDraft()
    if (!existing) return fullConfig.timeLimitSeconds
    const elapsed = Math.floor((Date.now() - existing.startedAt) / 1000)
    return Math.max(0, existing.timeLimitSeconds - elapsed)
  })

  const sessionRef = useRef<SoloSessionDraft | null>(session)
  const autoSubmittedRef = useRef(false)

  // Carica statistiche del profilo salvato nella schermata iniziale
  useEffect(() => {
    const saved = getSavedEmail()
    if (!saved || !isValidEmail(saved)) return
    let active = true
    void getPlayerProfile(saved)
      .then((prof) => {
        if (active) setProfile(prof)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  // Persiste bozza Solo in localStorage ad ogni risposta/spostamento
  useEffect(() => {
    sessionRef.current = session
    if (session) {
      saveSoloDraft(session)
    }
  }, [session])

  const finalizeSoloSession = async (
    activeSession: SoloSessionDraft,
    forcedByTimeout: boolean,
  ) => {
    setIsSubmitting(true)
    setShowConfirmModal(false)

    const now = Date.now()
    const normalizedAnswers = activeSession.questionIds.map((_, i) =>
      typeof activeSession.answers[i] === 'boolean' ? activeSession.answers[i] : null,
    )
    const evaluation = evaluateAnswers(
      activeSession.questionIds,
      normalizedAnswers,
      activeSession.maxErrorsAllowed,
    )
    const elapsedSeconds = forcedByTimeout
      ? activeSession.timeLimitSeconds
      : Math.min(
          activeSession.timeLimitSeconds,
          Math.max(1, Math.round((now - activeSession.startedAt) / 1000)),
        )

    const computed: SoloResult = {
      sessionId: activeSession.sessionId,
      email: activeSession.email,
      nickname: activeSession.nickname,
      questionIds: activeSession.questionIds,
      answers: normalizedAnswers,
      correctCount: evaluation.correctCount,
      errorCount: evaluation.errorCount,
      maxErrorsAllowed: activeSession.maxErrorsAllowed,
      passed: evaluation.passed,
      elapsedSeconds,
    }

    clearSoloDraft()
    setSession(null)
    setResult(computed)
    setIsSubmitting(false)

    const attemptId = `solo_${activeSession.sessionId}_${emailToDocId(activeSession.email)}`
    try {
      const updated = await recordTestAttempt({
        attemptId,
        email: activeSession.email,
        nickname: activeSession.nickname,
        type: 'solo',
        mode: 'full',
        roomId: null,
        roundNumber: null,
        opponentNickname: null,
        opponentEmail: null,
        duelOutcome: null,
        totalQuestions: activeSession.questionIds.length,
        correctCount: evaluation.correctCount,
        errorCount: evaluation.errorCount,
        maxErrorsAllowed: activeSession.maxErrorsAllowed,
        passed: evaluation.passed,
        elapsedSeconds,
        questionIds: activeSession.questionIds,
        completedAt: now,
      })
      if (updated) setProfile(updated)
    } catch {
      // Anche in caso di rete instabile i risultati restano visibili
    }
  }

  const activeSessionId = session?.sessionId ?? null
  const activeQuestionIds = session?.questionIds ?? null

  // Timer sincronizzato su session.startedAt + auto-consegna a 00:00
  useEffect(() => {
    if (!activeSessionId) return
    autoSubmittedRef.current = false

    const tick = () => {
      const cur = sessionRef.current
      if (!cur) return
      const elapsed = Math.floor((Date.now() - cur.startedAt) / 1000)
      const left = Math.max(0, cur.timeLimitSeconds - elapsed)
      setRemainingSeconds(left)

      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        void finalizeSoloSession(cur, true)
      }
    }

    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [activeSessionId])

  const startNewSoloExam = async (cleanEmail: string, cleanNick: string) => {
    setStarting(true)
    setFormError(null)
    try {
      saveEmail(cleanEmail)
      saveNickname(cleanNick)
      void registerOrUpdatePlayer(cleanEmail, cleanNick).catch(() => {})

      const questionIds = drawRandomQuestionIds(fullConfig.questionCount)
      const newDraft: SoloSessionDraft = {
        sessionId: generateSessionId(),
        email: cleanEmail,
        nickname: cleanNick,
        questionIds,
        startedAt: Date.now(),
        timeLimitSeconds: fullConfig.timeLimitSeconds,
        maxErrorsAllowed: fullConfig.maxErrorsAllowed,
        answers: Array<boolean | null>(fullConfig.questionCount).fill(null),
        currentIndex: 0,
      }
      setResult(null)
      setShowGrid(false)
      setRemainingSeconds(fullConfig.timeLimitSeconds)
      setSession(newDraft)
    } finally {
      setStarting(false)
    }
  }

  const handleStartFormSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValidEmail(email)) {
      setFormError('Inserisci un indirizzo email valido per iniziare il test da 30 domande.')
      return
    }
    const cleanEmail = normalizeEmail(email)
    const cleanNick = nickname.trim() || deriveDefaultNickname(cleanEmail)
    if (cleanNick.length < 2) {
      setFormError('Inserisci un nickname di almeno 2 caratteri.')
      return
    }
    await startNewSoloExam(cleanEmail, cleanNick)
  }

  const questions = useMemo(
    () => (activeQuestionIds ? resolveQuestions(activeQuestionIds) : []),
    [activeQuestionIds],
  )

  const soloErrors = useMemo(
    () => (result ? buildErrorReview(result.questionIds, result.answers) : []),
    [result],
  )

  // ==========================================================================
  // SCHERMATA 1: AVVIO SOLO 30 DOMANDE (RICHIEDE EMAIL)
  // ==========================================================================
  if (!session && !result) {
    const seenCount = profile?.seenQuestionIds.length ?? 0
    const seenPct = Math.round((seenCount / ALL_QUESTIONS.length) * 1000) / 10

    return (
      <MobileShell>
        <main className="flex flex-1 flex-col px-4 pt-5 pb-8">
          <header className="mb-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Home
            </button>

            <Link
              to="/storico"
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95"
            >
              <History className="h-4 w-4 text-emerald-600" />
              Storico
            </Link>
          </header>

          <div className="mb-5 flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0D47A1] text-white shadow-md shadow-blue-900/20">
              <BookOpenCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[21px] leading-tight font-extrabold text-slate-900">
                Sfida da Solo · 30 Domande
              </h1>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                Simulazione Esame Reale Patente AM
              </p>
            </div>
          </div>

          {/* Regole esame */}
          <section className="mb-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-2xs">
              <p className="font-mono text-lg font-extrabold text-[#0D47A1]">30</p>
              <p className="text-[11px] font-semibold text-slate-600">Domande</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-2xs">
              <p className="font-mono text-lg font-extrabold text-slate-900">30m</p>
              <p className="text-[11px] font-semibold text-slate-600">Tempo limite</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-2xs">
              <p className="font-mono text-lg font-extrabold text-emerald-700">≤ 3</p>
              <p className="text-[11px] font-semibold text-slate-600">Errori max</p>
            </div>
          </section>

          {profile && (
            <section className="mb-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#0D47A1]">
                <span>Copertura database ministeriale</span>
                <span className="font-mono">{seenPct}%</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-[#0D47A1] transition-all"
                  style={{ width: `${Math.min(100, seenPct)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-slate-700">
                Hai già visto <strong>{seenCount}</strong> domande su{' '}
                <strong>{ALL_QUESTIONS.length.toLocaleString('it-IT')}</strong> · Test superati:{' '}
                <strong>
                  {profile.passedTests}/{profile.totalTests}
                </strong>
              </p>
            </section>
          )}

          {/* Form Email + Nickname obbligatorio */}
          <form
            onSubmit={handleStartFormSubmit}
            noValidate
            className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div>
              <label
                htmlFor="solo-email"
                className="mb-1.5 flex items-center justify-between gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  La tua Email *
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold normal-case ${
                    isValidEmail(email)
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {isValidEmail(email) ? 'Valida ✓' : 'Obbligatoria'}
                </span>
              </label>
              <input
                id="solo-email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                placeholder="nome@esempio.it"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (formError) setFormError(null)
                }}
                className={`min-h-[50px] w-full rounded-xl border px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:bg-white focus:ring-3 focus:outline-none ${
                  isValidEmail(email)
                    ? 'border-emerald-300 bg-emerald-50/30 focus:border-emerald-500 focus:ring-emerald-500/15'
                    : 'border-slate-300 bg-slate-50 focus:border-[#0D47A1] focus:ring-blue-600/15'
                }`}
              />
              <p className="mt-1 text-[11px] font-medium text-slate-500">
                Obbligatoria per iniziare (nessuna verifica richiesta): salva storico e percentuale
                domande.
              </p>
            </div>

            <div>
              <label
                htmlFor="solo-nickname"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
              >
                <User className="h-3.5 w-3.5 text-slate-400" />
                Nickname
              </label>
              <input
                id="solo-nickname"
                type="text"
                maxLength={24}
                autoComplete="nickname"
                placeholder="Es. Marco, Giulia..."
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value)
                  if (formError) setFormError(null)
                }}
                className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#0D47A1] focus:bg-white focus:ring-3 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
              >
                {formError}
              </p>
            )}

            <button
              id="start-solo-btn"
              type="submit"
              disabled={starting || !isValidEmail(email)}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D47A1] px-5 text-base font-extrabold text-white shadow-md shadow-blue-900/20 transition hover:bg-[#0A3880] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {starting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
              Inizia Test da 30 Domande
            </button>
          </form>
        </main>
      </MobileShell>
    )
  }

  // ==========================================================================
  // SCHERMATA 2: QUIZ SOLO IN CORSO (30 DOMANDE)
  // ==========================================================================
  if (session) {
    const total = questions.length
    const currentIndex = session.currentIndex
    const currentQuestion = questions[currentIndex]
    const currentAnswer = session.answers[currentIndex] ?? null
    const answeredCount = session.answers.filter((a) => a !== null).length
    const unansweredCount = total - answeredCount
    const allAnswered = unansweredCount === 0
    const isLastQuestion = currentIndex === total - 1
    const progressPercent = Math.round(((currentIndex + 1) / Math.max(1, total)) * 100)

    const selectAnswer = (val: boolean) => {
      if (isSubmitting) return
      setSession((prev) => {
        if (!prev) return null
        const nextAnswers = [...prev.answers]
        nextAnswers[prev.currentIndex] = val
        return { ...prev, answers: nextAnswers }
      })
    }

    const setIndex = (nextIdx: number) => {
      setSession((prev) =>
        prev ? { ...prev, currentIndex: Math.max(0, Math.min(total - 1, nextIdx)) } : null,
      )
    }

    const jumpToFirstUnanswered = () => {
      const idx = session.answers.findIndex((a) => a === null)
      if (idx !== -1) {
        setIndex(idx)
        setShowGrid(false)
      }
    }

    const timerToneClass =
      remainingSeconds <= 60
        ? 'bg-red-100 text-red-700 ring-red-200 animate-pulse'
        : remainingSeconds <= 300
          ? 'bg-amber-100 text-amber-800 ring-amber-200'
          : 'bg-slate-100 text-slate-900 ring-slate-200'

    if (!currentQuestion) return null

    return (
      <MobileShell>
        <div className="flex flex-1 flex-col">
          {/* Header fisso */}
          <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2 px-3.5 pt-2.5 pb-2">
              <div
                id="solo-timer"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 font-mono text-base font-bold tabular-nums ring-1 ${timerToneClass}`}
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>{formatSeconds(remainingSeconds)}</span>
              </div>

              <div className="text-center">
                <p className="font-display text-sm font-extrabold text-slate-900 tabular-nums">
                  Domanda {currentIndex + 1} di {total}
                </p>
                <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                  {answeredCount}/{total} risposte date
                </p>
              </div>

              <button
                id="solo-toggle-grid-btn"
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                aria-expanded={showGrid}
                className={`flex h-12 min-w-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
                  showGrid
                    ? 'border-[#0D47A1] bg-[#0D47A1] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Grid2x2 className="h-4 w-4" />
                <span>Griglia</span>
              </button>
            </div>

            <div className="h-1 w-full bg-slate-100">
              <div
                className="h-full bg-[#0D47A1] transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="flex items-center justify-between bg-blue-50/70 px-3.5 py-1.5 text-[11px] font-semibold text-[#0D47A1]">
              <span className="truncate">Modalità Solo · Esame AM (max 3 errori)</span>
              <span className="shrink-0 truncate text-slate-600">{session.email}</span>
            </div>

            {showGrid && (
              <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-3 shadow-inner">
                <div className="mb-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Scheda 30 domande</span>
                  {unansweredCount > 0 && (
                    <button
                      type="button"
                      onClick={jumpToFirstUnanswered}
                      className="font-bold text-[#0D47A1] underline underline-offset-2"
                    >
                      Prima senza risposta ({unansweredCount})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {questions.map((q, idx) => {
                    const ans = session.answers[idx]
                    const isCurrent = idx === currentIndex
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setIndex(idx)
                          setShowGrid(false)
                        }}
                        className={`flex h-10 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums transition active:scale-95 ${
                          isCurrent
                            ? 'bg-slate-900 text-white ring-2 ring-slate-900 ring-offset-1'
                            : ans !== null
                              ? 'bg-[#0D47A1] text-white'
                              : 'border border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </header>

          {/* Area Domanda */}
          <main className="flex flex-1 flex-col px-4 pt-4 pb-6">
            <article
              key={currentQuestion.id}
              className="animate-fade-up flex flex-1 flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                  {currentQuestion.argomento || 'Quiz Patente AM'}
                </span>
                <span className="shrink-0 font-mono text-slate-400">
                  #{currentQuestion.codice_ministeriale}
                </span>
              </div>

              {currentQuestion.immagine && (
                <div className="mb-4 flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomImage({
                        src: currentQuestion.immagine!,
                        caption: `Domanda ${currentIndex + 1} · Rif. #${currentQuestion.codice_ministeriale}`,
                      })
                    }
                    aria-label="Ingrandisci immagine del segnale"
                    className="group relative flex h-40 w-40 items-center justify-center rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-blue-300 active:scale-[0.98]"
                  >
                    <img
                      src={currentQuestion.immagine}
                      alt={`Figura ufficiale domanda ${currentQuestion.codice_ministeriale}`}
                      className="h-full w-full object-contain"
                    />
                    <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-lg bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-white">
                      <ZoomIn className="h-3 w-3" />
                      Zoom
                    </span>
                  </button>
                </div>
              )}

              <div className="my-auto py-1">
                <p
                  id="solo-question-text"
                  className="text-[18px] leading-[1.52] font-semibold text-slate-900"
                >
                  {currentQuestion.domanda}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-500">
                <span>
                  La tua scelta:{' '}
                  {currentAnswer === null ? (
                    <strong className="text-slate-400">Nessuna</strong>
                  ) : currentAnswer ? (
                    <strong className="text-emerald-700">VERO</strong>
                  ) : (
                    <strong className="text-red-700">FALSO</strong>
                  )}
                </span>
                <span className="tabular-nums text-slate-400">
                  {currentIndex + 1}/{total}
                </span>
              </div>
            </article>
          </main>

          {/* Zona pollice fissa */}
          <footer className="safe-pb sticky bottom-0 z-20 border-t border-slate-200/90 bg-white/95 px-3.5 pt-3 backdrop-blur-sm">
            <div className="grid grid-cols-2 gap-3">
              <button
                id="solo-vero-btn"
                type="button"
                onClick={() => selectAnswer(true)}
                aria-pressed={currentAnswer === true}
                className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 font-display text-lg font-extrabold tracking-wide transition active:scale-[0.97] ${
                  currentAnswer === true
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:border-emerald-400'
                }`}
              >
                <Check className="h-6 w-6" strokeWidth={3} />
                VERO
              </button>

              <button
                id="solo-falso-btn"
                type="button"
                onClick={() => selectAnswer(false)}
                aria-pressed={currentAnswer === false}
                className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 font-display text-lg font-extrabold tracking-wide transition active:scale-[0.97] ${
                  currentAnswer === false
                    ? 'border-red-600 bg-red-600 text-white shadow-md shadow-red-600/25'
                    : 'border-red-200 bg-red-50/70 text-red-800 hover:border-red-400'
                }`}
              >
                <X className="h-6 w-6" strokeWidth={3} />
                FALSO
              </button>
            </div>

            <div className="mt-2.5 grid grid-cols-[auto_1fr_auto] items-center gap-2">
              <button
                id="solo-prev-btn"
                type="button"
                onClick={() => setIndex(currentIndex - 1)}
                disabled={currentIndex === 0}
                aria-label="Domanda precedente"
                className="flex h-12 min-w-[54px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-35"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <button
                id="solo-submit-btn"
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowConfirmModal(true)}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition active:scale-[0.98] ${
                  isLastQuestion || allAnswered
                    ? 'bg-[#0D47A1] text-white shadow-md shadow-blue-900/20 hover:bg-[#0A3880]'
                    : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Send className="h-4 w-4" />
                {isLastQuestion || allAnswered ? 'Consegna Scheda' : 'Ho Finito'}
              </button>

              <button
                id="solo-next-btn"
                type="button"
                onClick={() => setIndex(currentIndex + 1)}
                disabled={isLastQuestion}
                aria-label="Domanda successiva"
                className={`flex h-12 min-w-[54px] items-center justify-center rounded-xl px-3 text-sm font-bold transition active:scale-95 disabled:opacity-35 ${
                  currentAnswer !== null && !isLastQuestion
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </footer>

          {zoomImage && (
            <ImageLightbox
              src={zoomImage.src}
              alt={zoomImage.caption}
              caption={zoomImage.caption}
              onClose={() => setZoomImage(null)}
            />
          )}

          {showConfirmModal && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center"
            >
              <div className="animate-pop-in w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Vuoi consegnare la scheda?
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Il risultato verrà salvato nel tuo storico personale ({session.email}).
                </p>

                {unansweredCount > 0 ? (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Hai ancora <strong>{unansweredCount}</strong>{' '}
                      {unansweredCount === 1 ? 'domanda' : 'domande'} senza risposta (contano come{' '}
                      <strong>errore</strong>).
                    </span>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Hai risposto a tutte le 30 domande!</span>
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    className="flex min-h-[50px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700"
                  >
                    Torna al quiz
                  </button>
                  <button
                    id="solo-confirm-submit-btn"
                    type="button"
                    onClick={() => void finalizeSoloSession(session, false)}
                    className="flex min-h-[50px] items-center justify-center rounded-xl bg-[#0D47A1] px-3 text-sm font-bold text-white"
                  >
                    Conferma
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </MobileShell>
    )
  }

  // ==========================================================================
  // SCHERMATA 3: RISULTATI SOLO 30 + REVISIONE ERRORI
  // ==========================================================================
  if (!result) return null
  const seenCount = profile?.seenQuestionIds.length ?? result.questionIds.length
  const seenPct = Math.round((seenCount / ALL_QUESTIONS.length) * 1000) / 10

  return (
    <MobileShell>
      <main className="flex flex-1 flex-col px-4 pt-4 pb-10">
        <section
          id="solo-result-card"
          className={`animate-pop-in rounded-2xl p-5 text-white shadow-lg ${
            result.passed ? 'bg-emerald-700' : 'bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-extrabold tracking-wider uppercase">
              {result.passed ? 'IDONEO · PROMOSSO' : 'NON IDONEO · BOCCIATO'}
            </span>
            <span className="text-xs font-semibold text-white/80">Esame AM 30Q</span>
          </div>

          <div className="mt-4 flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              {result.passed ? (
                <ShieldCheck className="h-8 w-8 text-white" />
              ) : (
                <XCircle className="h-8 w-8 text-red-300" />
              )}
            </div>
            <div>
              <h1 className="font-mono text-3xl leading-none font-extrabold tabular-nums">
                {result.correctCount}/30
              </h1>
              <p className="mt-1.5 text-xs font-medium text-white/85">
                {result.errorCount} {result.errorCount === 1 ? 'errore' : 'errori'} (max 3) · Tempo:{' '}
                <strong className="font-mono">{formatSeconds(result.elapsedSeconds)}</strong>
              </p>
            </div>
          </div>
        </section>

        {/* Avanzamento copertura */}
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800">
            <span>Risultato salvato ({result.email})</span>
            <span className="font-mono text-[#0D47A1]">{seenPct}% viste</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#0D47A1]"
              style={{ width: `${Math.min(100, seenPct)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-slate-600">
            Domande ministeriali viste finora: <strong>{seenCount}</strong> /{' '}
            {ALL_QUESTIONS.length.toLocaleString('it-IT')}
            {profile ? ` · Test superati: ${profile.passedTests}/${profile.totalTests}` : ''}
          </p>
        </section>

        {/* Azioni */}
        <section className="mt-4 flex flex-col gap-2">
          <button
            id="solo-restart-btn"
            type="button"
            onClick={() => void startNewSoloExam(result.email, result.nickname)}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0D47A1] px-5 text-base font-extrabold text-white shadow-md shadow-blue-900/20 transition hover:bg-[#0A3880] active:scale-[0.98]"
          >
            <RotateCcw className="h-5 w-5" />
            Nuova Scheda (30 Domande)
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigate('/storico')}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <History className="h-4 w-4 text-emerald-600" />
              Storico
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <Home className="h-4 w-4 text-slate-500" />
              Home
            </button>
          </div>
        </section>

        {/* Revisione Errori */}
        <section id="solo-error-review" className="mt-6">
          <button
            type="button"
            onClick={() => setErrorsExpanded((v) => !v)}
            aria-expanded={errorsExpanded}
            className="flex min-h-[52px] w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-2xs"
          >
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Revisione Errori ({soloErrors.length})
              </h2>
              <p className="text-xs font-medium text-slate-500">
                {soloErrors.length === 0
                  ? 'Scheda perfetta!'
                  : 'Tutte le domande sbagliate o lasciate in bianco'}
              </p>
            </div>
            {errorsExpanded ? (
              <ChevronUp className="h-5 w-5 shrink-0 text-slate-400" />
            ) : (
              <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" />
            )}
          </button>

          {errorsExpanded && (
            <div className="mt-3 flex flex-col gap-3">
              {soloErrors.length === 0 ? (
                <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                  <p className="mt-2 font-display text-base font-extrabold text-emerald-900">
                    30 su 30! Scheda Perfetta!
                  </p>
                </div>
              ) : (
                soloErrors.map(({ index, question, userAnswer }) => (
                  <article
                    key={question.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                      <span className="truncate">
                        Domanda #{index + 1} · {question.argomento}
                      </span>
                      <span className="shrink-0 font-mono text-slate-400">
                        #{question.codice_ministeriale}
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      {question.immagine && (
                        <button
                          type="button"
                          onClick={() =>
                            setZoomImage({
                              src: question.immagine!,
                              caption: `Domanda #${index + 1} · Rif. #${question.codice_ministeriale}`,
                            })
                          }
                          className="relative h-20 w-20 shrink-0 rounded-xl border border-slate-200 bg-white p-1.5"
                        >
                          <img
                            src={question.immagine}
                            alt={`Figura domanda ${question.codice_ministeriale}`}
                            className="h-full w-full object-contain"
                          />
                          <ZoomIn className="absolute right-1 bottom-1 h-3.5 w-3.5 rounded bg-slate-900/75 p-0.5 text-white" />
                        </button>
                      )}
                      <p className="text-sm leading-relaxed font-semibold text-slate-900">
                        {question.domanda}
                      </p>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs font-bold">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1 text-red-700 ring-1 ring-red-200">
                        <XCircle className="h-3.5 w-3.5" />
                        {userAnswer === null
                          ? 'Non risposta'
                          : `Hai risposto: ${userAnswer ? 'Vero' : 'Falso'}`}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-800 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Risposta esatta: {question.risposta_corretta ? 'Vero' : 'Falso'}
                      </span>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </section>

        {zoomImage && (
          <ImageLightbox
            src={zoomImage.src}
            alt={zoomImage.caption}
            caption={zoomImage.caption}
            onClose={() => setZoomImage(null)}
          />
        )}
      </main>
    </MobileShell>
  )
}
