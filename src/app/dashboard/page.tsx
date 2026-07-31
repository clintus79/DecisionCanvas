import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createProject, createSession } from "./actions";
import { DeleteProjectButton } from "./delete-project-button";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: projects, error: projectsError },
    { data: templates, error: templatesError },
    { data: allSessions, error: sessionsError },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, client_name, title, sessions(id, title, created_at)")
      .order("created_at", { ascending: false }),
    supabase
      .from("sessions")
      .select("id, title")
      .eq("is_template", true)
      .order("title"),
    supabase
      .from("sessions")
      .select("id, title, is_template, projects(client_name, title)")
      .eq("is_template", false)
      .order("created_at", { ascending: false }),
  ]);
  if (projectsError) throw new Error(`dashboard (projects): ${projectsError.message}`);
  // Templates/duplicate-source lists are secondary (they only feed the "New
  // session" dropdown) - degrade to an empty list on a transient failure
  // rather than crashing the whole dashboard over a non-critical query.
  if (templatesError) console.error("dashboard (templates):", templatesError.message);
  if (sessionsError) console.error("dashboard (sessions):", sessionsError.message);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 p-8">
      <header className="flex items-center justify-between border-b border-line pb-3">
        <h1 className="text-base font-semibold tracking-tight text-ink">
          NeuroDesign™ Decision Canvas
        </h1>
        <div className="flex items-center gap-4">
          <Link
            href="/templates"
            className="text-xs text-dupe hover:underline"
          >
            Templates
          </Link>
          <span className="text-xs text-[#6b6a82]">{user.email}</span>
        </div>
      </header>

      <section className="rounded-xl border-[1.5px] border-dashed border-line p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#6b6a82]">
          New project
        </h2>
        <form action={createProject} className="flex flex-wrap gap-2">
          <input
            type="text"
            name="client_name"
            required
            placeholder="Client name"
            className="flex-1 rounded-md border border-line px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ink"
          />
          <input
            type="text"
            name="title"
            required
            placeholder="Project title"
            className="flex-1 rounded-md border border-line px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ink"
          />
          <button
            type="submit"
            className="rounded-md bg-ink px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-white"
          >
            Create
          </button>
        </form>
      </section>

      <section className="flex flex-col gap-4">
        {(projects ?? []).map((project) => (
          <div
            key={project.id}
            className="rounded-xl border-[1.5px] border-ink bg-panel p-5"
          >
            <div className="mb-3 flex items-baseline justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-[#6b6a82]">
                  {project.client_name}
                </p>
                <h2 className="text-sm font-semibold text-ink">
                  {project.title}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={`/projects/${project.id}/setup`}
                  className="text-xs text-dupe hover:underline"
                >
                  Project setup
                </Link>
                <DeleteProjectButton
                  projectId={project.id}
                  projectTitle={project.title}
                />
              </div>
            </div>

            <ul className="mb-3 flex flex-col gap-1">
              {(project.sessions ?? []).map((session) => (
                <li key={session.id}>
                  <Link
                    href={`/sessions/${session.id}`}
                    className="text-sm text-dupe underline-offset-2 hover:underline"
                  >
                    {session.title}
                  </Link>
                </li>
              ))}
              {(project.sessions ?? []).length === 0 ? (
                <li className="text-xs text-[#9694b0]">No sessions yet.</li>
              ) : null}
            </ul>

            <form action={createSession} className="flex flex-wrap gap-2">
              <input type="hidden" name="project_id" value={project.id} />
              <input
                type="text"
                name="title"
                required
                placeholder="New session title"
                className="flex-1 rounded-md border border-line px-2.5 py-1.5 text-xs text-ink outline-none focus:border-ink"
              />
              <select
                name="source_session_id"
                defaultValue=""
                className="rounded-md border border-line px-2 py-1.5 text-xs text-ink outline-none focus:border-ink"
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
                {(allSessions ?? []).length ? (
                  <optgroup label="Duplicate existing session">
                    {(allSessions ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.projects?.client_name
                          ? `${s.projects.client_name} — ${s.title}`
                          : s.title}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
              <button
                type="submit"
                className="rounded-md border-[1.5px] border-dupe px-3 py-1.5 text-xs font-semibold text-dupe hover:bg-dupe-bg"
              >
                New session
              </button>
            </form>
          </div>
        ))}

        {(projects ?? []).length === 0 ? (
          <p className="text-sm text-[#6b6a82]">
            No projects yet — create one above.
          </p>
        ) : null}
      </section>
    </main>
  );
}
