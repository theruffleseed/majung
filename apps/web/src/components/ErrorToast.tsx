"use client";

import { useEffect } from "react";
import { useGameStore } from "@/lib/store";

/** One short-lived toast for the most recent server error. */
export function ErrorToast() {
  const error = useGameStore((state) => state.lastError);
  const clearError = useGameStore((state) => state.clearError);

  useEffect(() => {
    if (!error) return;
    const remaining = Math.max(600, 3600 - (Date.now() - error.at));
    const handle = window.setTimeout(clearError, remaining);
    return () => window.clearTimeout(handle);
  }, [error, clearError]);

  if (!error) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4"
      style={{ bottom: "calc(1.25rem + var(--safe-bottom))" }}
    >
      <div className="bubble-pop max-w-sm rounded-lg bg-ink px-4 py-2 text-center text-sm font-medium text-paper shadow-lg">
        {error.message}
      </div>
    </div>
  );
}
