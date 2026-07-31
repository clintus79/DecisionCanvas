import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VariationsEditor } from "../variations-editor";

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

  const { data: project, error } = await supabase
    .from("projects")
    .select("id, client_name, title, default_variation_names")
    .eq("id", projectId)
    .maybeSingle();
  if (error) throw new Error(`project setup: ${error.message}`);

  if (!project) notFound();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div>
        <Link href="/dashboard" className="text-xs text-dupe hover:underline">
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-base font-semibold text-ink">
          {project.client_name} — {project.title}
        </h1>
        <p className="text-xs text-[#6b6a82]">Project setup</p>
      </div>

      <section className="rounded-xl border-[1.5px] border-ink bg-panel p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#6b6a82]">
          Named variations
        </h2>
        <VariationsEditor
          projectId={project.id}
          initialNames={project.default_variation_names ?? []}
        />
      </section>
    </main>
  );
}
