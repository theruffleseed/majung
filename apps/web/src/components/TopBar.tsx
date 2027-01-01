"use client";

import Link from "next/link";
import { useUiStore } from "@/lib/uiStore";

function BrandMark() {
  return (
    <svg width="26" height="32" viewBox="0 0 26 32" aria-hidden="true">
      <rect x="1" y="1" width="24" height="30" rx="4" fill="#1f5a52" />
      <circle cx="8" cy="9" r="2.4" fill="#f4efe4" />
      <circle cx="18" cy="9" r="2.4" fill="#f4efe4" />
      <circle cx="13" cy="16" r="2.4" fill="#f4efe4" />
      <circle cx="8" cy="23" r="2.4" fill="#f4efe4" />
      <circle cx="18" cy="23" r="2.4" fill="#f4efe4" />
    </svg>
  );
}

export function TopBar() {
  const openSheet = useUiStore((state) => state.openSheet);
  return (
    <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-5 py-4">
      <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink no-underline">
        <BrandMark />
        Maju-ng
      </Link>
      <nav className="flex items-center gap-1">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openSheet("rules")}>
          Rules
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openSheet("settings")}>
          Settings
        </button>
      </nav>
    </header>
  );
}
