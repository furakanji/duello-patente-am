import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, Home, Loader2, Mail } from 'lucide-react'
import { LobbyView } from '../components/LobbyView'
import { MobileShell } from '../components/MobileShell'
import { QuizView } from '../components/QuizView'
import { ResultsView } from '../components/ResultsView'
import { WaitingResultsView } from '../components/WaitingResultsView'
import { ensureAuthUid } from '../lib/firebase'
import { subscribeRoom, updatePlayerEmail } from '../lib/roomService'
import { getSavedEmail, isValidEmail, normalizeEmail, saveEmail } from '../lib/storage'
import type { PlayerRole, RoomDoc } from '../types/quiz'

export function RoomPage() {
  const { roomId = '' } = useParams<{ roomId: string }>()
  const normalizedRoomId = roomId.trim().toUpperCase()
  return <RoomSession key={normalizedRoomId} normalizedRoomId={normalizedRoomId} />
}

function RoomSession({ normalizedRoomId }: { normalizedRoomId: string }) {
  const navigate = useNavigate()

  const [uid, setUid] = useState<string | null>(null)
  const [room, setRoom] = useState<RoomDoc | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [explicitRole, setExplicitRole] = useState<PlayerRole | null>(null)

  const [missingEmailInput, setMissingEmailInput] = useState(() => getSavedEmail())
  const [savingEmail, setSavingEmail] = useState(false)
  const [emailGateError, setEmailGateError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | null = null

    void ensureAuthUid()
      .then((resolvedUid) => {
        if (!active) return
        setUid(resolvedUid)
        unsubscribe = subscribeRoom(
          normalizedRoomId,
          (nextRoom) => {
            if (!active) return
            setRoom(nextRoom)
          },
          (err) => {
            if (!active) return
            setError(err.message || 'Errore di connessione alla stanza.')
          },
        )
      })
      .catch((err) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Impossibile inizializzare la sessione anonima Firebase.',
        )
      })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [normalizedRoomId])

  const role: PlayerRole | null = useMemo(() => {
    if (!room || !uid) return explicitRole
    if (room.host.uid === uid) return 'host'
    if (room.guest?.uid === uid) return 'guest'
    return explicitRole
  }, [room, uid, explicitRole])

  // Caricamento iniziale
  if (room === undefined && !error) {
    return (
      <MobileShell>
        <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <Loader2 className="h-9 w-9 animate-spin text-[#0D47A1]" />
          <p className="text-sm font-semibold text-slate-600">
            Connessione alla stanza <span className="font-mono font-bold">{normalizedRoomId}</span>...
          </p>
        </main>
      </MobileShell>
    )
  }

  // Errore connessione o stanza inesistente
  if (error || !room) {
    return (
      <MobileShell>
        <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-100 text-red-600">
            <AlertCircle className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900">
            {error ? 'Errore di connessione' : 'Stanza non trovata'}
          </h1>
          <p className="mt-2 max-w-xs text-sm text-slate-600">
            {error ??
              `La stanza "${normalizedRoomId}" non esiste o il link di invito non è corretto.`}
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-6 flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-[#0D47A1] px-5 text-base font-bold text-white shadow-sm transition hover:bg-[#0A3880] active:scale-[0.98]"
          >
            <Home className="h-5 w-5" />
            Torna alla Home
          </button>
        </main>
      </MobileShell>
    )
  }

  const me = role === 'host' ? room.host : role === 'guest' ? room.guest : null

  // Blocco email obbligatoria per qualsiasi giocatore già in stanza privo di email valida
  if (role !== null && me && !isValidEmail(me.email || '')) {
    const handleSaveMissingEmail = async (e: FormEvent) => {
      e.preventDefault()
      if (!isValidEmail(missingEmailInput)) {
        setEmailGateError('Inserisci un indirizzo email valido prima di iniziare a giocare.')
        return
      }
      setEmailGateError(null)
      setSavingEmail(true)
      try {
        const clean = normalizeEmail(missingEmailInput)
        saveEmail(clean)
        await updatePlayerEmail(room.id, role, clean)
      } catch (err) {
        setEmailGateError(err instanceof Error ? err.message : 'Errore salvataggio email.')
        setSavingEmail(false)
      }
    }

    return (
      <MobileShell>
        <main className="flex flex-1 flex-col justify-center px-4 py-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0D47A1] text-white">
                <Mail className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">Email obbligatoria</h1>
                <p className="text-xs font-medium text-slate-600">
                  Inserisci la tua email per registrare i risultati prima di giocare.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveMissingEmail} noValidate className="mt-5 flex flex-col gap-3.5">
              <input
                id="room-email-gate-input"
                type="email"
                required
                autoFocus
                inputMode="email"
                placeholder="nome@esempio.it"
                value={missingEmailInput}
                onChange={(e) => {
                  setMissingEmailInput(e.target.value)
                  if (emailGateError) setEmailGateError(null)
                }}
                className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-900 focus:border-[#0D47A1] focus:bg-white focus:outline-none"
              />
              {emailGateError && (
                <p role="alert" className="text-xs font-semibold text-red-700">
                  {emailGateError}
                </p>
              )}
              <button
                type="submit"
                disabled={savingEmail || !isValidEmail(missingEmailInput)}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D47A1] px-4 text-base font-bold text-white transition hover:bg-[#0A3880] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingEmail ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Continua e Gioca'}
              </button>
            </form>
          </div>
        </main>
      </MobileShell>
    )
  }

  // Giocatore non ancora iscritto o Lobby/Countdown
  if (
    role === null ||
    room.status === 'waiting' ||
    room.status === 'ready' ||
    room.status === 'countdown'
  ) {
    return (
      <MobileShell>
        <LobbyView room={room} role={role} onJoined={(joinedRole) => setExplicitRole(joinedRole)} />
      </MobileShell>
    )
  }

  // Quiz in corso (non ancora consegnato)
  if (room.status === 'playing' && me && !me.finished && uid) {
    return (
      <MobileShell>
        <QuizView
          key={`${room.id}-r${room.roundNumber}`}
          room={room}
          role={role}
          uid={uid}
        />
      </MobileShell>
    )
  }

  // Ho consegnato ma l'avversario sta ancora rispondendo
  if (room.status === 'playing' && me?.finished) {
    return (
      <MobileShell>
        <WaitingResultsView room={room} role={role} />
      </MobileShell>
    )
  }

  // Sblocco simultaneo dei risultati e revisione errori
  return (
    <MobileShell>
      <ResultsView room={room} role={role} />
    </MobileShell>
  )
}
