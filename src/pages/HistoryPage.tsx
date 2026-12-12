import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpenCheck,
  Clock,
  History,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Swords,
  Trophy,
  XCircle,
} from 'lucide-react'
import { MobileShell } from '../components/MobileShell'
import { ALL_QUESTIONS, formatSeconds } from '../data/quizPool'
import { getPlayerAttempts, getPlayerProfile } from '../lib/profileService'
import {
  getSavedEmail,
  isValidEmail,
  normalizeEmail,
  saveEmail,
} from '../lib/storage'
import type { PlayerProfile, TestAttempt } from '../types/quiz'

type FilterTab = 'all' | 'duel' | 'solo'

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts))
  } catch {
    return new Date(ts).toLocaleString('it-IT')
  }
}

export function HistoryPage() {
  const navigate = useNavigate()
  const [activeEmail, setActiveEmail] = useState(() => getSavedEmail())
  const [emailInput, setEmailInput] = useState(() => getSavedEmail())
  const [editingEmail, setEditingEmail] = useState(() => !getSavedEmail())
  const [inputError, setInputError] = useState<string | null>(null)

  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [attempts, setAttempts] = useState<TestAttempt[]>([])
  const [loading, setLoading] = useState<boolean>(() => isValidEmail(getSavedEmail()))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterTab>('all')
  const [refreshTick, setRefreshTick] = useState(0)

  const triggerRefresh = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    setRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const clean = normalizeEmail(activeEmail)
    if (!isValidEmail(clean)) return
    let active = true

    Promise.all([getPlayerProfile(clean), getPlayerAttempts(clean)])
      .then(([prof, list]) => {
        if (!active) return
        setProfile(prof)
        setAttempts(list)
        setLoadError(null)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Impossibile caricare lo storico. Riprova tra poco.',
        )
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [activeEmail, refreshTick])

  const handleSelectEmail = (e: FormEvent) => {
    e.preventDefault()
    if (!isValidEmail(emailInput)) {
      setInputError('Inserisci un indirizzo email valido.')
      return
    }
    const clean = normalizeEmail(emailInput)
    setInputError(null)
    saveEmail(clean)
    setLoading(true)
    setLoadError(null)
    setActiveEmail(clean)
    setEditingEmail(false)
    setRefreshTick((n) => n + 1)
  }

  const filteredAttempts = useMemo(() => {
    if (filter === 'all') return attempts
    return attempts.filter((a) => a.type === filter)
  }, [attempts, filter])

  const totalTests = profile?.totalTests ?? attempts.length
  const passedTests = profile?.passedTests ?? attempts.filter((a) => a.passed).length
  const passRate = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : 0
  const seenCount = profile?.seenQuestionIds.length ?? 0
  const seenPct = Math.round((seenCount / ALL_QUESTIONS.length) * 1000) / 10

  return (
    <MobileShell>
      <main className="flex flex-1 flex-col px-4 pt-5 pb-10">
        {/* Header */}
        <header className="mb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </button>

          {activeEmail && !editingEmail && (
            <button
              type="button"
              onClick={triggerRefresh}
              disabled={loading}
              aria-label="Aggiorna storico"
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Aggiorna
            </button>
          )}
        </header>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-900/15">
            <History className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold text-slate-900">Storico Risultati</h1>
            {activeEmail && !editingEmail ? (
              <div className="mt-0.5 flex items-center gap-2">
                <span className="truncate text-xs font-medium text-slate-600">
                  {activeEmail}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput(activeEmail)
                    setEditingEmail(true)
                  }}
                  className="shrink-0 text-xs font-bold text-[#0D47A1] underline underline-offset-2"
                >
                  Cambia
                </button>
              </div>
            ) : (
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                Inserisci la tua email per consultare le partite svolte
              </p>
            )}
          </div>
        </div>

        {/* Form inserimento / cambio email */}
        {editingEmail && (
          <form
            onSubmit={handleSelectEmail}
            className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <label
              htmlFor="history-email"
              className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase"
            >
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              Email del tuo profilo
            </label>
            <input
              id="history-email"
              type="email"
              required
              inputMode="email"
              placeholder="nome@esempio.it"
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value)
                if (inputError) setInputError(null)
              }}
              className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-900 focus:border-[#0D47A1] focus:bg-white focus:outline-none"
            />
            {inputError && (
              <p className="text-xs font-semibold text-red-700">{inputError}</p>
            )}
            <button
              id="load-history-btn"
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[#0D47A1] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#0A3880] active:scale-[0.98]"
            >
              Mostra Storico
            </button>
          </form>
        )}

        {loading && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12">
            <Loader2 className="h-8 w-8 animate-spin text-[#0D47A1]" />
            <p className="text-xs font-semibold text-slate-500">Caricamento storico...</p>
          </div>
        )}

        {loadError && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
          >
            {loadError}
          </p>
        )}

        {!loading && activeEmail && !editingEmail && (
          <>
            {/* Riepilogo KPI */}
            <section className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Test Superati
                </p>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
                    {passedTests}
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-400">
                    / {totalTests}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-semibold text-slate-600">
                  {passRate}% di idoneità
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Duelli 1v1
                </p>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-extrabold text-[#0D47A1] tabular-nums">
                    {profile?.duelWins ?? 0}V
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-500">
                    · {profile?.duelLosses ?? 0}P · {profile?.duelDraws ?? 0}=
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-semibold text-slate-600">
                  {profile?.soloTests ?? 0} test da solo (30Q)
                </p>
              </div>
            </section>

            {/* Barra Copertura Domande */}
            <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                <span>Domande ministeriali viste</span>
                <span className="font-mono text-[#0D47A1]">{seenPct}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#0D47A1] transition-all"
                  style={{ width: `${Math.min(100, seenPct)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                <strong>{seenCount.toLocaleString('it-IT')}</strong> domande uniche su{' '}
                <strong>{ALL_QUESTIONS.length.toLocaleString('it-IT')}</strong> totali del PDF AM.
              </p>
            </section>

            {/* Filtri */}
            <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/70 p-1">
              {(
                [
                  ['all', `Tutti (${attempts.length})`],
                  ['duel', 'Duelli 1v1'],
                  ['solo', 'Solo 30'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                    filter === key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Lista Partite */}
            <section className="mt-3 flex flex-col gap-2.5">
              {filteredAttempts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
                  <p className="font-display text-sm font-bold text-slate-800">
                    Nessun test completato finora
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Completa una sfida 1v1 o un test da 30 domande per iniziare a costruire il tuo
                    storico.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Link
                      to="/solo"
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#0D47A1] px-3 text-xs font-bold text-white"
                    >
                      <BookOpenCheck className="h-4 w-4" />
                      Test Solo 30
                    </Link>
                    <Link
                      to="/"
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
                    >
                      <Swords className="h-4 w-4" />
                      Sfida 1v1
                    </Link>
                  </div>
                </div>
              ) : (
                filteredAttempts.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            item.type === 'duel'
                              ? 'bg-blue-100 text-[#0D47A1]'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.type === 'duel' ? (
                            <>
                              <Swords className="h-3 w-3" />
                              1v1 · {item.mode === 'light' ? '10Q' : '30Q'}
                            </>
                          ) : (
                            <>
                              <BookOpenCheck className="h-3 w-3" />
                              Solo · 30Q
                            </>
                          )}
                        </span>

                        {item.type === 'duel' && item.duelOutcome && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              item.duelOutcome === 'win'
                                ? 'bg-amber-100 text-amber-900'
                                : item.duelOutcome === 'loss'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {item.duelOutcome === 'win' && <Trophy className="h-3 w-3" />}
                            {item.duelOutcome === 'win'
                              ? 'Vinto'
                              : item.duelOutcome === 'loss'
                                ? 'Perso'
                                : 'Pareggio'}
                          </span>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                          item.passed
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {item.passed ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            IDONEO
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" />
                            NON IDONEO
                          </>
                        )}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                          {item.correctCount}/{item.totalQuestions}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          ({item.errorCount}{' '}
                          {item.errorCount === 1 ? 'errore' : 'errori'})
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-700 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatSeconds(item.elapsedSeconds)}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] font-medium text-slate-500">
                      <span className="truncate">
                        {item.type === 'duel' && item.opponentNickname
                          ? `vs ${item.opponentNickname}`
                          : 'Simulazione individuale'}
                      </span>
                      <span className="shrink-0">{formatDateTime(item.completedAt)}</span>
                    </div>
                  </article>
                ))
              )}
            </section>
          </>
        )}
      </main>
    </MobileShell>
  )
}
