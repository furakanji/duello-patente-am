import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Check,
  Clock,
  Copy,
  Loader2,
  Mail,
  Play,
  Share2,
  Swords,
  User,
  UserCheck,
  Users,
} from 'lucide-react'
import { MODE_CONFIGS } from '../data/quizPool'
import { activatePlaying, joinRoom, startMatchCountdown } from '../lib/roomService'
import {
  deriveDefaultNickname,
  getSavedEmail,
  getSavedNickname,
  isValidEmail,
  normalizeEmail,
  saveEmail,
  saveNickname,
} from '../lib/storage'
import type { PlayerRole, RoomDoc } from '../types/quiz'

interface LobbyViewProps {
  room: RoomDoc
  role: PlayerRole | null
  onJoined: (role: PlayerRole) => void
}

export function LobbyView({ room, role, onJoined }: LobbyViewProps) {
  const navigate = useNavigate()
  const [guestEmail, setGuestEmail] = useState(() => getSavedEmail())
  const [guestNickname, setGuestNickname] = useState(() => getSavedNickname())
  const [joining, setJoining] = useState(false)
  const [starting, setStarting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [countdownNum, setCountdownNum] = useState<number>(3)

  const modeCfg = MODE_CONFIGS[room.mode]
  const shareUrl = `${window.location.origin}/play/${room.id}`

  // Gestione countdown sincronizzato 3 -> 2 -> 1 -> playing
  useEffect(() => {
    if (room.status !== 'countdown' || !room.countdownEndsAt) return

    let triggered = false
    const tick = () => {
      const remainingMs = (room.countdownEndsAt ?? 0) - Date.now()
      if (remainingMs <= 0) {
        setCountdownNum(0)
        if (!triggered) {
          triggered = true
          void activatePlaying(room.id)
        }
        return
      }
      setCountdownNum(Math.ceil(remainingMs / 1000))
    }

    tick()
    const timer = window.setInterval(tick, 120)
    return () => window.clearInterval(timer)
  }, [room.id, room.status, room.countdownEndsAt])

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValidEmail(guestEmail)) {
      setError('Inserisci un indirizzo email valido per salvare i tuoi risultati.')
      return
    }
    const cleanEmail = normalizeEmail(guestEmail)
    const cleanNick = guestNickname.trim() || deriveDefaultNickname(cleanEmail)
    if (cleanNick.length < 2) {
      setError('Inserisci un nickname di almeno 2 caratteri.')
      return
    }
    setError(null)
    setJoining(true)
    try {
      saveEmail(cleanEmail)
      saveNickname(cleanNick)
      const res = await joinRoom(room.id, cleanNick, cleanEmail)
      onJoined(res.role)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante l’ingresso nella stanza.')
      setJoining(false)
    }
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      window.prompt('Copia questo link di invito:', shareUrl)
    }
  }

  const handleNativeShare = async () => {
    const shareText = `Ti sfido a Duello Patente AM (${modeCfg.label} · ${modeCfg.questionCount} domande)! Entra qui:`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Duello Patente AM',
          text: shareText,
          url: shareUrl,
        })
        return
      } catch {
        return
      }
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`
    window.open(waUrl, '_blank', 'noopener,noreferrer')
  }

  const handleStart = async () => {
    setStarting(true)
    setError(null)
    try {
      await startMatchCountdown(room.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore avvio sfida.')
      setStarting(false)
    }
  }

  // Overlay Countdown 3-2-1
  if (room.status === 'countdown') {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">
          Preparati · {modeCfg.label} ({modeCfg.questionCount} domande)
        </p>
        <div
          key={countdownNum}
          className={`animate-pop-in mt-6 flex h-32 w-32 items-center justify-center rounded-full bg-[#0D47A1] font-mono font-extrabold text-white shadow-xl shadow-blue-900/25 ${
            countdownNum > 0 ? 'text-6xl' : 'text-3xl tracking-wider'
          }`}
        >
          {countdownNum > 0 ? countdownNum : 'VIA!'}
        </div>
        <p className="mt-6 text-base font-bold text-slate-800">
          {room.host.nickname} <span className="text-slate-400">vs</span>{' '}
          {room.guest?.nickname ?? 'Avversario'}
        </p>
      </main>
    )
  }

  // Caso 1: Stanza piena e visitatore esterno
  if (role === null && room.guest !== null) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-5 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-200 text-slate-600">
          <Users className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-slate-900">Stanza al completo</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-600">
          La sfida tra <strong>{room.host.nickname}</strong> e{' '}
          <strong>{room.guest.nickname}</strong> è già occupata (2/2 giocatori).
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center rounded-xl bg-[#0D47A1] px-5 text-base font-bold text-white shadow-sm transition hover:bg-[#0A3880] active:scale-[0.98]"
        >
          Crea una nuova sfida
        </button>
      </main>
    )
  }

  // Caso 2: Invitato apre il link e inserisce Email + Nickname
  if (role === null) {
    return (
      <main className="flex flex-1 flex-col justify-center px-4 py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0D47A1] text-white">
              <Swords className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider text-blue-700 uppercase">
                Sei stato sfidato!
              </p>
              <h1 className="text-xl font-extrabold text-slate-900">
                {room.host.nickname} ti attende
              </h1>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
            <span className="rounded-md bg-blue-100 px-2 py-0.5 font-bold text-[#0D47A1]">
              {modeCfg.label}
            </span>
            <span>{modeCfg.questionCount} domande</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              {modeCfg.timeLimitSeconds / 60} min
            </span>
            <span>·</span>
            <span>
              Max {modeCfg.maxErrorsAllowed}{' '}
              {modeCfg.maxErrorsAllowed === 1 ? 'errore' : 'errori'}
            </span>
          </div>

          <form onSubmit={handleJoinSubmit} noValidate className="mt-5 flex flex-col gap-4">
            <div>
              <label
                htmlFor="guest-email"
                className="mb-1.5 flex items-center justify-between gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  La tua Email *
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold normal-case ${
                    isValidEmail(guestEmail)
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {isValidEmail(guestEmail) ? 'Valida ✓' : 'Obbligatoria'}
                </span>
              </label>
              <input
                id="guest-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                inputMode="email"
                placeholder="nome@esempio.it"
                value={guestEmail}
                onChange={(e) => {
                  setGuestEmail(e.target.value)
                  if (error) setError(null)
                }}
                className={`min-h-[50px] w-full rounded-xl border px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:bg-white focus:ring-3 focus:outline-none ${
                  isValidEmail(guestEmail)
                    ? 'border-emerald-300 bg-emerald-50/30 focus:border-emerald-500 focus:ring-emerald-500/15'
                    : 'border-slate-300 bg-slate-50 focus:border-[#0D47A1] focus:ring-blue-600/15'
                }`}
              />
              <p className="mt-1 text-[11px] font-medium text-slate-500">
                Obbligatoria per giocare (nessuna verifica richiesta): salva il tuo storico.
              </p>
            </div>

            <div>
              <label
                htmlFor="guest-nickname"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
              >
                <User className="h-3.5 w-3.5 text-slate-400" />
                Il tuo Nickname
              </label>
              <input
                id="guest-nickname"
                type="text"
                maxLength={24}
                autoComplete="nickname"
                placeholder="Es. Luca, Sara..."
                value={guestNickname}
                onChange={(e) => {
                  setGuestNickname(e.target.value)
                  if (error) setError(null)
                }}
                className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#0D47A1] focus:bg-white focus:ring-3 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <button
              id="join-room-btn"
              type="submit"
              disabled={joining || !isValidEmail(guestEmail)}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-bold text-white shadow-md shadow-emerald-900/15 transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {joining ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Accesso in corso...
                </>
              ) : (
                <>
                  <UserCheck className="h-5 w-5" />
                  Entra nella Sfida
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    )
  }

  // Caso 3: Lobby attiva (Host in attesa / Entrambi pronti)
  return (
    <main className="flex flex-1 flex-col px-4 pt-5 pb-8">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            Stanza #{room.id}
          </span>
          <h1 className="text-xl font-extrabold text-slate-900">Lobby Sfida 1v1</h1>
        </div>
        <span className="rounded-lg bg-blue-100 px-2.5 py-1 text-xs font-bold text-[#0D47A1]">
          {modeCfg.label} · {modeCfg.questionCount}Q
        </span>
      </header>

      {/* Card Giocatori VS */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Host */}
          <div className="flex flex-col items-center rounded-xl bg-blue-50/70 p-3 text-center ring-1 ring-blue-100">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0D47A1] font-display text-lg font-extrabold text-white">
              {room.host.nickname.slice(0, 1).toUpperCase()}
            </div>
            <p className="mt-2 w-full truncate text-sm font-bold text-slate-900">
              {room.host.nickname}
            </p>
            <span className="mt-0.5 text-[11px] font-semibold text-blue-700">
              Host {role === 'host' ? '(Tu)' : ''}
            </span>
          </div>

          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 font-display text-xs font-extrabold text-slate-500">
            VS
          </div>

          {/* Guest */}
          {room.guest ? (
            <div className="animate-pop-in flex flex-col items-center rounded-xl bg-emerald-50/80 p-3 text-center ring-1 ring-emerald-200">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 font-display text-lg font-extrabold text-white">
                {room.guest.nickname.slice(0, 1).toUpperCase()}
              </div>
              <p className="mt-2 w-full truncate text-sm font-bold text-slate-900">
                {room.guest.nickname}
              </p>
              <span className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                Pronto {role === 'guest' ? '(Tu)' : ''}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-3 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-200/80 text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <p className="mt-2 text-xs font-semibold text-slate-500">In attesa...</p>
              <span className="mt-0.5 text-[11px] text-slate-400">Invitato</span>
            </div>
          )}
        </div>

        {/* Riepilogo regole */}
        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-600">
          <span>
            Tempo: <strong className="text-slate-800">{modeCfg.timeLimitSeconds / 60} min</strong>
          </span>
          <span>
            Idoneo con max <strong className="text-slate-800">{modeCfg.maxErrorsAllowed}</strong>{' '}
            {modeCfg.maxErrorsAllowed === 1 ? 'errore' : 'errori'}
          </span>
        </div>
      </section>

      {/* Invito Condivisione */}
      {!room.guest && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Invita il tuo avversario</h2>
          <p className="mt-1 text-xs text-slate-600">
            Invia questo link su WhatsApp o copialo: appena entra potrai avviare il duello.
          </p>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <span className="truncate font-mono text-xs font-semibold text-slate-700">
              {shareUrl}
            </span>
            <span className="shrink-0 rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
              {room.id}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              id="copy-invite-link-btn"
              type="button"
              onClick={handleCopyLink}
              className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span className="text-emerald-700">Copiato!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-slate-600" />
                  Copia Link
                </>
              )}
            </button>

            <button
              id="share-invite-btn"
              type="button"
              onClick={handleNativeShare}
              className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
            >
              <Share2 className="h-4 w-4" />
              Condividi
            </button>
          </div>
        </section>
      )}

      {/* Azione Avvio quando entrambi sono presenti */}
      {room.guest && (
        <section className="mt-5">
          {role === 'host' ? (
            <button
              id="start-match-btn"
              type="button"
              disabled={starting}
              onClick={handleStart}
              className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#0D47A1] px-5 text-base font-extrabold text-white shadow-lg shadow-blue-900/25 transition hover:bg-[#0A3880] active:scale-[0.98] disabled:opacity-70"
            >
              {starting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
              Inizia Sfida
            </button>
          ) : (
            <div className="flex items-center justify-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-4 text-center text-sm font-semibold text-[#0D47A1]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>
                In attesa che <strong>{room.host.nickname}</strong> prema &ldquo;Inizia Sfida&rdquo;...
              </span>
            </div>
          )}
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <div className="mt-auto pt-6 text-center">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="min-h-[48px] px-4 text-xs font-semibold text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline"
        >
          Torna alla schermata iniziale
        </button>
      </div>
    </main>
  )
}
