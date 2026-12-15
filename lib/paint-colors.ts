// Белый список цветов покраски — общий для Mini App и сервера.
export const PAINT_COLORS = {
  red: "красный",
  blue: "синий",
  green: "зелёный",
  yellow: "жёлтый",
  orange: "оранжевый",
  black: "чёрный",
  white: "белый",
  purple: "фиолетовый",
} as const;
export type PaintColor = keyof typeof PAINT_COLORS;

export function isPaintColor(v: unknown): v is PaintColor {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PAINT_COLORS, v);
}
