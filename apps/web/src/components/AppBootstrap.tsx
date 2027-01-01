"use client";

import { useEffect, type ReactNode } from "react";
import { useGameStore } from "@/lib/store";
import { RulesSheet } from "./RulesSheet";
import { SettingsSheet } from "./SettingsSheet";
import { ErrorToast } from "./ErrorToast";

/** Hydrates local profile/settings on the client and registers the offline service worker. */
export function AppBootstrap({ children }: { children: ReactNode }) {
  const hydrate = useGameStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return (
    <>
      {children}
      <SettingsSheet />
      <RulesSheet />
      <ErrorToast />
    </>
  );
}
