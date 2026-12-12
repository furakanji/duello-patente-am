import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Handshake,
  History,
  Home,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  XCircle,
  ZoomIn,
} from 'lucide-react'
import {
  ALL_QUESTIONS,
  buildErrorReview,
  computeDuelVerdict,
  formatSeconds,
  MODE_CONFIGS,
} from '../data/quizPool'
import { recordTestAttempt } from '../lib/profileService'
import { startRematch } from '../lib/roomService'
import { emailToDocId, getSavedEmail } from '../lib/storage'
import type { PlayerProfile, PlayerRole, PlayerState, RoomDoc } from '../types/quiz'
import { ImageLightbox } from './ImageLightbox'

interface ResultsViewProps {
  room: RoomDoc
  role: PlayerRole
}

export function ResultsView({ room, role }: ResultsViewProps) {
  const navigate = useNavigate()
  const [rematchLoading, setRematchLoading] = useState(false)
  const [rematchError, setRematchError] = useState<string | null>(null)
  const [errorsExpanded, setErrorsExpanded] = useState(true)
  const [zoomImage, setZoomImage] = useState<{ src: string; caption: string } | null>(null)
  const [updatedProfile, setUpdatedProfile] = useState<PlayerProfile | null>(null)

  const guest = room.guest
  const modeCfg = MODE_CONFIGS[room.mode]
  const totalQuestions = room.questionIds.length

  const me: PlayerState = role === 'host' ? room.host : (guest ?? room.host)
  const opponent: PlayerState | null = role === 'host' ? guest : room.host

  const verdict = useMemo(() => {
    if (!guest) return null
    return computeDuelVerdict(room.host, guest)
  }, [room.host, guest])

  const myErrors = useMemo(
    () => buildErrorReview(room.questionIds, me.answers),
    [room.questionIds, me.answers],
  )

  const myOutcome = verdict ? (role === 'host' ? verdict.hostOutcome : verdict.guestOutcome) : 'draw'

  // Salvataggio automatico e idempotente del risultato nello storico del giocatore corrente
  useEffect(() => {
    if (room.status !== 'completed') return
    const playerEmail = me.email || getSavedEmail()
    if (!playerEmail) return

    let active = true
    const attemptId = `duel_${room.id}_r${room.roundNumber}_${emailToDocId(playerEmail)}`

    void recordTestAttempt({
      attemptId,
      email: playerEmail,
      nickname: me.nickname,
      type: 'duel',
      mode: room.mode,
      roomId: room.id,
      roundNumber: room.roundNumber,
      opponentNickname: opponent?.nickname ?? null,
      opponentEmail: opponent?.email ?? null,
      duelOutcome: myOutcome,
      totalQuestions,
      correctCount: me.correctCount ?? 0,
      errorCount: me.errorCount ?? totalQuestions,
      maxErrorsAllowed: room.maxErrorsAllowed,
      passed: Boolean(me.passed),
      elapsedSeconds: me.elapsedSeconds ?? room.timeLimitSeconds,
      questionIds: room.questionIds,
      completedAt: me.finishedAt ?? Date.now(),
    })
      .then((prof) => {
        if (active && prof) setUpdatedProfile(prof)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [
    room.id,
    room.mode,
    room.roundNumber,
    room.status,
    room.maxErrorsAllowed,
    room.timeLimitSeconds,
    room.questionIds,
    me.email,
    me.nickname,
    me.correctCount,
    me.errorCount,
    me.passed,
    me.elapsedSeconds,
    me.finishedAt,
    opponent?.nickname,
    opponent?.email,
    myOutcome,
    totalQuestions,
  ])

  const handleRematch = async () => {
    setRematchLoading(true)
    setRematchError(null)
    try {
      await startRematch(room.id)
    } catch (err) {
      setRematchError(err instanceof Error ? err.message : 'Errore avvio rivincita.')
      setRematchLoading(false)
    }
  }

  const heroStyles =
    myOutcome === 'win'
      ? {
          bg: 'bg-emerald-700',
          badge: 'VITTORIA',
          title: 'Hai vinto il duello!',
          Icon: Trophy,
        }
      : myOutcome === 'loss'
        ? {
            bg: 'bg-slate-900',
            badge: 'SCONFITTA',
            title: `${opponent?.nickname ?? 'L’avversario'} ha vinto`,
            Icon: ShieldAlert,
          }
        : {
            bg: 'bg-[#0D47A1]',
            badge: 'PAREGGIO',
            title: 'Parità perfetta!',
            Icon: Handshake,
          }

  const verdictReasonText = !verdict
    ? ''
    : verdict.reason === 'score'
      ? myOutcome === 'win'
        ? 'Hai totalizzato meno errori rispetto al tuo avversario.'
        : 'Il tuo avversario ha totalizzato meno errori.'
      : verdict.reason === 'time'
        ? myOutcome === 'win'
          ? 'A parità di punteggio, hai consegnato più velocemente!'
          : 'A parità di punteggio, il tuo avversario è stato più veloce.'
        : 'Stesso numero di errori e stesso tempo al secondo!'

  const seenCount = updatedProfile?.seenQuestionIds.length ?? 0
  const seenPct = Math.round((seenCount / ALL_QUESTIONS.length) * 1000) / 10

  const renderPlayerCard = (player: PlayerState, isMe: boolean, isWinner: boolean) => {
    const correct = player.correctCount ?? 0
    const errors = player.errorCount ?? totalQuestions
    const passed = Boolean(player.passed)
    const elapsed = player.elapsedSeconds ?? room.timeLimitSeconds

    return (
      <div
        className={`flex flex-col rounded-2xl border p-3.5 shadow-2xs ${
          isWinner
            ? 'border-emerald-300 bg-emerald-50/40'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-sm font-extrabold text-slate-900">
            {player.nickname}
          </span>
          {isMe && (
            <span className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#0D47A1]">
              TU
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-baseline gap-1">
          <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {correct}/{totalQuestions}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between text-xs font-medium text-slate-600">
          <span>
            {errors} {errors === 1 ? 'errore' : 'errori'}
          </span>
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 tabular-nums">
            <Clock className="h-3 w-3 text-slate-400" />
            {formatSeconds(elapsed)}
          </span>
        </div>

        {/* Esito Ministeriale Ufficiale */}
        <div
          className={`mt-3 flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-extrabold tracking-wide uppercase ${
            passed
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-red-100 text-red-800'
          }`}
        >
          {passed ? (
            <>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              IDONEO · Promosso
            </>
          ) : (
            <>
              <XCircle className="h-3.5 w-3.5 shrink-0" />
              NON IDONEO
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <main className="flex flex-1 flex-col px-4 pt-4 pb-10">
      {/* CARD VERDETTO SFIDA */}
      <section
        id="duel-verdict-card"
        className={`animate-pop-in rounded-2xl p-5 text-white shadow-lg ${heroStyles.bg}`}
      >
        <div className="flex items-center justify-between">
          <span className="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-extrabold tracking-wider uppercase">
            {heroStyles.badge} · Round {room.roundNumber}
          </span>
          <span className="text-xs font-semibold text-white/80">
            {modeCfg.label} ({totalQuestions}Q)
          </span>
        </div>

        <div className="mt-4 flex items-center gap-3.5">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <heroStyles.Icon className="h-7 w-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl leading-tight font-extrabold">{heroStyles.title}</h1>
            <p className="mt-1 text-xs leading-snug font-medium text-white/85">
              {verdictReasonText}
            </p>
          </div>
        </div>
      </section>

      {/* CONFRONTO PUNTEGGI & ESITO MINISTERIALE */}
      {opponent && (
        <section className="mt-4 grid grid-cols-2 gap-2.5">
          {renderPlayerCard(
            room.host,
            role === 'host',
            verdict?.winnerRole === 'host',
          )}
          {renderPlayerCard(
            opponent === room.host ? room.guest! : opponent,
            role === 'guest',
            verdict?.winnerRole === 'guest',
          )}
        </section>
      )}

      <p className="mt-2 text-center text-[11px] font-medium text-slate-500">
        Soglia ministeriale {modeCfg.label}: idoneo con massimo{' '}
        <strong>{room.maxErrorsAllowed}</strong>{' '}
        {room.maxErrorsAllowed === 1 ? 'errore' : 'errori'} (
        {totalQuestions - room.maxErrorsAllowed}/{totalQuestions})
      </p>

      {updatedProfile && (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs font-semibold text-emerald-900">
          <span>
            Salvato · <strong>{updatedProfile.passedTests}/{updatedProfile.totalTests}</strong> idonei
          </span>
          <span className="font-mono text-[11px] font-bold text-emerald-700">
            {seenPct}% domande viste
          </span>
        </div>
      )}

      {/* AZIONI RIVINCITA / STORICO / HOME */}
      <section className="mt-4 flex flex-col gap-2">
        <button
          id="rematch-btn"
          type="button"
          disabled={rematchLoading}
          onClick={handleRematch}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0D47A1] px-5 text-base font-extrabold text-white shadow-md shadow-blue-900/20 transition hover:bg-[#0A3880] active:scale-[0.98] disabled:opacity-70"
        >
          {rematchLoading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Nuova scheda in preparazione...
            </>
          ) : (
            <>
              <RotateCcw className="h-5 w-5" />
              Rivincita (Nuove Domande)
            </>
          )}
        </button>

        {rematchError && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {rematchError}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => navigate('/storico')}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
          >
            <History className="h-4 w-4 text-emerald-600" />
            Storico
          </button>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
          >
            <Home className="h-4 w-4 text-slate-500" />
            Home
          </button>
        </div>
      </section>

      {/* REVISIONE ERRORI PERSONALE */}
      <section id="error-review-section" className="mt-6">
        <button
          type="button"
          onClick={() => setErrorsExpanded((v) => !v)}
          aria-expanded={errorsExpanded}
          className="flex min-h-[52px] w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-2xs"
        >
          <div>
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Revisione dei tuoi errori ({myErrors.length})
            </h2>
            <p className="text-xs font-medium text-slate-500">
              {myErrors.length === 0
                ? 'Nessun errore commesso in questa prova'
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
            {myErrors.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                <p className="mt-2 font-display text-base font-extrabold text-emerald-900">
                  Scheda Perfetta!
                </p>
                <p className="mt-1 text-xs font-medium text-emerald-800">
                  Hai risposto correttamente a tutte le {totalQuestions} domande ministeriali.
                </p>
              </div>
            ) : (
              myErrors.map(({ index, question, userAnswer }) => (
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
                        aria-label={`Ingrandisci figura domanda ${index + 1}`}
                        className="relative h-20 w-20 shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 transition hover:border-blue-300 active:scale-95"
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
  )
}
