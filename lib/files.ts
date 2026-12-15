// Тип файла — только по первым байтам (имя и Content-Type от клиента не учитываются).

export type FileKind =
  | { ext: "jpg"; mime: "image/jpeg" }
  | { ext: "png"; mime: "image/png" }
  | { ext: "webp"; mime: "image/webp" }
  | { ext: "pdf"; mime: "application/pdf" };

const startsWith = (b: Uint8Array, sig: number[], offset = 0) =>
  b.length >= offset + sig.length && sig.every((x, i) => b[offset + i] === x);

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

export function detectFileKind(b: Uint8Array): FileKind | null {
  if (startsWith(b, [0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", mime: "image/png" };
  if (startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8)) return { ext: "webp", mime: "image/webp" };
  if (startsWith(b, ascii("%PDF-"))) return { ext: "pdf", mime: "application/pdf" };
  return null;
}

/** Грубый счёт страниц PDF: объекты /Type /Page (без /Pages). Для отсечения многостраничных файлов. */
export function countPdfPages(b: Uint8Array): number {
  const text = new TextDecoder("latin1").decode(b);
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}
