"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type {
  TokenResponse,
  UserProfile,
  UserRole,
} from "@/components/auth/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8010";
const TOKEN_STORAGE_KEY = "agripulse_token";

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<void>;
  switchDemoRole: (role: UserRole) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const applySession = useCallback((nextToken: string, nextUser: UserProfile) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setAuthError(null);
  }, []);

  const switchDemoRole = useCallback(
    async (role: UserRole) => {
      setAuthError(null);
      const res = await fetch(`${API_URL}/api/v1/auth/demo-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const msg = `Demo login failed (HTTP ${res.status})`;
        setAuthError(msg);
        throw new Error(msg);
      }
      const data = (await res.json()) as TokenResponse;
      applySession(data.access_token, data.user);
    },
    [applySession],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      const res = await fetch(`${API_URL}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const msg =
          res.status === 401
            ? "Invalid email or password"
            : `Login failed (HTTP ${res.status})`;
        setAuthError(msg);
        throw new Error(msg);
      }
      const data = (await res.json()) as TokenResponse;
      applySession(data.access_token, data.user);
    },
    [applySession],
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setAuthError(null);
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (stored) {
          const meRes = await fetch(`${API_URL}/api/v1/auth/me`, {
            headers: { Authorization: `Bearer ${stored}` },
          });
          if (meRes.ok && active) {
            const profile = (await meRes.json()) as UserProfile;
            setToken(stored);
            setUser(profile);
            return;
          }
          localStorage.removeItem(TOKEN_STORAGE_KEY);
        }

        // Seamless first-load demo experience for portfolio reviewers
        if (active) {
          await switchDemoRole("admin");
        }
      } catch (err) {
        if (active) {
          setAuthError(
            err instanceof Error ? err.message : "Authentication service unavailable",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, [switchDemoRole]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        authError,
        login,
        switchDemoRole,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
