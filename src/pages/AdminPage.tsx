import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react'
import { ALL_QUESTIONS, formatSeconds } from '../data/quizPool'
import { getAllProfilesForAdmin, getPlayerAttempts } from '../lib/profileService'
import type { PlayerProfile, TestAttempt } from '../types/quiz'

const ADMIN_PIN = (import.meta.env.VITE_ADMIN_PIN?.trim() || 'AM2026ADMIN')
const ADMIN_SESSION_KEY = 'duello_am_admin_unlocked_v1'

type SortBy = 'recent' | 'tests' | 'coverage_desc' | 'coverage_asc' | 'pass_rate'

function formatDate(ts: number): string {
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

export function AdminPage() {
  const navigate = useNavigate()
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1'
    } catch {
      return false
    }
  })
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)

  const [profiles, setProfiles] = useState<PlayerProfile[]>([])
  const [loading, setLoading] = useState<boolean>(unlocked)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('recent')
  const [refreshTick, setRefreshTick] = useState(0)

  const [expandedEmail, setExpandedEmail] = useState<string | null>(null)
  const [attemptsByEmail, setAttemptsByEmail] = useState<Record<string, TestAttempt[]>>({})
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null)

  const totalPool = ALL_QUESTIONS.length

  const triggerRefresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!unlocked) return
    let active = true

    getAllProfilesForAdmin()
      .then((list) => {
        if (!active) return
        setProfiles(list)
        setError(null)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(
          err instanceof Error ? err.message : 'Errore nel caricamento dei profili.',
        )
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [unlocked, refreshTick])

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault()
    if (pinInput.trim() === ADMIN_PIN) {
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, '1')
      } catch {
        // Ignore
      }
      setPinError(null)
      setPinInput('')
      setLoading(true)
      setUnlocked(true)
    } else {
      setPinError('Codice admin non corretto.')
    }
  }

  const handleLock = () => {
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY)
    } catch {
      // Ignore
    }
    setUnlocked(false)
    setProfiles([])
  }

  const toggleExpandProfile = async (email: string) => {
    if (expandedEmail === email) {
      setExpandedEmail(null)
      return
    }
    setExpandedEmail(email)
    if (!attemptsByEmail[email]) {
      setLoadingEmail(email)
      try {
        const rows = await getPlayerAttempts(email)
        setAttemptsByEmail((prev) => ({ ...prev, [email]: rows }))
      } catch {
        setAttemptsByEmail((prev) => ({ ...prev, [email]: [] }))
      } finally {
        setLoadingEmail(null)
      }
    }
  }

  const globalStats = useMemo(() => {
    const count = profiles.length
    const totalTests = profiles.reduce((acc, p) => acc + (p.totalTests ?? 0), 0)
    const totalPassed = profiles.reduce((acc, p) => acc + (p.passedTests ?? 0), 0)
    const avgCoveragePct =
      count > 0
        ? Math.round(
            (profiles.reduce(
              (acc, p) => acc + ((p.seenQuestionIds?.length ?? 0) / totalPool) * 100,
              0,
            ) /
              count) *
              10,
          ) / 10
        : 0
    const passRate = totalTests > 0 ? Math.round((totalPassed / totalTests) * 100) : 0
    return { count, totalTests, totalPassed, passRate, avgCoveragePct }
  }, [profiles, totalPool])

  const visibleProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = q
      ? profiles.filter(
          (p) =>
            p.email.toLowerCase().includes(q) ||
            p.nickname.toLowerCase().includes(q),
        )
      : [...profiles]

    filtered.sort((a, b) => {
      const aSeen = a.seenQuestionIds?.length ?? 0
      const bSeen = b.seenQuestionIds?.length ?? 0
      const aPass = a.totalTests > 0 ? a.passedTests / a.totalTests : -1
      const bPass = b.totalTests > 0 ? b.passedTests / b.totalTests : -1

      switch (sortBy) {
        case 'tests':
          return b.totalTests - a.totalTests
        case 'coverage_desc':
          return bSeen - aSeen
        case 'coverage_asc':
          return aSeen - bSeen
        case 'pass_rate':
          return bPass - aPass
        case 'recent':
        default:
          return b.lastActiveAt - a.lastActiveAt
      }
    })
    return filtered
  }, [profiles, searchQuery, sortBy])

  const exportCsv = () => {
    const header = [
      'Email',
      'Nickname',
      'Test Totali',
      'Test Superati (Idoneo)',
      '% Superati',
      'Duelli 1v1',
      'Vittorie 1v1',
      'Test Solo 30',
      'Domande Uniche Sottoposte',
      `% Copertura su ${totalPool}`,
      'Ultima Attivita',
    ]
    const lines = [header.join(';')]
    for (const p of visibleProfiles) {
      const seen = p.seenQuestionIds?.length ?? 0
      const seenPct = ((seen / totalPool) * 100).toFixed(1).replace('.', ',')
      const passPct =
        p.totalTests > 0 ? Math.round((p.passedTests / p.totalTests) * 100) : 0
      const row = [
        p.email,
        p.nickname.replace(/;/g, ','),
        p.totalTests,
        p.passedTests,
        `${passPct}%`,
        p.duelTests,
        p.duelWins,
        p.soloTests,
        seen,
        `${seenPct}%`,
        new Date(p.lastActiveAt).toISOString(),
      ]
      lines.push(row.join(';'))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `report_patente_am_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // ==========================================================================
  // SCHERMATA ACCESSO ADMIN PROTETTA DA CODICE
  // ==========================================================================
  if (!unlocked) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-slate-200/80 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Area Riservata Admin</h1>
              <p className="text-xs font-medium text-slate-500">
                Monitoraggio profili e copertura quiz AM
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="mt-5 flex flex-col gap-3.5">
            <div>
              <label
                htmlFor="admin-pin-input"
                className="mb-1.5 block text-xs font-bold tracking-wider text-slate-600 uppercase"
              >
                Codice Segreto Admin
              </label>
              <input
                id="admin-pin-input"
                type="password"
                required
                autoFocus
                placeholder="Inserisci il codice..."
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value)
                  if (pinError) setPinError(null)
                }}
                className="min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-base font-bold text-slate-900 focus:border-[#0D47A1] focus:bg-white focus:outline-none"
              />
            </div>

            {pinError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {pinError}
              </p>
            )}

            <button
              id="admin-unlock-btn"
              type="submit"
              className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-extrabold text-white transition hover:bg-slate-800 active:scale-[0.98]"
            >
              Sblocca Dashboard Admin
            </button>
          </form>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Torna all&apos;app
          </button>
        </div>
      </div>
    )
  }

  // ==========================================================================
  // DASHBOARD ADMIN SBLOCCATA
  // ==========================================================================
  return (
    <div className="min-h-dvh w-full bg-[#F4F6F9] text-slate-900">
      <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pt-5 pb-12">
        {/* Top bar */}
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">Admin · Patente AM</h1>
              <p className="text-xs font-medium text-slate-600">
                Database ministeriale: <strong>{totalPool.toLocaleString('it-IT')}</strong> domande
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={triggerRefresh}
              disabled={loading}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Aggiorna
            </button>

            <button
              type="button"
              onClick={exportCsv}
              disabled={visibleProfiles.length === 0}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-4 w-4 text-[#0D47A1]" />
              CSV
            </button>

            <button
              type="button"
              onClick={handleLock}
              aria-label="Blocca pagina admin"
              className="flex h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              Esci
            </button>
          </div>
        </header>

        {/* KPI Globali */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Profili
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
              {globalStats.count}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Test Svolti
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#0D47A1] tabular-nums">
              {globalStats.totalTests}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Idonei
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
              {globalStats.passRate}%
            </p>
            <p className="text-[10px] font-semibold text-slate-500">
              {globalStats.totalPassed}/{globalStats.totalTests} superati
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Copertura Media
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
              {globalStats.avgCoveragePct}%
            </p>
            <p className="text-[10px] font-semibold text-slate-500">su {totalPool} domande</p>
          </div>
        </section>

        {/* Ricerca e Ordinamento */}
        <section className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="admin-search-input"
              type="search"
              placeholder="Cerca per email o nickname..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm font-medium text-slate-900 shadow-2xs focus:border-[#0D47A1] focus:outline-none"
            />
          </div>

          <select
            aria-label="Ordina profili"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 shadow-2xs focus:border-[#0D47A1] focus:outline-none"
          >
            <option value="recent">Ordina: Più recenti</option>
            <option value="tests">Ordina: Più test svolti</option>
            <option value="coverage_desc">Ordina: % Domande più alta</option>
            <option value="coverage_asc">Ordina: % Domande più bassa</option>
            <option value="pass_rate">Ordina: % Idonei più alta</option>
          </select>
        </section>

        {error && (
          <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        {loading && profiles.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
            <Loader2 className="h-8 w-8 animate-spin text-[#0D47A1]" />
            <p className="text-xs font-semibold text-slate-500">Caricamento profili...</p>
          </div>
        ) : visibleProfiles.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="font-display text-sm font-bold text-slate-800">
              Nessun profilo trovato
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Appena i giocatori si registrano con la propria email, appariranno qui con test e
              percentuale di domande sottoposte.
            </p>
          </div>
        ) : (
          <section id="admin-profiles-list" className="mt-4 flex flex-col gap-3">
            {visibleProfiles.map((p) => {
              const seenCount = p.seenQuestionIds?.length ?? 0
              const seenPct = Math.round((seenCount / totalPool) * 1000) / 10
              const passPct =
                p.totalTests > 0 ? Math.round((p.passedTests / p.totalTests) * 100) : 0
              const isExpanded = expandedEmail === p.email
              const userAttempts = attemptsByEmail[p.email]

              return (
                <article
                  key={p.email}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => void toggleExpandProfile(p.email)}
                    aria-expanded={isExpanded}
                    className="w-full p-4 text-left transition hover:bg-slate-50/70"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate font-display text-base font-extrabold text-slate-900">
                            {p.nickname}
                          </h2>
                          <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                            {p.totalTests} {p.totalTests === 1 ? 'test' : 'test'}
                          </span>
                        </div>
                        <p className="truncate text-xs font-medium text-slate-600">{p.email}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Ultima attività: {formatDate(p.lastActiveAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div className="text-right">
                          <p className="font-mono text-lg leading-none font-extrabold text-[#0D47A1] tabular-nums">
                            {seenPct.toFixed(1)}%
                          </p>
                          <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                            domande viste
                          </p>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-5 w-5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Barra copertura domande ministeriali */}
                    <div className="mt-3">
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#0D47A1] transition-all"
                          style={{ width: `${Math.min(100, seenPct)}%` }}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium text-slate-600">
                        <span>
                          Copertura: <strong className="text-slate-900">{seenCount}</strong> /{' '}
                          {totalPool.toLocaleString('it-IT')} domande uniche
                        </span>
                        <span>
                          Idonei:{' '}
                          <strong className="text-emerald-700">
                            {p.passedTests}/{p.totalTests}
                          </strong>{' '}
                          ({passPct}%) · 1v1: <strong>{p.duelTests}</strong> · Solo:{' '}
                          <strong>{p.soloTests}</strong>
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* Dettaglio espandibile storico del profilo */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                      <p className="mb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        Storico test di {p.nickname}
                      </p>

                      {loadingEmail === p.email ? (
                        <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Caricamento storico...
                        </div>
                      ) : !userAttempts || userAttempts.length === 0 ? (
                        <p className="py-2 text-xs text-slate-500">
                          Nessun test completato registrato per questo profilo.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {userAttempts.map((a) => (
                            <div
                              key={a.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                    a.passed
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-red-100 text-red-800'
                                  }`}
                                >
                                  {a.passed ? (
                                    <ShieldCheck className="h-3 w-3" />
                                  ) : (
                                    <XCircle className="h-3 w-3" />
                                  )}
                                  {a.passed ? 'IDONEO' : 'NON IDONEO'}
                                </span>
                                <span className="font-mono font-bold text-slate-900">
                                  {a.correctCount}/{a.totalQuestions}
                                </span>
                                <span className="text-slate-500">
                                  {a.type === 'duel'
                                    ? `1v1${a.opponentNickname ? ` vs ${a.opponentNickname}` : ''}`
                                    : 'Solo 30'}
                                </span>
                              </div>

                              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Clock className="h-3 w-3" />
                                  {formatSeconds(a.elapsedSeconds)}
                                </span>
                                <span>{formatDate(a.completedAt)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </section>
        )}
      </div>
    </div>
  )
}
