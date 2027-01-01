import { RulesContent } from "@/components/RulesContent";
import { TopBar } from "@/components/TopBar";

export default function RulesPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-2">
        <h1 className="text-3xl font-semibold tracking-tight">Rules</h1>
        <div className="mt-6">
          <RulesContent />
        </div>
      </main>
    </div>
  );
}
