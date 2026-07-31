import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Canvas } from "@/components/canvas/Canvas";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { session, zones, decisions, variations } = await loadCanvasData(supabase, sessionId);
  if (!session) notFound();

  const { data: profile } = await supabase
    .from("profiles")
    .select("name, email")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <Canvas
      session={session}
      initialZones={zones}
      initialDecisions={decisions}
      variations={variations}
      currentUserId={user.id}
      presenterName={profile?.name ?? profile?.email ?? "Presenter"}
    />
  );
}
