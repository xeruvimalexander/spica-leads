import { detectFileKind, imageSize } from "@/lib/files";
import { isOrientation, isPaintColor, paintBike } from "@/lib/paint";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { json, PAINT_GLOBAL_LIMIT, PAINT_USER_LIMIT, tgAuth } from "@/lib/tg-api";

export const maxDuration = 60;

const MAX_FILE = 1024 * 1024; // браузер ужимает фото до ≤ 511 px, это ~100 КБ
const MAX_SIDE = 512;

export async function POST(request: Request): Promise<Response> {
  const auth = tgAuth(request, 3600);
  if ("response" in auth) return auth.response;

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_FILE + 64 * 1024) return json({ error: "payload_too_large", message: "Фото больше 1 МБ." }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_form" }, 400);
  }
  const color = form.get("color");
  if (!isPaintColor(color)) return json({ error: "bad_color", message: "Выберите цвет из списка." }, 400);
  const orientation = form.get("orientation");
  if (!isOrientation(orientation)) return json({ error: "bad_orientation" }, 400);
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0 || photo.size > MAX_FILE) {
    return json({ error: "bad_photo", message: "Нужно фото до 1 МБ." }, 400);
  }
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const kind = detectFileKind(bytes);
  if (!kind || kind.ext === "pdf" || bytes.length > MAX_FILE) {
    return json({ error: "bad_photo", message: "Нужно фото в формате JPG, PNG или WEBP." }, 400);
  }

  const size = imageSize(bytes);
  if (!size || size.width > MAX_SIDE || size.height > MAX_SIDE) {
    return json({ error: "bad_photo", message: "Фото должно быть не больше 512 px — обновите приложение." }, 400);
  }

  const accountId = process.env.CF_ACCOUNT_ID ?? "";
  const token = process.env.CF_AI_TOKEN ?? "";
  if (!accountId || !token) return json({ error: "unavailable", message: "Покраска временно недоступна." }, 503);

  const db = createSupabaseAdminClient();
  const { data: reserve, error: reserveErr } = await db.rpc("reserve_generation", {
    p_tg: auth.user.id,
    p_color: color,
    p_user_limit: PAINT_USER_LIMIT,
    p_global_limit: PAINT_GLOBAL_LIMIT,
  });
  if (reserveErr || !reserve) {
    console.error(`paint: резерв не удался (${reserveErr?.code ?? "no_data"})`);
    return json({ error: "server_error" }, 500);
  }
  const r = reserve as { ok: boolean; id?: string; reason?: string; used?: number };
  if (!r.ok || !r.id) {
    const message =
      r.reason === "user_limit"
        ? `Лимит: ${PAINT_USER_LIMIT} покрасок в день. Новые покраски будут доступны завтра.`
        : "Сегодня мастерская уже много красила — попробуйте завтра.";
    return json({ error: "rate_limited", message, used: r.used ?? PAINT_USER_LIMIT, limit: PAINT_USER_LIMIT }, 429);
  }

  const id = r.id;
  const sourcePath = `${id}/source.${kind.ext}`;
  const bucket = db.storage.from("generations");
  const markFailed = () => db.from("generations").update({ status: "failed" }).eq("id", id);

  const up = await bucket.upload(sourcePath, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) {
    await markFailed();
    return json({ error: "server_error", message: "Не удалось сохранить фото." }, 500);
  }

  const painted = await paintBike(bytes, kind.mime as "image/jpeg" | "image/png" | "image/webp", color, orientation, {
    accountId,
    token,
    model: process.env.CF_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b",
  });
  if (!painted.ok) {
    await markFailed();
    return json(
      {
        error: "generation_failed",
        message:
          painted.reason === "no_image"
            ? "Нейросеть не вернула картинку. Попробуйте другое фото велосипеда."
            : "Сервис генерации не ответил. Попробуйте позже.",
      },
      502,
    );
  }

  const resultPath = `${id}/result.${painted.mime === "image/png" ? "png" : "jpg"}`;
  const upResult = await bucket.upload(resultPath, painted.bytes, { contentType: painted.mime, upsert: false });
  if (upResult.error) {
    await markFailed();
    return json({ error: "server_error", message: "Не удалось сохранить результат." }, 500);
  }
  await db.from("generations").update({ status: "done", source_path: sourcePath, result_path: resultPath }).eq("id", id);

  const { data: signed } = await bucket.createSignedUrl(resultPath, 600);
  return json({ id, url: signed?.signedUrl ?? null, used: r.used ?? 1, limit: PAINT_USER_LIMIT }, 200);
}
