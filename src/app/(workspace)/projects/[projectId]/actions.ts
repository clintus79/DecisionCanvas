"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function updateProjectVariations(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const projectId = String(formData.get("project_id") ?? "");
  if (!projectId) return;

  const names = formData
    .getAll("variation_name")
    .map((v) => String(v).trim())
    .filter(Boolean);

  const { error } = await supabase
    .from("projects")
    .update({ default_variation_names: names })
    .eq("id", projectId);
  if (error) throw new Error(`updateProjectVariations: ${error.message}`);

  revalidatePath(`/projects/${projectId}/setup`);
  revalidatePath("/dashboard");
}
