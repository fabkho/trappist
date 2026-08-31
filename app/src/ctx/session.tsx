import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { createAuth, type Auth } from '@/lib/auth'

type SessionValue = Auth & {
  session: Session | null
  isLoading: boolean
}

const SessionContext = createContext<SessionValue | null>(null)

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside <SessionProvider>')
  return value
}

// The calls themselves live in lib/auth so they can be tested against a real
// local stack; the provider only holds the session they produce.
const auth = createAuth(supabase)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setIsLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => sub.subscription.unsubscribe()
  }, [])

  const value = useMemo<SessionValue>(() => ({ session, isLoading, ...auth }), [session, isLoading])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
