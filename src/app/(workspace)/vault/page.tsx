import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  restoreClient,
  deleteClientPermanently,
  restoreProject,
  deleteProjectPermanently,
  restorePage,
  deletePagePermanently,
} from "@/app/(workspace)/tree-actions";
import { VaultRow } from "./vault-row";

function formatTimestamp(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function VaultPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: clients, error: clientsError }, { data: projects, error: projectsError }, { data: pages, error: pagesError }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("id, name, archived_at")
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false }),
      supabase
        .from("projects")
        .select("id, title, archived_at, clients(name)")
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false }),
      supabase
        .from("sessions")
        .select("id, title, version, archived_at, projects(title, clients(name))")
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false }),
    ]);
  if (clientsError) throw new Error(`vault (clients): ${clientsError.message}`);
  if (projectsError) throw new Error(`vault (projects): ${projectsError.message}`);
  if (pagesError) throw new Error(`vault (pages): ${pagesError.message}`);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-8">
      <div>
        <Link href="/dashboard" className="text-xs text-dupe hover:underline">
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-base font-semibold text-ink">Archive / Vault</h1>
        <p className="text-xs text-muted-text">
          Archived clients, projects, and pages. Restore brings an item back to the nav tree; delete is
          permanent.
        </p>
      </div>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Clients
        </h2>
        <ul className="flex flex-col gap-2">
          {(clients ?? []).map((c) => (
            <VaultRow
              key={c.id}
              title={c.name}
              meta={`Archived ${formatTimestamp(c.archived_at)}`}
              onRestore={async () => {
                "use server";
                await restoreClient(c.id);
              }}
              onDelete={async () => {
                "use server";
                await deleteClientPermanently(c.id);
              }}
            />
          ))}
          {(clients ?? []).length === 0 ? (
            <li className="text-xs text-muted-text">No archived clients.</li>
          ) : null}
        </ul>
      </section>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Projects
        </h2>
        <ul className="flex flex-col gap-2">
          {(projects ?? []).map((p) => (
            <VaultRow
              key={p.id}
              title={p.title}
              meta={`${p.clients?.name ?? "Unknown client"} · Archived ${formatTimestamp(p.archived_at)}`}
              onRestore={async () => {
                "use server";
                await restoreProject(p.id);
              }}
              onDelete={async () => {
                "use server";
                await deleteProjectPermanently(p.id);
              }}
            />
          ))}
          {(projects ?? []).length === 0 ? (
            <li className="text-xs text-muted-text">No archived projects.</li>
          ) : null}
        </ul>
      </section>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Pages
        </h2>
        <ul className="flex flex-col gap-2">
          {(pages ?? []).map((p) => (
            <VaultRow
              key={p.id}
              title={p.title}
              meta={`${p.projects?.clients?.name ?? "Unknown client"} · ${p.projects?.title ?? "Unknown project"} · ${p.version} · Archived ${formatTimestamp(p.archived_at)}`}
              onRestore={async () => {
                "use server";
                await restorePage(p.id);
              }}
              onDelete={async () => {
                "use server";
                await deletePagePermanently(p.id);
              }}
            />
          ))}
          {(pages ?? []).length === 0 ? (
            <li className="text-xs text-muted-text">No archived pages.</li>
          ) : null}
        </ul>
      </section>
    </main>
  );
}
