import Link from "next/link";
import { signOut } from "@/app/admin/actions";

export function AdminHeader({ email }: { email: string }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/admin" className="font-display text-lg font-bold text-frame">
          Спица <span className="font-body text-sm font-medium text-muted">заявки</span>
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-muted sm:inline">{email}</span>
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
