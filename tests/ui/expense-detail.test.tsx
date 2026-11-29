// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));

import ExpenseDetailPage from "@/app/(app)/app/(guarded)/expenses/[id]/page";
import { prisma } from "@/lib/db";
import { expenses } from "@/modules/expenses";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import {
  actor,
  approvedExpense,
  cashPayment,
  checker,
  daysAgo,
  draftExpense,
  maker,
  tempDocumentStorage,
  world,
} from "../helpers/expenses";
import type { World } from "../helpers/expenses";

class RolledBack extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw new RolledBack();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

tempDocumentStorage();
afterAll(async () => {
  await disconnect();
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

/** เปิดหน้ารายละเอียดเป็นผู้ใช้ที่ระบุ ภายใน transaction ที่ย้อนกลับ คืน id ของรายการ */
async function renderDetail(viewer: Actor, seed: (tx: Tx, w: World) => Promise<string>): Promise<string> {
  mocks.requireActor.mockResolvedValue(viewer);
  let id = "";
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await world(tx);
    id = await seed(tx, w);
    render(await ExpenseDetailPage({ params: Promise.resolve({ id }) }));
  });
  return id;
}

const payee = "ร้านสมชาย";
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent?.trim());
const links = () => screen.queryAllByRole("link").map((a) => a.textContent?.trim());

describe("expense detail page: buttons by role and status", () => {
  it("shows the owner of a draft the edit link and cancel button, and no delete button", async () => {
    const me = maker();
    const id = await renderDetail(me, (tx, w) => draftExpense(tx, me, w, { payee }));
    expect(screen.getByRole("link", { name: /แก้ไขร่าง/ }).getAttribute("href")).toBe(`/app/expenses/${id}/edit`);
    expect(buttons()).toEqual(["ยกเลิกร่าง"]);
  });

  it("shows quantity times unit price under a line that has more than one unit, and nothing extra for a single unit", async () => {
    const me = maker();
    await renderDetail(me, (tx, w) =>
      draftExpense(tx, me, w, {
        payee,
        lines: [
          { categoryId: w.categoryId, description: "ทราย", quantity: "2.5", unitPrice: "120.00", amount: "300.00" },
          { categoryId: w.secondCategoryId, description: "ค่าแรง", amount: "80.00" },
        ],
      }),
    );
    expect(screen.getByText("2.5 × 120.00 บาท")).toBeTruthy();
    expect(screen.getAllByText(/×/)).toHaveLength(1);
  });

  it("lets a checker review, send back or reject a pending-review expense, but not its maker", async () => {
    const owner = maker();
    const seed = async (tx: Tx, w: World) => {
      const id = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, id, "submit");
      return id;
    };
    await renderDetail(checker(), seed);
    expect(buttons()).toEqual(["ตรวจสอบแล้ว", "ส่งกลับให้แก้ไข", "ไม่อนุมัติ"]);
    cleanup();

    await renderDetail(owner, seed);
    expect(buttons()).toEqual([]);
  });

  it("lets another checker reject a ready-to-pay expense, but not the maker", async () => {
    const owner = maker();
    const seed = async (tx: Tx, w: World) => {
      const id = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, id, "submit");
      await expenses.act(tx, checker(), id, "review");
      return id;
    };
    await renderDetail(checker(), seed);
    expect(buttons()).toEqual(["ไม่อนุมัติ"]);
    cleanup();

    await renderDetail(owner, seed);
    expect(buttons()).toEqual([]);
  });

  it("hides reject from the person who reviewed it", async () => {
    const owner = maker();
    const both = actor(["checker"], 3);
    const seed = async (tx: Tx, w: World) => {
      const id = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, id, "submit");
      await expenses.act(tx, both, id, "review");
      return id;
    };
    await renderDetail(both, seed);
    expect(buttons()).toEqual([]);
    cleanup();

    await renderDetail(checker(), seed);
    expect(buttons()).toEqual(["ไม่อนุมัติ"]);
  });

  it("puts a labelled back button at the top that returns to the list", async () => {
    const me = maker();
    await renderDetail(me, (tx, w) => draftExpense(tx, me, w, { payee }));
    const back = screen.getByRole("link", { name: /ย้อนกลับ/ });
    expect(back.getAttribute("href")).toBe("/app/expenses");
    expect(screen.getAllByRole("link")[0]).toBe(back);
  });

  it("shows a pay link on an approved expense only to those who may post", async () => {
    const owner = maker();
    const seed = (tx: Tx, w: World) => approvedExpense(tx, owner, w, { payee });
    const id = await renderDetail(owner, seed);
    expect(screen.getByRole("link", { name: /จ่ายเงิน/ }).getAttribute("href")).toBe(`/app/expenses/${id}/pay`);
    cleanup();

    await renderDetail(checker(), seed);
    expect(links().some((text) => text?.includes("จ่ายเงิน"))).toBe(false);
  });

  it("offers cancelling a posted expense, and no delete button on any status", async () => {
    const owner = maker();
    const id = await renderDetail(owner, async (tx, w) => {
      const expenseId = await approvedExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, expenseId, "pay", cashPayment(w));
      return expenseId;
    });
    expect(screen.getByRole("link", { name: /ยกเลิกรายการนี้/ }).getAttribute("href")).toBe(`/app/expenses/${id}/reverse`);
    expect(screen.queryByRole("button", { name: /ลบ/ })).toBeNull();
    expect(links().some((text) => text?.includes("ลบ"))).toBe(false);
  });
});

describe("expense detail page: content", () => {
  it("shows another maker's expense as not found", async () => {
    const owner = maker();
    mocks.requireActor.mockResolvedValue(maker());
    await expect(
      withRollback(async (tx) => {
        mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
        const w = await world(tx);
        const id = await draftExpense(tx, owner, w);
        await ExpenseDetailPage({ params: Promise.resolve({ id }) });
      }),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("answers a malformed id with not found before reading anything", async () => {
    mocks.requireActor.mockResolvedValue(maker());
    await expect(ExpenseDetailPage({ params: Promise.resolve({ id: "not-a-uuid" }) })).rejects.toThrow("NOT_FOUND");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("lists the history with who did what, when and why", async () => {
    const owner = maker();
    await renderDetail(owner, async (tx, w) => {
      const id = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, id, "submit");
      await expenses.act(tx, checker(), id, "sendBack", { reason: "ใบเสร็จไม่ชัด" });
      return id;
    });
    const history = screen.getByRole("heading", { name: "ประวัติการดำเนินการ" }).closest("section") as HTMLElement;
    const items = within(history).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("ส่งตรวจสอบ");
    expect(items[1]?.textContent).toContain("ส่งกลับแก้ไข");
    expect(items[1]?.textContent).toContain("เหตุผล: ใบเสร็จไม่ชัด");
    expect(items[1]?.textContent).toContain("โดย");
  });

  it("explains flags in Thai with an icon, including the maker's reasons", async () => {
    const owner = maker();
    await renderDetail(checker(), async (tx, w) => {
      const id = await draftExpense(tx, owner, w, {
        payee,
        expenseDate: daysAgo(30),
        backdatedReason: "ร้านเพิ่งส่งใบเสร็จมา",
        withFile: false,
        noEvidenceReason: "ร้านไม่ออกใบเสร็จ",
      });
      await expenses.act(tx, owner, id, "submit");
      return id;
    });
    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("บันทึกย้อนหลัง");
    expect(banner.textContent).toContain("ร้านเพิ่งส่งใบเสร็จมา");
    expect(banner.textContent).toContain("ไม่มีหลักฐาน");
    expect(banner.textContent).toContain("ร้านไม่ออกใบเสร็จ");
    expect(banner.querySelector("svg")).not.toBeNull();
  });

  it("lets everyone open attached files, with no remove button once submitted", async () => {
    const owner = maker();
    const id = await renderDetail(checker(), async (tx, w) => {
      const expenseId = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, expenseId, "submit");
      return expenseId;
    });
    const view = screen.getByRole("link", { name: /ดู/ });
    expect(view.getAttribute("href")).toMatch(new RegExp(`^/app/expenses/${id}/files/[0-9a-f-]{36}$`));
    expect(screen.queryByRole("button", { name: /ถอดออก/ })).toBeNull();
  });

  it("shows the payment details after paying", async () => {
    const owner = maker();
    await renderDetail(owner, async (tx, w) => {
      const id = await approvedExpense(tx, owner, w, { payee, amount: "12500.00" });
      await expenses.act(tx, owner, id, "pay", cashPayment(w));
      return id;
    });
    const card = screen.getByRole("heading", { name: "การจ่ายเงิน" }).closest("div") as HTMLElement;
    expect(card.textContent).toContain("เงินสด");
    expect(screen.getByText("รวม 12,500.00 บาท")).toBeTruthy();
  });
});

describe("expense detail page: confirm dialog", () => {
  const pendingApproval = async (tx: Tx, w: World) => {
    const owner = maker();
    const id = await draftExpense(tx, owner, w, { payee, amount: "12500.00" });
    await expenses.act(tx, owner, id, "submit");
    await expenses.act(tx, checker(), id, "review");
    return id;
  };

  it("restates the action, payee and amount, and an outside tap does not close it", async () => {
    await renderDetail(checker(), pendingApproval);
    await userEvent.click(screen.getByRole("button", { name: "ไม่อนุมัติ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ไม่อนุมัติรายจ่าย");
    expect(dialog.textContent).toContain(payee);
    expect(dialog.textContent).toContain("12,500.00");

    await userEvent.click(dialog.parentElement as HTMLElement);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("will not send back without a reason", async () => {
    const owner = maker();
    await renderDetail(checker(), async (tx, w) => {
      const id = await draftExpense(tx, owner, w, { payee, amount: "12500.00" });
      await expenses.act(tx, owner, id, "submit");
      return id;
    });
    await userEvent.click(screen.getByRole("button", { name: "ส่งกลับให้แก้ไข" }));
    const confirm = screen.getByRole("button", { name: "ยืนยันส่งกลับแก้ไข" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText(/เหตุผล/), "ยอดไม่ตรง");
    expect(confirm.disabled).toBe(false);
  });
});

describe("expense detail page: cancellation request", () => {
  const postedWithRequest = async (tx: Tx, w: World, owner: Actor) => {
    const id = await approvedExpense(tx, owner, w, { payee, amount: "12500.00" });
    await expenses.act(tx, owner, id, "pay", cashPayment(w));
    await expenses.requestReversal(tx, owner, id, "จ่ายผิดคน");
    return id;
  };

  it("shows the request with its reason and hides the cancel link while it is open", async () => {
    const owner = maker();
    await renderDetail(owner, (tx, w) => postedWithRequest(tx, w, owner));
    const card = screen.getByRole("heading", { name: "คำขอยกเลิกรายการ" }).closest("div") as HTMLElement;
    expect(card.textContent).toContain("จ่ายผิดคน");
    expect(card.textContent).toContain("12,500.00");
    expect(links().some((text) => text?.includes("ยกเลิกรายการนี้"))).toBe(false);
    expect(buttons()).toEqual([]);
  });

  it("lets a checker review the request but not the person who made it", async () => {
    const owner = maker();
    const seed = (tx: Tx, w: World) => postedWithRequest(tx, w, owner);
    await renderDetail(checker(), seed);
    expect(buttons()).toEqual(["ตรวจสอบแล้ว", "ส่งกลับให้แก้ไข", "ไม่อนุมัติ"]);
    await userEvent.click(screen.getByRole("button", { name: "ตรวจสอบแล้ว" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("คำขอยกเลิกรายการ");
    cleanup();

    await renderDetail(owner, seed);
    expect(buttons()).toEqual([]);
  });
});