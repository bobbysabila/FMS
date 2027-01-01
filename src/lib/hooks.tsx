"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

const ClockContext = createContext<number | null>(null);

/** One shared interval; only clock displays subscribe to its one-second updates. */
export function ClockProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <ClockContext.Provider value={now}>{children}</ClockContext.Provider>;
}

export function useClock(): string {
  const now = useContext(ClockContext);
  if (now === null) throw new Error("useClock must be used inside ClockProvider");
  return new Date(now).toLocaleTimeString("en-US", { hour12: false });
}

function subscribeFinePointer(callback: () => void) {
  const query = window.matchMedia("(pointer: fine)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getFinePointer() {
  return window.matchMedia("(pointer: fine)").matches;
}

/** True only on devices with a fine pointer (mouse / trackpad). */
export function useFinePointer(): boolean {
  return useSyncExternalStore(subscribeFinePointer, getFinePointer, () => false);
}
