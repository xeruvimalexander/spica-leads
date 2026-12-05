import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { e } = await searchParams;
  const forbidden = e === "forbidden";

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <p className="font-display text-2xl font-bold text-frame">Спица</p>
      <h1 className="mt-6 font-display text-xl font-bold text-ink">Вход для мастера</h1>
      <p className="mt-1 text-sm text-muted">Здесь видны заявки с сайта. Доступ только у владельца.</p>
      {forbidden && (
        <p role="alert" className="mt-4 rounded-md bg-signal/10 px-3 py-2 text-sm font-medium text-signal">
          У этого аккаунта нет доступа к заявкам.
        </p>
      )}
      <LoginForm />
    </main>
  );
}
