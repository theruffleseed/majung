"use client";

import { sheetOpen, useUiStore } from "@/lib/uiStore";
import { RulesContent } from "./RulesContent";
import { Sheet } from "./Sheet";

export function RulesSheet() {
  const open = useUiStore((state) => sheetOpen(state.sheet, "rules"));
  const closeSheet = useUiStore((state) => state.closeSheet);
  return (
    <Sheet open={open} title="Rules" onClose={closeSheet} variant="page">
      <RulesContent />
    </Sheet>
  );
}
