"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { AniListUser } from "@/lib/auth";

export type SessionStatus = "loading" | "authenticated" | "guest";

interface SessionValue {
  user: AniListUser | null;
  status: SessionStatus;
}

const SessionContext = createContext<SessionValue>({ user: null, status: "loading" });

const LOGGED_IN_COOKIE = "anilist_logged_in";
const SESSION_CACHE_KEY = "session:user";
const SESSION_CACHE_TTL_MS = 10 * 60 * 1000;

function hasAuthHintCookie(): boolean {
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${LOGGED_IN_COOKIE}=1`);
}

function readCachedUser(): AniListUser | null {
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: AniListUser; at?: number };
    if (!parsed?.user || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > SESSION_CACHE_TTL_MS) {
      sessionStorage.removeItem(SESSION_CACHE_KEY);
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

function writeCachedUser(user: AniListUser | null) {
  try {
    if (user) {
      sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ user, at: Date.now() }));
    } else {
      sessionStorage.removeItem(SESSION_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing, quota)
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<SessionValue>({ user: null, status: "loading" });

  useEffect(() => {
    // Skip the /api/auth/me serverless invocation for anonymous guests
    if (!hasAuthHintCookie()) {
      writeCachedUser(null);
      const id = setTimeout(() => setValue({ user: null, status: "guest" }), 0);
      return () => clearTimeout(id);
    }

    const cached = readCachedUser();
    if (cached) {
      const id = setTimeout(() => setValue({ user: cached, status: "authenticated" }), 0);
      return () => clearTimeout(id);
    }

    let cancelled = false;

    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { user: null }))
      .catch(() => ({ user: null }))
      .then((data: { user: AniListUser | null }) => {
        if (cancelled) return;
        writeCachedUser(data.user);
        setValue({
          user: data.user,
          status: data.user ? "authenticated" : "guest",
        });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  return useContext(SessionContext);
}

export function loginHref(returnTo: string): string {
  return `/api/auth/login?returnTo=${encodeURIComponent(returnTo || "/")}`;
}
