import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function TemplatesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: templates, error } = await supabase
    .from("sessions")
    .select("id, title, created_at")
    .eq("is_template", true)
    .order("title");
  if (error) throw new Error(`templates: ${error.message}`);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <div>
        <Link href="/dashboard" className="text-xs text-dupe hover:underline">
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-base font-semibold text-ink">Templates</h1>
        <p className="text-xs text-[#6b6a82]">
          Shared across the team — reuse from a project&apos;s &quot;New
          session&quot; picker, or save one from an open session.
        </p>
      </div>

      <ul className="flex flex-col gap-2">
        {(templates ?? []).map((t) => (
          <li
            key={t.id}
            className="rounded-lg border-[1.5px] border-ink bg-panel p-4"
          >
            <Link
              href={`/sessions/${t.id}`}
              className="text-sm font-semibold text-dupe hover:underline"
            >
              {t.title}
            </Link>
          </li>
        ))}
        {(templates ?? []).length === 0 ? (
          <p className="text-sm text-[#6b6a82]">No templates saved yet.</p>
        ) : null}
      </ul>
    </main>
  );
}
