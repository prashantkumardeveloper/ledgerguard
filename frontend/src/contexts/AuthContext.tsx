"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { API_BASE_URL, api } from "@/lib/api";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role_name: "Admin" | "Supervisor" | "Analyst";
  department: string;
  is_active: boolean;
  permissions: Record<string, boolean>;
  last_login_at?: string | null;
  created_at: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  sseConnected: boolean;
  lastEventTick: number;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { email: string; full_name: string; password: string; department: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [lastEventTick, setLastEventTick] = useState(0);

  const refreshUser = useCallback(async () => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("lg_access_token") : null;
    if (!stored) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return;
    }
    setToken(stored);
    try {
      const me = await api.get<AuthUser>("/auth/me");
      setUser(me);
    } catch {
      localStorage.removeItem("lg_access_token");
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Real-time SSE listener for live alert/case/simulator updates
  useEffect(() => {
    if (!token || !user) {
      setSseConnected(false);
      return;
    }
    const source = new EventSource(`${API_BASE_URL}/events/stream?token=${encodeURIComponent(token)}`);
    source.onopen = () => setSseConnected(true);
    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        if (parsed.type === "connected") {
          setSseConnected(true);
        } else if (parsed.type && parsed.type !== "heartbeat") {
          setLastEventTick((t) => t + 1);
          if (parsed.type === "transaction_processed" && parsed.payload?.alert_ref) {
            toast.info(`New Alert ${parsed.payload.alert_ref}`, {
              description: `Risk ${parsed.payload.risk_score}/100 (${parsed.payload.risk_category})`,
            });
          }
        }
      } catch {
        // ignore malformed frame
      }
    };
    source.onerror = () => setSseConnected(false);
    return () => {
      source.close();
      setSseConnected(false);
    };
  }, [token, user]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ access_token: string; user: AuthUser }>("/auth/login", {
      email,
      password,
    });
    localStorage.setItem("lg_access_token", res.access_token);
    setToken(res.access_token);
    setUser(res.user);
  };

  const register = async (payload: {
    email: string;
    full_name: string;
    password: string;
    department: string;
  }) => {
    const res = await api.post<{ access_token: string; user: AuthUser }>("/auth/register", payload);
    localStorage.setItem("lg_access_token", res.access_token);
    setToken(res.access_token);
    setUser(res.user);
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // ignore if token expired
    }
    localStorage.removeItem("lg_access_token");
    setUser(null);
    setToken(null);
    router.push("/login");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        sseConnected,
        lastEventTick,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
