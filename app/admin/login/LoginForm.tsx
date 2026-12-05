"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

const initialState: LoginState = { error: null };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <div>
        <label htmlFor="email" className="mb-1 block font-medium text-ink">
          Почта
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={200}
          className="block w-full rounded-md border-2 border-line bg-white px-3 py-2.5 text-base focus:border-frame"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block font-medium text-ink">
          Пароль
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
          className="block w-full rounded-md border-2 border-line bg-white px-3 py-2.5 text-base focus:border-frame"
        />
      </div>
      {state.error && (
        <p role="alert" className="rounded-md bg-signal/10 px-3 py-2 text-sm font-medium text-signal">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-frame px-5 py-3 font-medium text-white hover:bg-frame-dark disabled:opacity-70"
      >
        {pending ? "Входим…" : "Войти"}
      </button>
    </form>
  );
}
