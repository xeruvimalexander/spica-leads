import Link from "next/link";
import { LeadForm } from "@/components/LeadForm";

const PRICES: { work: string; price: string }[] = [
  { work: "Заклеить или заменить камеру", price: "от 60 лей" },
  { work: "Отрегулировать тормоза", price: "от 100 лей" },
  { work: "Настроить переключатели", price: "от 120 лей" },
  { work: "Заменить цепь", price: "от 90 лей" },
  { work: "Выправить восьмёрку колеса", price: "от 150 лей" },
  { work: "Полное ТО перед сезоном", price: "от 450 лей" },
];

const FACTS = [
  { title: "Диагностика бесплатно", text: "Посмотрим велосипед и скажем цену до начала работы." },
  { title: "Запчасти — с вашего согласия", text: "Ничего не меняем без звонка и вашего «да»." },
  { title: "Гарантия 30 дней", text: "Если что-то снова заскрипит — переделаем бесплатно." },
];

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-5">
        <Link href="/" className="font-display text-2xl font-bold tracking-tight text-frame">
          Спица
        </Link>
        <p className="text-sm text-muted">Веломастерская в Кишинёве, пн–сб 10:00–19:00</p>
      </header>

      <main className="flex-1">
        <section className="grid items-start gap-10 py-6 md:grid-cols-[1fr_minmax(0,26rem)] md:gap-14 md:py-12">
          <div className="max-w-xl">
            <h1 className="font-display text-[2rem] font-bold leading-[1.1] tracking-tight text-ink sm:text-5xl">
              Чиним велосипеды за один-два дня
            </h1>
            <p className="mt-5 text-lg text-ink/85">
              Опишите, что случилось, — мастер перезвонит, назовёт цену и время. Платите после ремонта, когда
              проверите велосипед.
            </p>

            <dl className="mt-8 space-y-4 border-l-4 border-frame pl-5">
              {FACTS.map((fact) => (
                <div key={fact.title}>
                  <dt className="font-semibold text-ink">{fact.title}</dt>
                  <dd className="text-muted">{fact.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          <RepairTag />
        </section>

        <section aria-labelledby="prices" className="max-w-2xl py-10 md:py-14">
          <h2 id="prices" className="font-display text-2xl font-bold text-ink">
            Цены
          </h2>
          <p className="mt-2 text-muted">Точную сумму мастер назовёт после бесплатной диагностики.</p>
          <ul className="mt-6 space-y-3">
            {PRICES.map((row) => (
              <li key={row.work} className="flex items-baseline gap-2">
                <span className="text-ink">{row.work}</span>
                <span aria-hidden="true" className="min-w-6 flex-1 border-b-2 border-dotted border-line" />
                <span className="whitespace-nowrap font-medium text-ink">{row.price}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-6 text-sm text-muted">
        <p>Учебный проект: мастерской «Спица» не существует, заявки видит только автор сайта.</p>
        <Link href="/admin" className="underline underline-offset-4 hover:text-ink">
          Вход для мастера
        </Link>
      </footer>
    </div>
  );
}

/** Форма в виде картонной бирки, которую мастерская вешает на велосипед. */
function RepairTag() {
  return (
    <div className="relative md:mt-2 md:rotate-[-1.5deg]">
      {/* Верёвочка */}
      <svg
        aria-hidden="true"
        className="absolute left-1/2 -top-8 h-12 w-10 -translate-x-1/2 text-ink/60"
        viewBox="0 0 40 48"
        fill="none"
      >
        <path d="M20 46 C 8 30, 30 18, 18 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div className="drop-shadow-[0_10px_18px_rgba(36,41,45,0.18)]">
        <div className="tag-shape bg-tag px-5 pb-6 pt-14 sm:px-7">
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-5 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-tag-edge bg-paper"
          />
          <h2 className="font-display text-xl font-bold text-ink">Заявка на ремонт</h2>
          <p className="mb-5 mt-1 text-sm text-ink/75">Заполните бирку — перезвоним в течение 30 минут.</p>
          <LeadForm />
        </div>
      </div>
    </div>
  );
}
