import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ClientGrid, type ClientCardData } from "./client-grid";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: clients, error: clientsError }, { data: projects, error: projectsError }, { data: pages, error: pagesError }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("id, name, logo_url, created_at")
        .eq("owner_id", user.id)
        .is("archived_at", null)
        .order("sort_order", { ascending: true }),
      supabase
        .from("projects")
        .select("id, client_id")
        .eq("owner_id", user.id)
        .is("archived_at", null),
      supabase
        .from("sessions")
        .select("id, project_id")
        .eq("owner_id", user.id)
        .is("archived_at", null)
        .eq("is_template", false),
    ]);
  if (clientsError) throw new Error(`dashboard (clients): ${clientsError.message}`);
  if (projectsError) throw new Error(`dashboard (projects): ${projectsError.message}`);
  if (pagesError) throw new Error(`dashboard (pages): ${pagesError.message}`);

  const projectCountByClient = new Map<string, number>();
  const clientByProject = new Map<string, string>();
  for (const project of projects ?? []) {
    projectCountByClient.set(project.client_id, (projectCountByClient.get(project.client_id) ?? 0) + 1);
    clientByProject.set(project.id, project.client_id);
  }

  const pageCountByClient = new Map<string, number>();
  for (const page of pages ?? []) {
    if (!page.project_id) continue;
    const clientId = clientByProject.get(page.project_id);
    if (!clientId) continue;
    pageCountByClient.set(clientId, (pageCountByClient.get(clientId) ?? 0) + 1);
  }

  const cards: ClientCardData[] = (clients ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    logoUrl: c.logo_url,
    projectCount: projectCountByClient.get(c.id) ?? 0,
    pageCount: pageCountByClient.get(c.id) ?? 0,
    createdAt: c.created_at,
  }));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-ink">Clients</h1>
          <p className="text-xs text-muted-text">
            Open a client to work in a workspace scoped to just them — safe to share your
            screen from there.
          </p>
        </div>
        <Link
          href="/clients/new"
          className="rounded-md border-[1.5px] border-dupe px-3 py-1.5 text-xs font-semibold text-dupe hover:bg-dupe-bg"
        >
          + New client
        </Link>
      </div>

      {cards.length === 0 ? (
        <p className="text-xs text-muted-text">
          No clients yet. Create one to get started.
        </p>
      ) : (
        <ClientGrid clients={cards} />
      )}
    </main>
  );
}
