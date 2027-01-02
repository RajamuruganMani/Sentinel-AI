"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";
import { dataApi } from "./data";
import { isDemoMode } from "./mode";
import { resetDemoState, setDemoRole, type DemoRole } from "./demo";
import type { UserProfile } from "./types";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  setDemoRole: (role: DemoRole) => Promise<void>;
  resetDemo: () => Promise<void>;
  demoResetVersion: number;
  demoResetMessage: string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [demoResetVersion, setDemoResetVersion] = useState(0);
  const [demoResetMessage, setDemoResetMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setUser(await dataApi.me());
      setSessionExpired(false);
    } catch (caught) {
      setUser(null);
      if (caught instanceof ApiError && caught.status === 401) {
        setSessionExpired(true);
        queryClient.clear();
      }
    } finally {
      setLoading(false);
    }
  }, [queryClient]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const response = await dataApi.login(email, password);
    setUser(response.user);
    setSessionExpired(false);
    queryClient.clear();
    return response.user;
  };

  const logout = async () => {
    try {
      await dataApi.logout();
    } finally {
      setUser(null);
      setSessionExpired(false);
      queryClient.clear();
    }
  };
  const switchDemoRole = async (role: DemoRole) => {
    if (!isDemoMode) return;
    setDemoRole(role);
    setUser(await dataApi.me());
  };
  const resetDemo = async () => {
    if (!isDemoMode) return;
    await queryClient.cancelQueries();
    resetDemoState();
    setUser(await dataApi.me());
    setDemoResetVersion((version) => version + 1);
    await queryClient.invalidateQueries({ refetchType: "active" });
    setDemoResetMessage("Demo reset. Seed data and Admin role restored.");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        refresh,
        sessionExpired,
        clearSessionExpired: () => setSessionExpired(false),
        setDemoRole: switchDemoRole,
        resetDemo,
        demoResetVersion,
        demoResetMessage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
