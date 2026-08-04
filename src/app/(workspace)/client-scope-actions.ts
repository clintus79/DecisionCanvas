"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// "Entering" a client scopes the whole sidebar down to just that client (no
// other client names visible) - safe to have on screen while sharing with
// that client. It's a cookie, not a URL/route change, so every existing
// project/page route and redirect keeps working unmodified; the (workspace)
// layout just filters what it passes to NavTree based on this cookie.
const COOKIE_NAME = "active_client_id";

export async function getActiveClientId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value ?? null;
}

export async function enterClientWorkspace(clientId: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, clientId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("client_id", clientId)
    .is("archived_at", null)
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();

  revalidatePath("/dashboard", "layout");
  if (project) redirect(`/projects/${project.id}/setup`);
  redirect(`/projects/new?clientId=${clientId}`);
}

export async function exitClientWorkspace() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}
