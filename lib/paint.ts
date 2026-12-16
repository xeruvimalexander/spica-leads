// «Покраска велосипеда»: фото + цвет из белого списка → Cloudflare Workers AI (FLUX.2 klein, редактирование по фото).
// Токен — только в заголовке. Промпт фиксированный, размеры — из белого списка, пользовательского текста нет.
import { detectFileKind } from "@/lib/files";
import { PAINT_COLORS, isPaintColor, type PaintColor } from "@/lib/paint-colors";
export { PAINT_COLORS, isPaintColor, type PaintColor };

export const ORIENTATIONS = {
  landscape: [768, 576],
  portrait: [576, 768],
  square: [768, 768],
} as const;
export type Orientation = keyof typeof ORIENTATIONS;
export function isOrientation(v: unknown): v is Orientation {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(ORIENTATIONS, v);
}

const COLOR_EN: Record<PaintColor, string> = {
  red: "glossy red",
  blue: "glossy blue",
  green: "glossy green",
  yellow: "glossy yellow",
  orange: "glossy orange",
  black: "glossy black",
  white: "glossy white",
  purple: "glossy purple",
};

export type PaintResult =
  | { ok: true; bytes: Uint8Array; mime: "image/png" | "image/jpeg" }
  | { ok: false; reason: "bad_color" | "no_image" | "provider_error" };

type Opts = { accountId: string; token: string; model: string; fetch?: typeof fetch; timeoutMs?: number };

const ACCOUNT_RE = /^[0-9a-f]{32}$/;
const MODEL_RE = /^@cf\/[a-z0-9-]+\/[a-z0-9.-]+$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_B64 = 11 * 1024 * 1024;

export async function paintBike(
  image: Uint8Array,
  mime: "image/jpeg" | "image/png" | "image/webp",
  color: PaintColor,
  orientation: Orientation,
  opts: Opts,
): Promise<PaintResult> {
  if (!isPaintColor(color) || !isOrientation(orientation)) return { ok: false, reason: "bad_color" };
  if (!ACCOUNT_RE.test(opts.accountId) || !MODEL_RE.test(opts.model) || !opts.token) {
    console.error("paint: не настроены CF_ACCOUNT_ID / CF_AI_TOKEN / модель");
    return { ok: false, reason: "provider_error" };
  }
  const [width, height] = ORIENTATIONS[orientation];
  const form = new FormData();
  form.set(
    "prompt",
    `Repaint only the bicycle frame in ${COLOR_EN[color]} factory paint. Keep wheels, tires, components, background, people and camera angle exactly the same. Photorealistic.`,
  );
  form.set("input_image_0", new Blob([image.slice().buffer as ArrayBuffer], { type: mime }), "bike");
  form.set("width", String(width));
  form.set("height", String(height));
  form.set("steps", "4");

  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(`https://api.cloudflare.com/client/v4/accounts/${opts.accountId}/ai/run/${opts.model}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.token}` },
      body: form,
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

  let body: { success?: unknown; result?: { image?: unknown } };
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: "provider_error" };
  }
  if (body.success !== true) return { ok: false, reason: "provider_error" };
  const b64 = body.result?.image;
  if (typeof b64 !== "string" || b64.length === 0 || b64.length > MAX_B64 || !B64_RE.test(b64)) return { ok: false, reason: "no_image" };
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  const kind = detectFileKind(bytes);
  if (!kind || (kind.ext !== "png" && kind.ext !== "jpg")) return { ok: false, reason: "no_image" };
  return { ok: true, bytes, mime: kind.mime as "image/png" | "image/jpeg" };
}
