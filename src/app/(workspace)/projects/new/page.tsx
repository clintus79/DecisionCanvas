import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CloseButton } from "@/app/(workspace)/projects/[projectId]/setup/close-button";
import { createProjectWithClientId } from "@/app/(workspace)/dashboard/actions";
import { ClientSelect } from "./client-select";

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  const { clientId } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: clients, error } = await supabase
    .from("clients")
    .select("id, name")
    .eq("owner_id", user.id)
    .is("archived_at", null)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`new project: ${error.message}`);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <p className="text-xs text-muted-text">New project</p>
        <CloseButton />
      </div>

      <div>
        <h1 className="mb-4 text-2xl font-bold text-ink">Add a new project</h1>
        <form action={createProjectWithClientId} className="flex flex-wrap gap-2">
          <ClientSelect clients={clients ?? []} defaultClientId={clientId ?? clients?.[0]?.id} />
          <input
            type="text"
            name="title"
            required
            placeholder="Project name"
            className="min-w-[180px] flex-1 rounded-md border border-line px-3 py-2 text-sm text-ink outline-none focus:border-ink"
          />
          <button
            type="submit"
            className="rounded-md border-[1.5px] border-dupe px-4 py-2 text-sm font-semibold text-dupe hover:bg-dupe-bg"
          >
            New project
          </button>
        </form>
      </div>
    </main>
  );
}
