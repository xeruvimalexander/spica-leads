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
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));

import { revalidatePath } from "next/cache";
import { updateLeadStatus } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

const ID = "0b6f8a3e-6a1f-4f0e-9a51-1d2b3c4d5e6f";
const select = vi.fn();
const eq = vi.fn(() => ({ select }));
const update = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ update }));

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof RedirectSignal) return e.url;
    throw e;
  }
  throw new Error("ожидался redirect");
}

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ supabase: { from }, userId: "u1" } as never);
  select.mockResolvedValue({ data: [{ id: ID }], error: null });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("updateLeadStatus", () => {
  it("меняет только статус выбранной заявки и возвращает в карточку с ?saved=1", async () => {
    const url = await redirectOf(updateLeadStatus(form({ id: ID, status: "in_progress" })));
    expect(url).toBe(`/admin/leads/${ID}?saved=1`);
    expect(from).toHaveBeenCalledWith("leads");
    expect(update).toHaveBeenCalledWith({ status: "in_progress" });
    expect(eq).toHaveBeenCalledWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("проверяет права до записи", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new RedirectSignal("/admin/login"));
    const url = await redirectOf(updateLeadStatus(form({ id: ID, status: "closed" })));
    expect(url).toBe("/admin/login");
    expect(update).not.toHaveBeenCalled();
  });

  it("неизвестный статус — ничего не пишет, ошибка в карточке", async () => {
    const url = await redirectOf(updateLeadStatus(form({ id: ID, status: "deleted" })));
    expect(url).toBe(`/admin/leads/${ID}?e=status`);
    expect(update).not.toHaveBeenCalled();
  });

  it("id не uuid — ничего не пишет и уводит в список (без открытого редиректа)", async () => {
    const url = await redirectOf(updateLeadStatus(form({ id: "//evil.example", status: "closed" })));
    expect(url).toBe("/admin");
    expect(update).not.toHaveBeenCalled();
  });

  it("ошибка БД или 0 обновлённых строк — ошибка сохранения в карточке", async () => {
    select.mockResolvedValue({ data: [], error: null });
    expect(await redirectOf(updateLeadStatus(form({ id: ID, status: "closed" })))).toBe(
      `/admin/leads/${ID}?e=save`,
    );
    select.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await redirectOf(updateLeadStatus(form({ id: ID, status: "closed" })))).toBe(
      `/admin/leads/${ID}?e=save`,
    );
  });
});
