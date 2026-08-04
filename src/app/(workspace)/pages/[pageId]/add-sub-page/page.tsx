import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CloseButton } from "@/app/(workspace)/projects/[projectId]/setup/close-button";
import { VariationsEditor } from "@/app/(workspace)/projects/[projectId]/variations-editor";
import { createSubPage } from "@/app/(workspace)/dashboard/actions";

export default async function AddSubPagePage({
  params,
  searchParams,
}: {
  params: Promise<{ pageId: string }>;
  searchParams: Promise<{ number?: string; title?: string }>;
}) {
  const { pageId } = await params;
  const { number, title: parentTitleParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: parent, error: parentError } = await supabase
    .from("sessions")
    .select("id, title, project_id")
    .eq("id", pageId)
    .maybeSingle();
  if (parentError) throw new Error(`add sub-page: ${parentError.message}`);
  if (!parent) notFound();

  const [
    { data: templates, error: templatesError },
    { data: allPages, error: allPagesError },
    { data: project, error: projectError },
  ] = await Promise.all([
    supabase.from("sessions").select("id, title").eq("is_template", true).order("title"),
    supabase
      .from("sessions")
      .select("id, title, projects(title, clients(name))")
      .eq("is_template", false)
      .order("created_at", { ascending: false }),
    parent.project_id
      ? supabase
          .from("projects")
          .select("id, default_variation_names")
          .eq("id", parent.project_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (templatesError) console.error("add sub-page (templates):", templatesError.message);
  if (allPagesError) console.error("add sub-page (all pages):", allPagesError.message);
  if (projectError) throw new Error(`add sub-page (project): ${projectError.message}`);

  const parentTitle = parentTitleParam ?? parent.title;
  const underLabel = number ? `${number} ${parentTitle}` : parentTitle;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <p className="text-xs text-muted-text">Under: {underLabel}</p>
        <CloseButton />
      </div>

      <div>
        <h1 className="mb-4 text-2xl font-bold text-ink">Add a new sub-page</h1>
        <form action={createSubPage} className="flex flex-wrap gap-2">
          <input type="hidden" name="parent_page_id" value={parent.id} />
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
            New sub-page
          </button>
        </form>
      </div>

      {project ? (
        <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-text">
            Named variations
          </h2>
          <p className="mb-3 text-xs text-muted-text">
            Used for a blank sub-page only — a sub-page created from a template or duplicated
            from another page uses that source&apos;s own variations instead.
          </p>
          <VariationsEditor
            projectId={project.id}
            initialNames={project.default_variation_names ?? []}
          />
        </section>
      ) : null}
    </main>
  );
}
