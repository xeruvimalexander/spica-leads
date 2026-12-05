import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Граница авторизации админки. Вызывать в КАЖДОЙ странице и КАЖДОМ server action админки
 * (proxy.ts — только удобный редирект, не защита).
 */
export async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || isAdmin !== true) {
    await supabase.auth.signOut();
    redirect("/admin/login?e=forbidden");
  }
  return { supabase, userId: user.id, email: user.email ?? "" };
}
