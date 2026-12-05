import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`redirect:${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

import { signIn } from "@/app/admin/login/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const auth = { signInWithPassword: vi.fn(), signOut: vi.fn() };
const rpc = vi.fn();

function form(email: string, password: string) {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("password", password);
  return fd;
}

beforeEach(() => {
  vi.mocked(createSupabaseServerClient).mockResolvedValue({ auth, rpc } as never);
  auth.signInWithPassword.mockResolvedValue({ error: null });
  rpc.mockResolvedValue({ data: true, error: null });
});
afterEach(() => vi.clearAllMocks());

describe("signIn", () => {
  it("пустые поля — просит ввести почту и пароль, в Supabase не ходит", async () => {
    await expect(signIn({ error: null }, form(" ", ""))).resolves.toEqual({ error: "Введите почту и пароль" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("неверный пароль — одно общее сообщение (не раскрывает, есть ли такая почта)", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    await expect(signIn({ error: null }, form("owner@spica.example", "bad"))).resolves.toEqual({
      error: "Неверная почта или пароль",
    });
  });

  it("вошёл, но не админ — выходит и сообщает, что доступа нет", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(signIn({ error: null }, form("user@spica.example", "pass"))).resolves.toEqual({
      error: "У этого аккаунта нет доступа к заявкам",
    });
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it("админ — переходит в /admin", async () => {
    await expect(signIn({ error: null }, form(" owner@spica.example ", "pass"))).rejects.toMatchObject({
      url: "/admin",
    });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "owner@spica.example", password: "pass" });
  });
});
