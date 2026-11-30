import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getMe, type PublicUser } from '../api/auth'
import { ApiError, setLoginExpiredHandler } from '../api/request'

const TOKEN_KEY = 'auth_token'

type AuthContextValue = {
  token: string | null
  user: PublicUser | null
  // True while a saved token is being checked with the backend after a page load
  isRestoring: boolean
  signIn: (user: PublicUser, token: string) => void
  signOut: () => void
  // The password typed on the sign-up or login page, for the verify page to send with the code
  // (the backend sets the password at verification). Kept in memory only, never in storage, so
  // a refresh forgets it and the verify page asks for it instead.
  pendingPassword: { email: string; password: string } | null
  rememberPassword: (email: string, password: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Storage can be unavailable (private windows, blocked site data), so every access is guarded
function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function storeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // The student stays logged in until the page is closed
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(readStoredToken)
  const [user, setUser] = useState<PublicUser | null>(null)
  const [isRestoring, setIsRestoring] = useState(() => readStoredToken() !== null)
  const [pendingPassword, setPendingPassword] = useState<AuthContextValue['pendingPassword']>(null)

  // After a refresh, ask the backend who the saved token belongs to
  useEffect(() => {
    const token = readStoredToken()
    if (!token) return

    let cancelled = false
    getMe(token)
      .then((restoredUser) => {
        if (!cancelled) setUser(restoredUser)
      })
      .catch((error: unknown) => {
        // 401: the token expired or is invalid. 404: the account was deleted.
        // Any other failure (such as the server being down) keeps the token for next time.
        if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
          storeToken(null)
          if (!cancelled) setToken(null)
        }
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const signIn = useCallback((signedInUser: PublicUser, token: string) => {
    setToken(token)
    storeToken(token)
    setUser(signedInUser)
    setIsRestoring(false)
    setPendingPassword(null)
  }, [])

  // Tokens aren't tracked by the server, so logging out just forgets the token
  const signOut = useCallback(() => {
    setToken(null)
    storeToken(null)
    setUser(null)
    setPendingPassword(null)
  }, [])

  // Any request whose token the backend refuses logs the student out
  useEffect(() => {
    setLoginExpiredHandler(signOut)
    return () => setLoginExpiredHandler(null)
  }, [signOut])

  const rememberPassword = useCallback((email: string, password: string) => {
    setPendingPassword({ email, password })
  }, [])

  const value = useMemo(
    () => ({
      user,
      token,
      isRestoring,
      signIn,
      signOut,
      pendingPassword,
      rememberPassword,
    }),
    [
      user,
      token,
      isRestoring,
      signIn,
      signOut,
      pendingPassword,
      rememberPassword,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)

  if (!value) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return value
}
