import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

export type NavPage = {
  id: string;
  title: string;
  version: string;
  sortOrder: number;
  subPages: NavPage[];
};
export type NavProject = {
  id: string;
  title: string;
  sortOrder: number;
  pages: NavPage[];
};
export type NavClient = {
  id: string;
  name: string;
  logoUrl: string | null;
  sortOrder: number;
  projects: NavProject[];
};

function buildPageTree(
  rows: { id: string; title: string; version: string; sort_order: number; parent_session_id: string | null }[]
): NavPage[] {
  const byParent = new Map<string | null, typeof rows>();
  for (const row of rows) {
    const list = byParent.get(row.parent_session_id) ?? [];
    list.push(row);
    byParent.set(row.parent_session_id, list);
  }

  function build(parentId: string | null): NavPage[] {
    return (byParent.get(parentId) ?? [])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((row) => ({
        id: row.id,
        title: row.title,
        version: row.version,
        sortOrder: row.sort_order,
        subPages: build(row.id),
      }));
  }

  return build(null);
}

export async function loadNavTree(
  supabase: SupabaseClient<Database>
): Promise<NavClient[]> {
  const [{ data: clients, error: clientsError }, { data: projects, error: projectsError }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("id, name, logo_url, sort_order")
        .is("archived_at", null)
        .order("sort_order", { ascending: true }),
      supabase
        .from("projects")
        .select(
          "id, client_id, title, sort_order, sessions(id, title, version, sort_order, parent_session_id, archived_at, is_template)"
        )
        .is("archived_at", null)
        .order("sort_order", { ascending: true }),
    ]);
  if (clientsError) throw new Error(`nav tree (clients): ${clientsError.message}`);
  if (projectsError) throw new Error(`nav tree (projects): ${projectsError.message}`);

  const projectsByClient = new Map<string, NavProject[]>();
  for (const project of projects ?? []) {
    const pageRows = (project.sessions ?? []).filter(
      (s) => !s.archived_at && !s.is_template
    );
    const list = projectsByClient.get(project.client_id) ?? [];
    list.push({
      id: project.id,
      title: project.title,
      sortOrder: project.sort_order,
      pages: buildPageTree(pageRows),
    });
    projectsByClient.set(project.client_id, list);
  }

  return (clients ?? []).map((client) => ({
    id: client.id,
    name: client.name,
    logoUrl: client.logo_url,
    sortOrder: client.sort_order,
    projects: (projectsByClient.get(client.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder),
  }));
}
