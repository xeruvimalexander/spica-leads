// Каталог услуг: один список для лендинга и Mini App.
export const SERVICES = [
  { id: "tube", work: "Заклеить или заменить камеру", price: "от 60 лей" },
  { id: "brakes", work: "Отрегулировать тормоза", price: "от 100 лей" },
  { id: "gears", work: "Настроить переключатели", price: "от 120 лей" },
  { id: "chain", work: "Заменить цепь", price: "от 90 лей" },
  { id: "truing", work: "Выправить восьмёрку колеса", price: "от 150 лей" },
  { id: "service", work: "Полное ТО перед сезоном", price: "от 450 лей" },
] as const;
export type ServiceId = (typeof SERVICES)[number]["id"];

export function findService(id: unknown) {
  return SERVICES.find((s) => s.id === id) ?? null;
}
