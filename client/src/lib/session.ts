import { useSyncExternalStore } from "react";

export interface User {
  id: number;
  username: string;
  email: string;
}

export interface Session {
  user: User;
  accessToken: string;
}

const KEY = "vimet.session";

function read(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

let current = read();
const listeners = new Set<() => void>();

function publish(next: Session | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

// Keeps other open tabs in step when the person logs in or out in one of them.
window.addEventListener("storage", (event) => {
  if (event.key === KEY) publish(read());
});

export const getSession = () => current;

export function setSession(session: Session | null) {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
  publish(session);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSession = () => useSyncExternalStore(subscribe, getSession);
