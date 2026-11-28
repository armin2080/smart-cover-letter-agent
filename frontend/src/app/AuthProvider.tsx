import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { tokenStore } from "../lib/storage"
import { api, isMockMode } from "../services/api"
import type {
  AccountUpdate,
  LoginPayload,
  PasswordChangePayload,
  RegisterPayload,
  User,
} from "../types/api"

export type AuthStatus = "loading" | "authenticated" | "anonymous"

interface AuthContextValue {
  user: User | null
  status: AuthStatus
  /** True when the app runs against the mock transport. */
  isMock: boolean
  login(payload: LoginPayload): Promise<void>
  register(payload: RegisterPayload): Promise<void>
  logout(): Promise<void>
  updateAccount(payload: AccountUpdate): Promise<void>
  /** Change the password and swap in the replacement session tokens. */
  changePassword(payload: PasswordChangePayload): Promise<{ otherSessionsSignedOut: number }>
  /** Record that the guided tour was finished or skipped. */
  markTourCompleted(): Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthStatus>(() =>
    tokenStore.get() ? "loading" : "anonymous",
  )

  // Restore an existing session on first paint.
  useEffect(() => {
    if (!tokenStore.get()) {
      setStatus("anonymous")
      return
    }

    let cancelled = false
    ;(async () => {
      try {
        const current = await api.auth.me()
        if (cancelled) return
        setUser(current)
        setStatus("authenticated")
      } catch {
        if (cancelled) return
        tokenStore.clear()
        setUser(null)
        setStatus("anonymous")
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  // A cleared token store (for example after a failed refresh) ends the session.
  useEffect(
    () =>
      tokenStore.subscribe((tokens) => {
        if (!tokens) {
          setUser(null)
          setStatus("anonymous")
        }
      }),
    [],
  )

  const login = useCallback(async (payload: LoginPayload) => {
    const response = await api.auth.login(payload)
    tokenStore.set(response.tokens)
    setUser(response.user)
    setStatus("authenticated")
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    const response = await api.auth.register(payload)
    tokenStore.set(response.tokens)
    setUser(response.user)
    setStatus("authenticated")
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.auth.logout()
    } finally {
      tokenStore.clear()
      setUser(null)
      setStatus("anonymous")
    }
  }, [])

  const updateAccount = useCallback(async (payload: AccountUpdate) => {
    const updated = await api.auth.updateAccount(payload)
    setUser(updated)
  }, [])

  /**
   * Change the password.
   *
   * The backend signs every other session out and returns a fresh token pair
   * for this one. Storing those tokens is what keeps the person who just
   * changed their password from being thrown out of the app by their own
   * security action.
   */
  const changePassword = useCallback(async (payload: PasswordChangePayload) => {
    const result = await api.auth.changePassword(payload)
    tokenStore.set(result.tokens)
    return { otherSessionsSignedOut: result.otherSessionsSignedOut }
  }, [])

  /**
   * Mark the guided tour as seen (finished or skipped).
   *
   * Updates the cached user so the tour does not reappear on the next
   * navigation. A failure is deliberately not surfaced: the tour has already
   * been dismissed on screen, and the only cost of a failed call is seeing it
   * once more next session.
   */
  const markTourCompleted = useCallback(async () => {
    try {
      setUser(await api.profile.markTourCompleted())
    } catch {
      /* leave the local state alone; the tour stays dismissed for this session */
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isMock: isMockMode,
      login,
      register,
      logout,
      updateAccount,
      changePassword,
      markTourCompleted,
    }),
    [user, status, login, register, logout, updateAccount, changePassword, markTourCompleted],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth must be used inside an <AuthProvider>.")
  return context
}
