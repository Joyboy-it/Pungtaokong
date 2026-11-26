// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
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

import ExpensesPage from "@/app/(app)/app/(guarded)/expenses/page";
import { prisma } from "@/lib/db";
import { bangkokYear } from "@/lib/time";
import { expenses } from "@/modules/expenses";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker, draftExpense, maker, tempDocumentStorage, today, world } from "../helpers/expenses";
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

type Query = Record<string, string | string[] | undefined>;

/** เรียกหน้ารายการเป็นผู้ใช้ที่ระบุ ภายใน transaction ที่ย้อนกลับ (seed ใช้ข้อมูลจริงในฐานข้อมูล) */
async function renderList(viewer: Actor, seed: (tx: Tx, w: World) => Promise<void>, query: Query = {}) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await world(tx);
    await seed(tx, w);
    render(await ExpensesPage({ searchParams: Promise.resolve(query) }));
  });
}

const tag = () => randomUUID().slice(0, 8);

describe("expenses list page", () => {
  it("shows the no-permission banner to system_admin alone and reads nothing", async () => {
    mocks.requireActor.mockResolvedValue({ id: randomUUID(), roles: ["system_admin"] } satisfies Actor);
    render(await ExpensesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("rows show payee, Buddhist-year date, amount and status badge; own drafts open the editor", async () => {
    const me = maker();
    const payee = `ร้าน ${tag()}`;
    let id = "";
    await renderList(me, async (tx, w) => {
      id = await draftExpense(tx, me, w, { payee, amount: "12500.00", withFile: false });
    });
    const row = screen.getByText(payee).closest("a") as HTMLElement;
    expect(row.textContent).toContain(String(bangkokYear(new Date()) + 543));
    expect(row.textContent).toContain("12,500.00");
    expect(row.textContent).toContain("บาท");
    expect(within(row).getByText("ร่าง")).toBeTruthy();
    expect(row.getAttribute("href")).toBe(`/app/expenses/${id}/edit`);
  });

  it("a maker sees only their own rows while a checker sees everyone's submitted ones", async () => {
    const owner = maker();
    const other = maker();
    const reviewer = checker();
    const payee = `ร้าน ${tag()}`;
    const seed = async (tx: Tx, w: World) => {
      const id = await draftExpense(tx, owner, w, { payee });
      await expenses.act(tx, owner, id, "submit");
    };

    await renderList(other, seed);
    expect(screen.queryByText(payee)).toBeNull();
    cleanup();

    await renderList(reviewer, seed);
    const row = screen.getByText(payee).closest("a") as HTMLElement;
    expect(within(row).getByText("รอตรวจสอบ")).toBeTruthy();
    expect(row.getAttribute("href")).toMatch(/^\/app\/expenses\/[0-9a-f-]{36}$/);
  });

  it("filters by status from the query string", async () => {
    const me = maker();
    const draftPayee = `ร่าง ${tag()}`;
    const sentPayee = `ส่งแล้ว ${tag()}`;
    await renderList(
      me,
      async (tx, w) => {
        await draftExpense(tx, me, w, { payee: draftPayee });
        const id = await draftExpense(tx, me, w, { payee: sentPayee });
        await expenses.act(tx, me, id, "submit");
      },
      { status: "pending_review" },
    );
    expect(screen.getByText(sentPayee)).toBeTruthy();
    expect(screen.queryByText(draftPayee)).toBeNull();
  });

  it("shows ถัดไป on the first page and ก่อนหน้า on the second, 10 rows per page", async () => {
    const me = maker();
    const seed = async (tx: Tx, w: World) => {
      for (let i = 0; i < 12; i++) await draftExpense(tx, me, w, { payee: `ร้าน ${i}`, withFile: false });
    };
    await renderList(me, seed);
    expect(screen.getAllByRole("link", { name: /ร้าน \d/ })).toHaveLength(10);
    expect(screen.getByRole("link", { name: "ถัดไป" }).getAttribute("href")).toBe("/app/expenses?page=2");
    expect(screen.queryByRole("link", { name: "ก่อนหน้า" })).toBeNull();
    expect(screen.getByText("หน้า 1 จาก 2")).toBeTruthy();
    cleanup();

    await renderList(me, seed, { page: "2" });
    expect(screen.getAllByRole("link", { name: /ร้าน \d/ })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "ก่อนหน้า" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ถัดไป" })).toBeNull();
  });

  it("keeps the filter in the pager links", async () => {
    const me = maker();
    await renderList(
      me,
      async (tx, w) => {
        for (let i = 0; i < 11; i++) await draftExpense(tx, me, w, { payee: `ร้าน ${i}`, withFile: false });
      },
      { status: "draft", from: today() },
    );
    expect(screen.getByRole("link", { name: "ถัดไป" }).getAttribute("href")).toBe(`/app/expenses?status=draft&from=${today()}&page=2`);
  });

  it("shows the create button only to someone with record.create", async () => {
    await renderList(maker(), async () => {});
    expect(screen.getByRole("link", { name: "บันทึกรายจ่ายใหม่" }).getAttribute("href")).toBe("/app/expenses/new");
    cleanup();
    await renderList(checker(), async () => {});
    expect(screen.queryByRole("link", { name: "บันทึกรายจ่ายใหม่" })).toBeNull();
  });

  it("tells the user when nothing matches and offers the filter sheet as a plain GET form", async () => {
    const user = userEvent.setup();
    await renderList(maker(), async () => {}, { status: "posted" });
    expect(screen.getByText(/ไม่พบรายจ่ายตามตัวกรอง/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "กรองรายการ (เปิดอยู่)" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("form")?.getAttribute("method")).toBe("get");
    expect((within(dialog).getByRole("checkbox", { name: "จ่ายแล้ว" }) as HTMLInputElement).checked).toBe(true);
    expect((within(dialog).getByRole("checkbox", { name: "ร่าง" }) as HTMLInputElement).checked).toBe(false);
    expect(within(dialog).getByRole("link", { name: "ล้างตัวกรอง" })).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "ปิดโดยไม่กรอง" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
