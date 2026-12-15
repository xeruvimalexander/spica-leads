import Link from "next/link";
import { signOut } from "@/app/admin/actions";

const NAV = [
  { href: "/admin", label: "Воронка" },
  { href: "/admin/leads/new", label: "+ Клиент" },
  { href: "/admin/cards", label: "Визитка" },
  { href: "/admin/generations", label: "Покраски" },
];

export function AdminHeader({ email }: { email: string }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/admin" className="font-display text-lg font-bold text-frame">
            Спица <span className="font-body text-sm font-medium text-muted">CRM</span>
          </Link>
          <nav aria-label="Разделы" className="flex flex-wrap gap-1 text-sm">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="rounded-md px-2.5 py-1.5 font-medium text-ink hover:bg-paper">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-muted md:inline">{email}</span>
          <form action={signOut}>
            <button type="submit" className="rounded-md border border-line px-3 py-1.5 font-medium text-ink hover:bg-paper">
              Выйти
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
