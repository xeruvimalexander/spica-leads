import Link from "next/link";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { requireAdmin } from "@/lib/auth";
import { ManualLeadForm } from "./ManualLeadForm";

export default async function NewLeadPage() {
  const { email } = await requireAdmin();
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <Link href="/admin" className="text-sm font-medium text-frame underline-offset-4 hover:underline">
          ← К воронке
        </Link>
        <h1 className="mt-4 font-display text-2xl font-bold text-ink">Новый клиент</h1>
        <ManualLeadForm />
      </main>
    </>
  );
}
