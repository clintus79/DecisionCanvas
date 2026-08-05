import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VariationsEditor } from "../variations-editor";
import { createSession } from "@/app/(workspace)/dashboard/actions";
import { CloseButton } from "./close-button";

export default async function ProjectSetupPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: project, error: projectError },
    { data: templates, error: templatesError },
    { data: allPages, error: allPagesError },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, title, default_variation_names, clients(name)")
      .eq("id", projectId)
      .maybeSingle(),
    supabase.from("sessions").select("id, title").eq("is_template", true).order("title"),
    supabase
      .from("sessions")
      .select("id, title, projects(title, clients(name))")
      .eq("is_template", false)
      .order("created_at", { ascending: false }),
  ]);
  if (projectError) throw new Error(`project setup: ${projectError.message}`);
  if (templatesError) console.error("project setup (templates):", templatesError.message);
  if (allPagesError) console.error("project setup (all pages):", allPagesError.message);

  if (!project) notFound();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <p className="text-xs text-muted-text">
          {project.clients?.name} — {project.title}
        </p>
        <CloseButton />
      </div>

      <div>
        <h1 className="mb-4 text-2xl font-bold text-ink">Add a new page</h1>
        <form action={createSession} className="flex flex-wrap gap-2">
          <input type="hidden" name="project_id" value={project.id} />
          <input
            type="text"
            name="title"
            required
            placeholder="New page title"
            className="min-w-[180px] flex-1 rounded-md border border-line px-3 py-2 text-sm text-ink outline-none focus:border-ink"
          />
          <select
            name="source_session_id"
            defaultValue=""
            className="rounded-md border border-line px-2.5 py-2 text-sm text-ink outline-none focus:border-ink"
          >
            <option value="">Blank</option>
            {(templates ?? []).length ? (
              <optgroup label="From template">
                {(templates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {(allPages ?? []).length ? (
              <optgroup label="Duplicate existing page">
                {(allPages ?? []).map((p) => {
                  const clientName = p.projects?.clients?.name;
                  const projectTitle = p.projects?.title;
                  const label =
                    clientName && projectTitle
                      ? `${clientName} — ${projectTitle} — ${p.title}`
                      : p.title;
                  return (
                    <option key={p.id} value={p.id}>
                      {label}
                    </option>
                  );
                })}
              </optgroup>
            ) : null}
          </select>
          <button
            type="submit"
            className="rounded-md border-[1.5px] border-dupe px-4 py-2 text-sm font-semibold text-dupe hover:bg-dupe-bg"
          >
            New page
          </button>
        </form>
      </div>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-text">
          Named variations
        </h2>
        <p className="mb-3 text-xs text-muted-text">
          Used for new blank pages only — a page created from a template or duplicated from
          another page uses that source&apos;s own variations instead.
        </p>
        <VariationsEditor
          projectId={project.id}
          initialNames={project.default_variation_names ?? []}
        />
      </section>
    </main>
  );
}
