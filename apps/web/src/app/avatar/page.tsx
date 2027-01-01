import { AvatarEditor } from "@/components/AvatarEditor";

export default async function AvatarPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const raw = typeof params.next === "string" ? params.next : "/";
  // Only allow in-app paths (never "//host").
  const nextPath = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
  return <AvatarEditor nextPath={nextPath} />;
}
