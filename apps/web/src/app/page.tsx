import { HomeClient } from "@/components/HomeClient";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  const code = typeof params.code === "string" ? params.code : "";
  return <HomeClient initialCode={code} joinFirst={Boolean(code)} />;
}
