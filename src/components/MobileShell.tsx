import type { ReactNode } from 'react'
import { WifiOff } from 'lucide-react'
import { isFirebaseConfigured } from '../lib/firebase'

interface MobileShellProps {
  children: ReactNode
}

export function MobileShell({ children }: MobileShellProps) {
  return (
    <div className="min-h-dvh w-full bg-slate-200/80 sm:py-0">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-hidden bg-[#F4F6F9] text-slate-900 sm:border-x sm:border-slate-300/80 sm:shadow-xl">
        {!isFirebaseConfigured && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-center text-[11px] font-medium text-amber-900"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              Modalità Demo Locale (aggiungi le chiavi Firebase in <code>.env</code> per il multiplayer online)
            </span>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
