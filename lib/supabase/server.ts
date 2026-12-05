import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireEnv } from "@/lib/env";

/** Клиент от имени вошедшего пользователя (сессия в cookies). Доступ к данным режет RLS. */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Вызов из Server Component: писать cookies нельзя, сессию обновляет proxy.ts.
        }
      },
    },
  });
}
