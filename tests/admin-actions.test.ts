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
import { createManualLead, moveLeadStage, moveStageInline, saveNotes } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

const ID = "0b6f8a3e-6a1f-4f0e-9a51-1d2b3c4d5e6f";
const select = vi.fn();
const eq = vi.fn(() => ({ select }));
const update = vi.fn(() => ({ eq }));
const single = vi.fn();
const insertSelect = vi.fn(() => ({ single }));
const insert = vi.fn(() => ({ select: insertSelect }));
const from = vi.fn(() => ({ update, insert }));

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
  single.mockResolvedValue({ data: { id: ID }, error: null });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("moveLeadStage (кнопки в карточке)", () => {
  it("меняет только этап выбранной заявки и возвращает в карточку с ?saved=stage", async () => {
    const url = await redirectOf(moveLeadStage(form({ id: ID, stage: "diagnosis" })));
    expect(url).toBe(`/admin/leads/${ID}?saved=stage`);
    expect(from).toHaveBeenCalledWith("leads");
    expect(update).toHaveBeenCalledWith({ stage: "diagnosis" });
    expect(eq).toHaveBeenCalledWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("проверяет права до записи", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new RedirectSignal("/admin/login"));
    expect(await redirectOf(moveLeadStage(form({ id: ID, stage: "paid" })))).toBe("/admin/login");
    expect(update).not.toHaveBeenCalled();
  });

  it("неизвестный этап — ничего не пишет", async () => {
    expect(await redirectOf(moveLeadStage(form({ id: ID, stage: "closed" })))).toBe(`/admin/leads/${ID}?e=stage`);
    expect(update).not.toHaveBeenCalled();
  });

  it("id не uuid — уводит на доску (без открытого редиректа)", async () => {
    expect(await redirectOf(moveLeadStage(form({ id: "//evil.example", stage: "paid" })))).toBe("/admin");
    expect(update).not.toHaveBeenCalled();
  });

  it("ошибка БД или 0 строк — ошибка сохранения", async () => {
    select.mockResolvedValue({ data: [], error: null });
    expect(await redirectOf(moveLeadStage(form({ id: ID, stage: "paid" })))).toBe(`/admin/leads/${ID}?e=save`);
  });
});

describe("moveStageInline (перетаскивание на доске)", () => {
  it("ок → {ok:true}; плохие данные → {ok:false} без записи", async () => {
    expect(await moveStageInline(ID, "rejected")).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ stage: "rejected" });
    update.mockClear();
    expect(await moveStageInline("x", "paid")).toEqual({ ok: false });
    expect(await moveStageInline(ID, "nope")).toEqual({ ok: false });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("saveNotes", () => {
  it("сохраняет обрезанные заметки", async () => {
    const url = await redirectOf(saveNotes(form({ id: ID, notes: "  перезвонить  " })));
    expect(url).toBe(`/admin/leads/${ID}?saved=notes`);
    expect(update).toHaveBeenCalledWith({ notes: "перезвонить" });
  });
  it("слишком длинные — ошибка без записи", async () => {
    expect(await redirectOf(saveNotes(form({ id: ID, notes: "x".repeat(5001) })))).toBe(`/admin/leads/${ID}?e=notes`);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("createManualLead", () => {
  it("валидный клиент → вставка с source manual и переход в карточку", async () => {
    const url = await redirectOf(
      createManualLead({}, form({ name: "Ион", phone: "+373 69 123 456", comment: "", notes: "из звонка" })),
    );
    expect(url).toBe(`/admin/leads/${ID}?saved=created`);
    expect(insert).toHaveBeenCalledWith({
      name: "Ион",
      phone: "+37369123456",
      comment: "",
      company: null,
      email: null,
      position: null,
      notes: "из звонка",
      source: "manual",
    });
  });
  it("ошибки полей возвращаются форме, вставки нет", async () => {
    const r = await createManualLead({}, form({ name: "", phone: "12" }));
    expect(r.errors?.name).toBe("Укажите имя");
    expect(r.errors?.phone).toBeTruthy();
    expect(insert).not.toHaveBeenCalled();
  });
});
