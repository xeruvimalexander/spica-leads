import { json, tgAuth } from "@/lib/tg-api";

export async function POST(request: Request): Promise<Response> {
  const auth = tgAuth(request, 24 * 3600);
  if ("response" in auth) return auth.response;
  return json({ firstName: auth.user.firstName }, 200);
}
