import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Grid2x2,
  Loader2,
  Send,
  X,
  ZoomIn,
} from 'lucide-react'
import { formatSeconds, resolveQuestions } from '../data/quizPool'
import { submitPlayerAnswers } from '../lib/roomService'
import { clearQuizDraft, loadQuizDraft, saveQuizDraft } from '../lib/storage'
import type { PlayerRole, RoomDoc } from '../types/quiz'
import { ImageLightbox } from './ImageLightbox'

interface QuizViewProps {
  room: RoomDoc
  role: PlayerRole
  uid: string
}

export function QuizView({ room, role, uid }: QuizViewProps) {
  const questions = useMemo(() => resolveQuestions(room.questionIds), [room.questionIds])
  const total = questions.length

  const opponent = role === 'host' ? room.guest : room.host

  const [answers, setAnswers] = useState<(boolean | null)[]>(() => {
    const draft = loadQuizDraft(room.id, room.roundNumber, uid, total)
    if (draft) return draft.answers
    return Array<boolean | null>(total).fill(null)
  })

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const draft = loadQuizDraft(room.id, room.roundNumber, uid, total)
    return draft ? draft.currentIndex : 0
  })

  const [showGrid, setShowGrid] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [zoomImage, setZoomImage] = useState<{ src: string; caption: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!room.startedAt) return room.timeLimitSeconds
    const elapsed = Math.floor((Date.now() - room.startedAt) / 1000)
    return Math.max(0, room.timeLimitSeconds - elapsed)
  })

  const answersRef = useRef(answers)
  const autoSubmittedRef = useRef(false)

  // Persiste bozza locale a ogni modifica per sopravvivere a reload / perdita connessione
  useEffect(() => {
    answersRef.current = answers
    saveQuizDraft(room.id, room.roundNumber, uid, answers, currentIndex)
  }, [room.id, room.roundNumber, uid, answers, currentIndex])

  // Countdown sincronizzato su room.startedAt + auto-consegna a 00:00
  useEffect(() => {
    if (!room.startedAt) return

    const updateTimer = () => {
      const elapsed = Math.floor((Date.now() - room.startedAt!) / 1000)
      const left = Math.max(0, room.timeLimitSeconds - elapsed)
      setRemainingSeconds(left)

      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        setShowConfirmModal(false)
        setIsSubmitting(true)
        void submitPlayerAnswers(room.id, role, answersRef.current, true)
          .then(() => clearQuizDraft(room.id, room.roundNumber, uid))
          .catch(() => {
            autoSubmittedRef.current = false
            setIsSubmitting(false)
          })
      }
    }

    updateTimer()
    const interval = window.setInterval(updateTimer, 500)
    return () => window.clearInterval(interval)
  }, [room.id, room.roundNumber, room.startedAt, room.timeLimitSeconds, role, uid])

  const currentQuestion = questions[currentIndex]
  const currentAnswer = answers[currentIndex] ?? null
  const answeredCount = useMemo(() => answers.filter((a) => a !== null).length, [answers])
  const unansweredCount = total - answeredCount
  const allAnswered = unansweredCount === 0
  const isLastQuestion = currentIndex === total - 1
  const progressPercent = Math.round(((currentIndex + 1) / Math.max(1, total)) * 100)

  const selectAnswer = (val: boolean) => {
    if (isSubmitting) return
    setAnswers((prev) => {
      const next = [...prev]
      next[currentIndex] = val
      return next
    })
  }

  const goPrev = () => setCurrentIndex((i) => Math.max(0, i - 1))
  const goNext = () => setCurrentIndex((i) => Math.min(total - 1, i + 1))

  const jumpToFirstUnanswered = () => {
    const idx = answers.findIndex((a) => a === null)
    if (idx !== -1) {
      setCurrentIndex(idx)
      setShowGrid(false)
    }
  }

  const handleConfirmSubmit = async () => {
    if (isSubmitting) return
    setIsSubmitting(true)
    setSubmitError(null)
    try {
      await submitPlayerAnswers(room.id, role, answers, false)
      clearQuizDraft(room.id, room.roundNumber, uid)
      setShowConfirmModal(false)
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Errore durante la consegna. Riprova subito.',
      )
      setIsSubmitting(false)
    }
  }

  const timerToneClass =
    remainingSeconds <= 60
      ? 'bg-red-100 text-red-700 ring-red-200 animate-pulse'
      : remainingSeconds <= 180
        ? 'bg-amber-100 text-amber-800 ring-amber-200'
        : 'bg-slate-100 text-slate-900 ring-slate-200'

  if (!currentQuestion) {
    return null
  }

  return (
    <div className="flex flex-1 flex-col">
      {/* HEADER FISSO (STICKY) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2 px-3.5 pt-2.5 pb-2">
          {/* Timer */}
          <div
            id="quiz-timer"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 font-mono text-base font-bold tabular-nums ring-1 ${timerToneClass}`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span>{formatSeconds(remainingSeconds)}</span>
          </div>

          {/* Avanzamento */}
          <div className="text-center">
            <p className="font-display text-sm font-extrabold text-slate-900 tabular-nums">
              Domanda {currentIndex + 1} di {total}
            </p>
            <p className="text-[11px] font-medium text-slate-500 tabular-nums">
              {answeredCount}/{total} risposte date
            </p>
          </div>

          {/* Toggle Griglia Rapida */}
          <button
            id="toggle-grid-btn"
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            aria-expanded={showGrid}
            aria-label="Apri griglia domande"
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

        {/* Barra di avanzamento */}
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-[#0D47A1] transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Badge Stato Avversario in Tempo Reale (senza rivelare il punteggio!) */}
        {opponent && (
          <div
            id="opponent-status-badge"
            className={`flex items-center justify-center gap-2 px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              opponent.finished
                ? 'bg-emerald-50 text-emerald-800'
                : 'bg-amber-50/90 text-amber-900'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                opponent.finished ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
              }`}
            />
            <span className="truncate">
              {opponent.finished
                ? `${opponent.nickname} ha consegnato!`
                : `${opponent.nickname} sta rispondendo...`}
            </span>
          </div>
        )}

        {/* Drawer Griglia Compatta */}
        {showGrid && (
          <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-3 shadow-inner">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Navigazione rapida</span>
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
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6">
              {questions.map((q, idx) => {
                const ans = answers[idx]
                const isCurrent = idx === currentIndex
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx)
                      setShowGrid(false)
                    }}
                    className={`flex h-11 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums transition active:scale-95 ${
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

      {/* AREA DOMANDA (SCORREVOLE) */}
      <main className="flex flex-1 flex-col px-4 pt-4 pb-6">
        <article
          key={currentQuestion.id}
          className="animate-fade-up flex flex-1 flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm"
        >
          {/* Metadati ministeriali */}
          <div className="mb-3 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
            <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
              {currentQuestion.argomento || 'Quiz Patente AM'}
            </span>
            <span className="shrink-0 font-mono text-slate-400">
              #{currentQuestion.codice_ministeriale}
            </span>
          </div>

          {/* Immagine ufficiale (se presente, ingrandibile al tap) */}
          {currentQuestion.immagine && (
            <div className="mb-4 flex flex-col items-center">
              <button
                id="question-image-zoom-btn"
                type="button"
                onClick={() =>
                  setZoomImage({
                    src: currentQuestion.immagine!,
                    caption: `Domanda ${currentIndex + 1} · Rif. #${currentQuestion.codice_ministeriale}`,
                  })
                }
                aria-label="Ingrandisci immagine del segnale"
                className="group relative flex h-44 w-44 items-center justify-center rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-blue-300 active:scale-[0.98]"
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

          {/* Testo esatto ministeriale */}
          <div className="my-auto py-1">
            <p
              id="question-text"
              className="text-[18px] leading-[1.52] font-semibold text-slate-900"
            >
              {currentQuestion.domanda}
            </p>
          </div>

          {/* Indicatore stato risposta corrente */}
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

      {/* ZONA POLLICE FISSA IN BASSO */}
      <footer className="safe-pb sticky bottom-0 z-20 border-t border-slate-200/90 bg-white/95 px-3.5 pt-3 backdrop-blur-sm">
        {/* Tasti VERO / FALSO grandi e ben distanziati */}
        <div className="grid grid-cols-2 gap-3">
          <button
            id="answer-vero-btn"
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
            id="answer-falso-btn"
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

        {/* Barra navigazione + Consegna sempre accessibile */}
        <div className="mt-2.5 grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <button
            id="prev-question-btn"
            type="button"
            onClick={goPrev}
            disabled={currentIndex === 0}
            aria-label="Domanda precedente"
            className="flex h-12 min-w-[54px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-35"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <button
            id="submit-quiz-btn"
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
            id="next-question-btn"
            type="button"
            onClick={goNext}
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

      {/* LIGHTBOX IMMAGINE */}
      {zoomImage && (
        <ImageLightbox
          src={zoomImage.src}
          alt={zoomImage.caption}
          caption={zoomImage.caption}
          onClose={() => setZoomImage(null)}
        />
      )}

      {/* MODALE CONFERMA CONSEGNA */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="animate-pop-in w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h2
              id="confirm-submit-title"
              className="font-display text-lg font-extrabold text-slate-900"
            >
              Vuoi consegnare la scheda?
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Non potrai più modificare le risposte dopo la consegna.
            </p>

            {unansweredCount > 0 ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Hai ancora <strong>{unansweredCount}</strong>{' '}
                  {unansweredCount === 1 ? 'domanda' : 'domande'} senza risposta. Ogni domanda in
                  bianco conta come <strong>errore</strong>.
                </span>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Hai risposto a tutte le {total} domande!</span>
              </div>
            )}

            {submitError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {submitError}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                id="cancel-submit-btn"
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowConfirmModal(false)}
                className="flex min-h-[50px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                Torna al quiz
              </button>

              <button
                id="confirm-submit-btn"
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmSubmit}
                className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#0D47A1] px-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0A3880] active:scale-[0.98] disabled:opacity-70"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Invio...
                  </>
                ) : (
                  'Conferma'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
