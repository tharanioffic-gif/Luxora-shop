import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, clearTokens, getRefreshToken, saveTokens } from "../lib/api";
import type { UserSummary } from "../types";

interface Session {
  access_token: string;
  refresh_token: string;
  user: UserSummary;
  dev_verification_token?: string | null;
}

export interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  referral_code?: string;
}

interface AuthContextValue {
  user: UserSummary | null;
  loading: boolean;
  isAdmin: boolean;
  login: (email: string, password: string, admin?: boolean) => Promise<UserSummary>;
  register: (payload: RegisterInput) => Promise<Session>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const STAFF_ROLES = ["admin", "superadmin", "moderator"];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      setUser(getRefreshToken() ? await api.get<UserSummary>("/auth/me") : null);
    } catch (err) {
      // A dropped connection is not a sign-out: keep the tokens so the next load can pick the session up again.
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    const signedOut = () => setUser(null);
    const otherTab = (e: StorageEvent) => {
      if (e.key === "luxora_refresh_token" && !e.newValue) setUser(null);
    };
    window.addEventListener("luxora:signed-out", signedOut);
    window.addEventListener("storage", otherTab);
    return () => {
      window.removeEventListener("luxora:signed-out", signedOut);
      window.removeEventListener("storage", otherTab);
    };
  }, [refreshUser]);

  const start = useCallback((session: Session) => {
    saveTokens(session.access_token, session.refresh_token);
    setUser(session.user);
    return session;
  }, []);

  const login = useCallback(
    async (email: string, password: string, admin = false) =>
      start(await api.post<Session>(admin ? "/auth/admin/login" : "/auth/login", { email, password })).user,
    [start],
  );

  const register = useCallback(async (payload: RegisterInput) => start(await api.post<Session>("/auth/register", payload)), [start]);

  const logout = useCallback(async () => {
    const refresh_token = getRefreshToken();
    if (refresh_token) await api.post("/auth/logout", { refresh_token }).catch(() => undefined);
    clearTokens();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, isAdmin: !!user && STAFF_ROLES.includes(user.role), login, register, logout, refreshUser }),
    [user, loading, login, register, logout, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
};
