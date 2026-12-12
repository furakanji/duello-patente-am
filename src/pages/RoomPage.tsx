import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, Home, Loader2 } from 'lucide-react'
import { LobbyView } from '../components/LobbyView'
import { MobileShell } from '../components/MobileShell'
import { QuizView } from '../components/QuizView'
import { ResultsView } from '../components/ResultsView'
import { WaitingResultsView } from '../components/WaitingResultsView'
import { ensureAuthUid } from '../lib/firebase'
import { subscribeRoom } from '../lib/roomService'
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

  const me = role === 'host' ? room.host : room.guest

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
