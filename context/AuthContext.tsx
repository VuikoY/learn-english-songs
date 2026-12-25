"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { migrateGuestData } from "@/lib/storage/migrateGuestData";

type UserRole = "user" | "admin";
type AuthState = { userId: string | null; role: UserRole; loading: boolean };
const AuthContext = createContext<AuthState>({ userId: null, role: "user", loading: true });

export function isAdmin(user: { role?: string | null } | null | undefined): boolean {
  return user?.role === "admin";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ userId: null, role: "user", loading: true });
  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      queueMicrotask(() => setState({ userId: null, role: "user", loading: false }));
      return;
    }
    const supabase = client;
    let active = true;
    let authEventReceived = false;
    async function setSession(session: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"]) {
      const userId = session?.user.is_anonymous ? null : session?.user.id ?? null;
      const role: UserRole = session?.user.app_metadata?.role === "admin" ? "admin" : "user";
      if (userId) {
        setState((previous) => ({ ...previous, loading: true }));
        await migrateGuestData(userId, supabase);
      }
      if (active) setState({ userId, role: userId ? role : "user", loading: false });
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      authEventReceived = true;
      if (!active) return;
      if (session?.user && !session.user.is_anonymous && (event === "INITIAL_SESSION" || event === "SIGNED_IN")) {
        // Run storage and database work after the auth callback has returned.
        queueMicrotask(() => { void setSession(session); });
      } else {
        void setSession(session);
      }
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active && !authEventReceived) void setSession(data.session);
    }).catch(() => { if (active) setState({ userId: null, role: "user", loading: false }); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuthState() { return useContext(AuthContext); }
