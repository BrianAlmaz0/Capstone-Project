import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, getMe, type PublicUser } from '../api/auth'

const TOKEN_KEY = 'auth_token'

type AuthContextValue = {
  token: string | null
  user: PublicUser | null
  // True while a saved token is being checked with the backend after a page load
  isRestoring: boolean
  signIn: (user: PublicUser, token: string) => void
  signOut: () => void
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
  }, [])

  // Tokens aren't tracked by the server, so logging out just forgets the token
  const signOut = useCallback(() => {
    setToken(null)
    storeToken(null)
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, token, isRestoring, signIn, signOut }),
    [user, token, isRestoring, signIn, signOut],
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
