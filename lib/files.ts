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

/** Ширина и высота из заголовка JPEG / PNG / WEBP (без декодирования картинки). */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const kind = detectFileKind(b);
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  if (!kind || kind.ext === "pdf") return null;

  if (kind.ext === "png") {
    if (b.length < 24) return null;
    const w = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
    const h = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
    return w && h ? { width: w, height: h } : null;
  }

  if (kind.ext === "jpg") {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) {
        i++;
        continue;
      }
      // SOF0..SOF15, кроме DHT (C4), JPG (C8), DAC (CC)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const h = u16be(i + 5);
        const w = u16be(i + 7);
        return w && h ? { width: w, height: h } : null;
      }
      const len = u16be(i + 2);
      if (len < 2) return null;
      i += 2 + len;
    }
    return null;
  }

  // WEBP: VP8X / VP8L / VP8
  if (b.length < 30) return null;
  const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
  if (chunk === "VP8X") return { width: u24le(24) + 1, height: u24le(27) + 1 };
  if (chunk === "VP8L") {
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
  return null;
}
