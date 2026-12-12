import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  Clock,
  History,
  Loader2,
  Mail,
  ShieldCheck,
  Swords,
  User,
  Zap,
} from 'lucide-react'
import { MobileShell } from '../components/MobileShell'
import { ALL_QUESTIONS, MODE_CONFIGS } from '../data/quizPool'
import { getPlayerProfile } from '../lib/profileService'
import { createRoom } from '../lib/roomService'
import {
  deriveDefaultNickname,
  getSavedEmail,
  getSavedNickname,
  isValidEmail,
  normalizeEmail,
  saveEmail,
  saveNickname,
} from '../lib/storage'
import type { GameMode, PlayerProfile } from '../types/quiz'

export function HomePage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState(() => getSavedEmail())
  const [nickname, setNickname] = useState(() => getSavedNickname())
  const [mode, setMode] = useState<GameMode>('light')
  const [joinCode, setJoinCode] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [profileSummary, setProfileSummary] = useState<PlayerProfile | null>(null)

  useEffect(() => {
    const saved = getSavedEmail()
    if (!saved || !isValidEmail(saved)) return
    let active = true
    void getPlayerProfile(saved)
      .then((prof) => {
        if (active) setProfileSummary(prof)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValidEmail(email)) {
      setError('Inserisci un indirizzo email valido (nessuna verifica richiesta).')
      return
    }
    const cleanEmail = normalizeEmail(email)
    const cleanNick = nickname.trim() || deriveDefaultNickname(cleanEmail)
    if (cleanNick.length < 2) {
      setError('Inserisci un nickname di almeno 2 caratteri.')
      return
    }

    setError(null)
    setIsCreating(true)
    try {
      saveEmail(cleanEmail)
      saveNickname(cleanNick)
      const { roomId } = await createRoom(mode, cleanNick, cleanEmail)
      navigate(`/play/${roomId}`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossibile creare la stanza. Controlla la connessione e riprova.',
      )
      setIsCreating(false)
    }
  }

  const emailValid = isValidEmail(email)

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault()
    if (!emailValid) {
      setError('Inserisci prima la tua email per entrare in una sfida.')
      document.getElementById('host-email')?.focus()
      return
    }
    const clean = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (clean.length < 4) {
      setError('Inserisci il codice stanza ricevuto dal tuo amico.')
      return
    }
    saveEmail(email)
    if (nickname.trim().length >= 2) {
      saveNickname(nickname.trim())
    }
    navigate(`/play/${clean}`)
  }

  const seenPercent = profileSummary
    ? Math.round((profileSummary.seenQuestionIds.length / ALL_QUESTIONS.length) * 1000) / 10
    : 0

  return (
    <MobileShell>
      <main className="flex flex-1 flex-col px-4 pt-5 pb-8">
        {/* Header / Brand */}
        <header className="mb-4 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0D47A1] text-white shadow-md shadow-blue-900/20">
            <Swords className="h-6 w-6" strokeWidth={2.2} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-[21px] leading-tight font-extrabold tracking-tight text-slate-900">
              Duello Patente AM
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              Sfida 1v1 live · Allenamento Esame 30 domande
            </p>
          </div>
        </header>

        {/* Azioni Rapide: Solo 30 Domande + Storico */}
        <nav aria-label="Modalità rapide" className="mb-4 grid grid-cols-2 gap-2.5">
          <Link
            id="nav-solo-link"
            to="/solo"
            className="flex min-h-[54px] items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50 active:scale-[0.98]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D47A1] text-white">
              <BookOpenCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-xs font-extrabold text-slate-900">
                Sfida da Solo
              </p>
              <p className="truncate text-[11px] font-medium text-blue-800">
                Esame 30Q · 30m
              </p>
            </div>
          </Link>

          <Link
            id="nav-history-link"
            to="/storico"
            className="flex min-h-[54px] items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-left shadow-2xs transition hover:border-slate-300 active:scale-[0.98]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <History className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-xs font-extrabold text-slate-900">
                Il tuo Storico
              </p>
              <p className="truncate text-[11px] font-medium text-slate-600">
                {profileSummary
                  ? `${profileSummary.passedTests}/${profileSummary.totalTests} idonei · ${seenPercent}%`
                  : 'Risultati & idonei'}
              </p>
            </div>
          </Link>
        </nav>

        {/* Form Profilo & Creazione Stanza 1v1 */}
        <form
          onSubmit={handleCreateRoom}
          noValidate
          className="flex flex-col gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-slate-900">
              Crea Sfida 1v1
            </h2>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                emailValid
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {emailValid ? 'Email pronta ✓' : 'Email obbligatoria'}
            </span>
          </div>

          {/* Email */}
          <div>
            <label
              htmlFor="host-email"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
            >
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              La tua Email *
            </label>
            <input
              id="host-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              placeholder="nome@esempio.it"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) setError(null)
              }}
              className={`min-h-[50px] w-full rounded-xl border px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 transition focus:bg-white focus:ring-3 focus:outline-none ${
                emailValid
                  ? 'border-emerald-300 bg-emerald-50/30 focus:border-emerald-500 focus:ring-emerald-500/15'
                  : 'border-slate-300 bg-slate-50/70 focus:border-[#0D47A1] focus:ring-blue-600/15'
              }`}
            />
            <p className="mt-1 text-[11px] font-medium text-slate-500">
              Obbligatoria per giocare (nessuna verifica richiesta): salva storico e statistiche.
            </p>
          </div>

          {/* Nickname */}
          <div>
            <label
              htmlFor="host-nickname"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
            >
              <User className="h-3.5 w-3.5 text-slate-400" />
              Il tuo Nickname
            </label>
            <input
              id="host-nickname"
              type="text"
              maxLength={24}
              autoComplete="nickname"
              placeholder="Es. Marco, Giulia..."
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value)
                if (error) setError(null)
              }}
              className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50/70 px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 transition focus:border-[#0D47A1] focus:bg-white focus:ring-3 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          {/* Selezione Modalità */}
          <div>
            <span className="mb-2 block text-xs font-bold tracking-wider text-slate-600 uppercase">
              Modalità sfida 1v1
            </span>
            <div className="grid grid-cols-1 gap-2">
              {(['light', 'full'] as const).map((modeKey) => {
                const cfg = MODE_CONFIGS[modeKey]
                const selected = mode === modeKey
                const Icon = modeKey === 'light' ? Zap : Award

                return (
                  <button
                    key={modeKey}
                    id={`mode-${modeKey}-btn`}
                    type="button"
                    onClick={() => setMode(modeKey)}
                    aria-pressed={selected}
                    className={`flex min-h-[70px] w-full items-start gap-3 rounded-xl border-2 p-3 text-left transition active:scale-[0.99] ${
                      selected
                        ? 'border-[#0D47A1] bg-blue-50/60 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                        selected
                          ? 'bg-[#0D47A1] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-slate-900">
                          {cfg.label}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            selected
                              ? 'bg-[#0D47A1] text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {cfg.questionCount} domande
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {cfg.timeLimitSeconds / 60} min
                        </span>
                        <span>
                          Max <strong className="text-slate-800">{cfg.maxErrorsAllowed}</strong>{' '}
                          {cfg.maxErrorsAllowed === 1 ? 'errore' : 'errori'} per Idoneo
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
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
            id="create-challenge-btn"
            type="submit"
            disabled={isCreating || !emailValid}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D47A1] px-5 text-base font-bold text-white shadow-md shadow-blue-900/20 transition hover:bg-[#0A3880] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isCreating ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Creazione stanza...
              </>
            ) : (
              <>
                Crea Sfida 1v1
                <ArrowRight className="h-5 w-5" />
              </>
            )}
          </button>
        </form>

        {/* Entra con codice */}
        <form
          onSubmit={handleJoinByCode}
          className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs"
        >
          <label
            htmlFor="join-room-code"
            className="mb-2 block text-xs font-bold tracking-wider text-slate-600 uppercase"
          >
            Hai già un codice stanza?
          </label>
          <div className="flex gap-2">
            <input
              id="join-room-code"
              type="text"
              maxLength={8}
              placeholder="ES. AM7K2P"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-sm font-bold tracking-widest text-slate-900 uppercase placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#0D47A1] focus:bg-white focus:outline-none"
            />
            <button
              id="join-by-code-btn"
              type="submit"
              className="flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800 active:scale-[0.98]"
            >
              Entra
            </button>
          </div>
        </form>

        {/* Footer autorevolezza dataset */}
        <footer className="mt-auto pt-6 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-2xs ring-1 ring-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              <strong>{ALL_QUESTIONS.length.toLocaleString('it-IT')}</strong> domande ufficiali MIT
              (Patente AM)
            </span>
          </div>
        </footer>
      </main>
    </MobileShell>
  )
}
