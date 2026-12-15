// «Покраска велосипеда»: фото + цвет из белого списка → Gemini (генерация/редактирование изображения) на сервере.
// Ключ — только в заголовке x-goog-api-key, никогда в адресе. Промпт фиксированный, пользовательского текста нет.

import { PAINT_COLORS, isPaintColor, type PaintColor } from "@/lib/paint-colors";
export { PAINT_COLORS, isPaintColor, type PaintColor };

export type PaintResult =
  | { ok: true; bytes: Uint8Array; mime: "image/png" | "image/jpeg" }
  | { ok: false; reason: "bad_color" | "no_image" | "provider_error" };

type Opts = { apiKey: string; model: string; fetch?: typeof fetch; timeoutMs?: number };

export async function paintBike(
  image: Uint8Array,
  mime: "image/jpeg" | "image/png" | "image/webp",
  color: PaintColor,
  opts: Opts,
): Promise<PaintResult> {
  if (!isPaintColor(color)) return { ok: false, reason: "bad_color" };
  const doFetch = opts.fetch ?? fetch;
  const prompt =
    `Перекрась раму велосипеда на этом фото в ${PAINT_COLORS[color]} цвет (глянцевая заводская покраска). ` +
    "Колёса, шины, детали, фон, людей и ракурс не меняй. Если велосипеда на фото нет — верни фото без изменений.";

  let res: Response;
  try {
    res = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: Buffer.from(image).toString("base64") } }] }],
        generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
    });
  } catch (err) {
    console.error(`paint: ${err instanceof Error ? err.name : "unknown"}`);
    return { ok: false, reason: "provider_error" };
  }
  if (!res.ok) {
    console.error(`paint: HTTP ${res.status}`);
    return { ok: false, reason: "provider_error" };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: "provider_error" };
  }
  const parts =
    (body as { candidates?: { content?: { parts?: unknown[] } }[] })?.candidates?.[0]?.content?.parts ?? [];
  for (const p of parts) {
    const inline = (p as { inlineData?: { mimeType?: string; data?: string } }).inlineData;
    if (inline && (inline.mimeType === "image/png" || inline.mimeType === "image/jpeg") && typeof inline.data === "string") {
      const bytes = new Uint8Array(Buffer.from(inline.data, "base64"));
      if (bytes.length > 0 && bytes.length <= 8 * 1024 * 1024) return { ok: true, bytes, mime: inline.mimeType };
    }
  }
  return { ok: false, reason: "no_image" };
}
