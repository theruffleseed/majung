"use client";

import { useEffect, type ReactNode } from "react";

export interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** "right" slides in from the side; "page" fills the screen for long content. */
  variant?: "right" | "page";
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M5 5 L15 15 M15 5 L5 15" />
    </svg>
  );
}

export function Sheet({ open, title, onClose, children, variant = "right" }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/40"
      style={{ justifyContent: variant === "right" ? "flex-end" : "center", alignItems: variant === "page" ? "flex-start" : "stretch" }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={
          variant === "right"
            ? "sheet-in flex h-full w-full max-w-sm flex-col bg-surface text-ink shadow-xl"
            : "sheet-in flex max-h-full w-full max-w-2xl flex-col overflow-hidden bg-surface text-ink shadow-xl sm:my-6 sm:rounded-2xl"
        }
      >
        <header className="flex items-center justify-between gap-4 px-5 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm -mr-2 h-9 w-9 px-0" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5 pb-8">{children}</div>
      </section>
    </div>
  );
}
