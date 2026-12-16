// В браузере: уменьшает фото до maxSide по длинной стороне и пережимает в JPEG. PDF и всё прочее — как есть.
export async function shrinkImage(file: File, maxSide: number, quality = 0.88): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** Ориентация фото для покраски: landscape / portrait / square (сервер сам подставит размеры). */
export async function photoOrientation(file: File): Promise<"landscape" | "portrait" | "square"> {
  try {
    const bmp = await createImageBitmap(file);
    const r = bmp.width / bmp.height;
    bmp.close();
    return r > 1.15 ? "landscape" : r < 0.87 ? "portrait" : "square";
  } catch {
    return "square";
  }
}
