import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Canvas } from "@/components/canvas/Canvas";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";

type TitleParts = { clientName: string | null; title: string; sessionNumber: number | null };

// Header reads "<Client Name> | <Session title> (Session <N>)" — client name
// and session number only resolve for sessions that belong to a project
// (templates have project_id null and just show their own title plain).
async function resolveTitleParts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sessionId: string,
  fallbackTitle: string
): Promise<TitleParts> {
  const { data: sessionRow } = await supabase
    .from("sessions")
    .select("project_id")
    .eq("id", sessionId)
    .maybeSingle();

  if (!sessionRow?.project_id) {
    return { clientName: null, title: fallbackTitle, sessionNumber: null };
  }

  const [{ data: project }, { data: siblings }] = await Promise.all([
    supabase
      .from("projects")
      .select("client_name")
      .eq("id", sessionRow.project_id)
      .maybeSingle(),
    supabase
      .from("sessions")
      .select("id, created_at")
      .eq("project_id", sessionRow.project_id)
      .order("created_at", { ascending: true }),
  ]);

  if (!project) return { clientName: null, title: fallbackTitle, sessionNumber: null };

  const ordinal = (siblings ?? []).findIndex((s) => s.id === sessionId) + 1;
  return {
    clientName: project.client_name,
    title: fallbackTitle,
    sessionNumber: ordinal || 1,
  };
}

function formatTitleParts(parts: TitleParts) {
  if (!parts.clientName) return parts.title;
  return `${parts.clientName} | ${parts.title}${parts.sessionNumber ? ` (Session ${parts.sessionNumber})` : ""}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const supabase = await createClient();
  const { data: sessionRow } = await supabase
    .from("sessions")
    .select("title")
    .eq("id", sessionId)
    .maybeSingle();
  if (!sessionRow) return {};

  const parts = await resolveTitleParts(supabase, sessionId, sessionRow.title);
  return { title: formatTitleParts(parts) };
}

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

  const [{ data: profile }, titleParts] = await Promise.all([
    supabase.from("profiles").select("name, email").eq("id", user.id).maybeSingle(),
    resolveTitleParts(supabase, sessionId, session.title),
  ]);

  return (
    <Canvas
      session={session}
      titleParts={titleParts}
      initialZones={zones}
      initialDecisions={decisions}
      variations={variations}
      currentUserId={user.id}
      presenterName={profile?.name ?? profile?.email ?? "Presenter"}
    />
  );
}
