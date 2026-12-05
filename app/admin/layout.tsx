import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Заявки — Спица",
  robots: { index: false, follow: false },
};

// Без проверки доступа: её делает каждая страница через requireAdmin() (и /admin/login должна открываться).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-paper">{children}</div>;
}
