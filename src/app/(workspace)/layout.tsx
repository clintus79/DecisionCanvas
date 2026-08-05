import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadNavTree } from "@/lib/canvas/load-nav-tree";
import { NavTree } from "@/components/nav/NavTree";
import { getActiveClientId } from "./client-scope-actions";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [allClients, activeClientId] = await Promise.all([
    loadNavTree(supabase),
    getActiveClientId(),
  ]);

  // Scoped mode (a client "entered" from the dashboard) filters the sidebar
  // down to just that one client - no other client names visible, so it's
  // safe to have on screen while sharing with them.
  const scoped = activeClientId ? allClients.find((c) => c.id === activeClientId) : null;
  const clients = scoped ? [scoped] : allClients;

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-64 flex-shrink-0 flex-col border-r border-line bg-white">
        <div className="border-b border-line px-4 py-4">
          <Link href="/dashboard" className="text-sm font-semibold text-ink">
            NeuroDesign™
          </Link>
          <p className="text-[10px] text-muted-text">Decision Canvas</p>
        </div>
        <div className="flex-1 overflow-y-auto">
          <NavTree clients={clients} scoped={Boolean(scoped)} />
        </div>
        <div className="border-t border-line px-4 py-3">
          <Link href="/templates" className="text-xs text-dupe hover:underline">
            Templates
          </Link>
          <p className="mt-1 truncate text-[10px] text-muted-text">{user.email}</p>
        </div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
