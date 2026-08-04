import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Canvas } from "@/components/canvas/Canvas";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";

type TitleParts = {
  clientName: string | null;
  projectName: string | null;
  title: string;
  pageNumber: string | null;
};

// Computes the same decimal numbering shown in the nav tree (top-level
// "N.0", first-level children "N.1"/"N.2"..., anything deeper appends a new
// segment instead of replacing) by walking up the parent_session_id chain -
// the nav tree computes this client-side from data it already has loaded;
// here we only have this one page, so we re-derive it from the DB.
async function computePageNumber(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pageId: string,
  projectId: string
): Promise<string> {
  const { data: page } = await supabase
    .from("sessions")
    .select("id, parent_session_id")
    .eq("id", pageId)
    .single();
  if (!page) return "";

  if (!page.parent_session_id) {
    const { data: siblings } = await supabase
      .from("sessions")
      .select("id")
      .eq("project_id", projectId)
      .is("parent_session_id", null)
      .is("archived_at", null)
      .eq("is_template", false)
      .order("sort_order", { ascending: true });
    const idx = (siblings ?? []).findIndex((s) => s.id === pageId);
    return `${(idx === -1 ? 0 : idx) + 1}.0`;
  }

  const parentNumber = await computePageNumber(supabase, page.parent_session_id, projectId);
  const { data: siblings } = await supabase
    .from("sessions")
    .select("id")
    .eq("parent_session_id", page.parent_session_id)
    .is("archived_at", null)
    .order("sort_order", { ascending: true });
  const idx = (siblings ?? []).findIndex((s) => s.id === pageId);
  const ordinal = (idx === -1 ? 0 : idx) + 1;
  return parentNumber.endsWith(".0")
    ? `${parentNumber.split(".")[0]}.${ordinal}`
    : `${parentNumber}.${ordinal}`;
}

// Header reads "<Client Name> / <Project name> / <Page No.> <Page title>" —
// client/project name and page number only resolve for pages that belong to
// a project (templates have project_id null and just show their own title
// plain). "Page" is the user-facing name for what's stored as `sessions` in
// the database - not renamed at the schema level, just in routes/UI copy.
async function resolveTitleParts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pageId: string,
  fallbackTitle: string
): Promise<TitleParts> {
  const { data: pageRow } = await supabase
    .from("sessions")
    .select("project_id")
    .eq("id", pageId)
    .maybeSingle();

  if (!pageRow?.project_id) {
    return { clientName: null, projectName: null, title: fallbackTitle, pageNumber: null };
  }

  const [{ data: project }, pageNumber] = await Promise.all([
    supabase
      .from("projects")
      .select("title, clients(name)")
      .eq("id", pageRow.project_id)
      .maybeSingle(),
    computePageNumber(supabase, pageId, pageRow.project_id),
  ]);

  if (!project) {
    return { clientName: null, projectName: null, title: fallbackTitle, pageNumber: null };
  }

  return {
    clientName: project.clients?.name ?? null,
    projectName: project.title,
    title: fallbackTitle,
    pageNumber,
  };
}

function formatTitleParts(parts: TitleParts) {
  if (!parts.clientName) return parts.title;
  const numberedTitle = parts.pageNumber ? `${parts.pageNumber} ${parts.title}` : parts.title;
  const segments = [parts.clientName, parts.projectName, numberedTitle].filter(Boolean);
  return segments.join(" / ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pageId: string }>;
}) {
  const { pageId } = await params;
  const supabase = await createClient();
  const { data: pageRow } = await supabase
    .from("sessions")
    .select("title")
    .eq("id", pageId)
    .maybeSingle();
  if (!pageRow) return {};

  const parts = await resolveTitleParts(supabase, pageId, pageRow.title);
  return { title: formatTitleParts(parts) };
}

export default async function CanvasPage({
  params,
}: {
  params: Promise<{ pageId: string }>;
}) {
  const { pageId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { session, zones, decisions, variations } = await loadCanvasData(supabase, pageId);
  if (!session) notFound();

  const [{ data: profile }, titleParts] = await Promise.all([
    supabase.from("profiles").select("name, email").eq("id", user.id).maybeSingle(),
    resolveTitleParts(supabase, pageId, session.title),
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
