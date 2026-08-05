import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CloseButton } from "@/app/(workspace)/projects/[projectId]/setup/close-button";
import { createClientOnly } from "@/app/(workspace)/tree-actions";

export default async function NewClientPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { returnTo } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div className="flex items-start justify-between">
        <p className="text-xs text-muted-text">New client</p>
        <CloseButton />
      </div>

      <div>
        <h1 className="mb-2 text-2xl font-bold text-ink">Add a new client</h1>
        <p className="mb-4 text-xs text-muted-text">
          You can add a logo once the client is created.
        </p>
        <form action={createClientOnly} className="flex flex-wrap gap-2">
          {returnTo ? <input type="hidden" name="return_to" value={returnTo} /> : null}
          <input
            type="text"
            name="name"
            required
            placeholder="Client name"
            className="min-w-[180px] flex-1 rounded-md border border-line px-3 py-2 text-sm text-ink outline-none focus:border-ink"
          />
          <button
            type="submit"
            className="rounded-md border-[1.5px] border-dupe px-4 py-2 text-sm font-semibold text-dupe hover:bg-dupe-bg"
          >
            Create client
          </button>
        </form>
      </div>
    </main>
  );
}
