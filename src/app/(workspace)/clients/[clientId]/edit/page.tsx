import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CloseButton } from "@/app/(workspace)/projects/[projectId]/setup/close-button";
import { renameClient } from "@/app/(workspace)/tree-actions";
import { LogoUploader } from "./logo-uploader";
import { ProjectsEditor } from "./projects-editor";

export default async function ClientEditPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: client, error: clientError }, { data: projects, error: projectsError }] =
    await Promise.all([
      supabase.from("clients").select("id, name, logo_url").eq("id", clientId).maybeSingle(),
      supabase
        .from("projects")
        .select("id, title")
        .eq("client_id", clientId)
        .is("archived_at", null)
        .order("sort_order", { ascending: true }),
    ]);
  if (clientError) throw new Error(`client edit: ${clientError.message}`);
  if (projectsError) throw new Error(`client edit (projects): ${projectsError.message}`);
  if (!client) notFound();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <p className="text-xs text-muted-text">Edit client</p>
        <CloseButton />
      </div>

      <div>
        <h1 className="mb-4 text-2xl font-bold text-ink">{client.name}</h1>
        <LogoUploader
          clientId={client.id}
          ownerId={user.id}
          clientName={client.name}
          initialLogoUrl={client.logo_url}
        />
      </div>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Client name
        </h2>
        <form
          action={async (formData: FormData) => {
            "use server";
            await renameClient(clientId, String(formData.get("name") ?? ""));
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            name="name"
            required
            defaultValue={client.name}
            className="flex-1 rounded-md border border-line px-3 py-2 text-sm text-ink outline-none focus:border-ink"
          />
          <button
            type="submit"
            className="rounded-md border-[1.5px] border-dupe px-4 py-2 text-sm font-semibold text-dupe hover:bg-dupe-bg"
          >
            Save name
          </button>
        </form>
      </section>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Projects
        </h2>
        <ProjectsEditor initialProjects={projects ?? []} />
      </section>
    </main>
  );
}
