import { useEffect, useState } from 'react'
import { CheckCircle2, Clock, Hourglass } from 'lucide-react'
import { formatSeconds } from '../data/quizPool'
import { finalizeExpiredRoom } from '../lib/roomService'
import type { PlayerRole, RoomDoc } from '../types/quiz'

interface WaitingResultsViewProps {
  room: RoomDoc
  role: PlayerRole
}

export function WaitingResultsView({ room, role }: WaitingResultsViewProps) {
  const me = role === 'host' ? room.host : room.guest
  const opponent = role === 'host' ? room.guest : room.host

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!room.startedAt) return 0
    const elapsed = Math.floor((Date.now() - room.startedAt) / 1000)
    return Math.max(0, room.timeLimitSeconds - elapsed)
  })

  useEffect(() => {
    if (!room.startedAt) return

    let expiryTriggered = false
    const tick = () => {
      const now = Date.now()
      const elapsed = Math.floor((now - room.startedAt!) / 1000)
      const left = Math.max(0, room.timeLimitSeconds - elapsed)
      setRemainingSeconds(left)

      // Se scade il tempo (+ 2.5s di grazia per il client avversario), sblocca i risultati
      if (now >= room.startedAt! + room.timeLimitSeconds * 1000 + 2500 && !expiryTriggered) {
        expiryTriggered = true
        void finalizeExpiredRoom(room.id)
      }
    }

    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [room.id, room.startedAt, room.timeLimitSeconds])

  const myElapsed = me?.elapsedSeconds ?? 0

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
      <div className="animate-pop-in flex h-20 w-20 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-inner">
        <CheckCircle2 className="h-11 w-11" strokeWidth={2.2} />
      </div>

      <h1 className="mt-5 text-2xl font-extrabold text-slate-900">
        Hai consegnato in{' '}
        <span className="font-mono text-[#0D47A1] tabular-nums">{formatSeconds(myElapsed)}</span>!
      </h1>

      <p className="mt-2.5 max-w-xs text-sm leading-relaxed font-medium text-slate-600">
        In attesa che <strong className="text-slate-900">{opponent?.nickname ?? 'l’avversario'}</strong>{' '}
        termini la prova...
      </p>

      <div className="mt-6 flex w-full max-w-xs flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-800">
          <Hourglass className="h-4 w-4 animate-spin text-amber-600" />
          <span>Risultati bloccati fino alla fine di entrambi</span>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-slate-400" />
            Tempo residuo prova
          </span>
          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
            {formatSeconds(remainingSeconds)}
          </span>
        </div>
      </div>

      <p className="mt-5 max-w-xs text-xs text-slate-500">
        Appena {opponent?.nickname ?? 'il tuo avversario'} consegnerà (o allo scadere del timer),
        verrà mostrato il verdetto del duello e la revisione dei tuoi errori.
      </p>
    </main>
  )
}
