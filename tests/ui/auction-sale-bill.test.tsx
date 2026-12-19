// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  salesGet: vi.fn(),
  paymentsList: vi.fn(),
  paymentsGet: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/db", () => ({
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({
  requireActor: mocks.requireActor,
}));
vi.mock("@/app/(app)/app/(guarded)/auction/FoundationOrg", () => ({
  FoundationOrg: ({ className }: { className: string }) => <p className={className}>มูลนิธิปึงเถ่ากง</p>,
}));
vi.mock("@/modules/auction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/auction")>();
  return {
    ...actual,
    auction: {
      sales: { get: mocks.salesGet },
      payments: { list: mocks.paymentsList, get: mocks.paymentsGet },
    },
  };
});

import SaleBillPage from "@/app/(app)/app/(guarded)/auction/sales/[id]/bill/page";

const ACTOR: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const SALE_ID = "58bf2cf7-9091-4a63-af45-5cdab0851bbe";
const PAY_ID = "22222222-2222-4222-8222-222222222222";

const POSTED_SALE = {
  id: SALE_ID,
  kind: "sale" as const,
  docNumber: "AUC-2026-0012",
  makerId: ACTOR.id,
  makerName: "นางสาวสุดา ทำบัญชี",
  heldOn: "2026-11-01",
  asOf: null,
  occurredOn: "2026-11-01",
  bidderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  bidderCode: "PTY-2026-0001",
  bidderName: "คุณสมชาย ใจดี",
  dueOn: "2026-11-15",
  note: "ส่งมอบของวันงานเรียบร้อย",
  settlement: "installment" as const,
  cashAccountId: null,
  cashPaymentId: null,
  seasonKey: "2026-11",
  seasonLabel: "พฤศจิกายน 2569",
  total: "25000.00",
  itemCount: 1,
  status: "posted" as const,
  round: 1,
  createdAt: new Date("2026-11-01T02:00:00Z"),
  postedAt: new Date("2026-11-01T04:00:00Z"),
  items: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      productId: "33333333-3333-4333-8333-333333333333",
      description: "พระบูชาปึงเถ่ากง",
      location: "สาขาอยุธยา",
      unit: "องค์",
      note: "หุ้มทอง",
      quantity: 2,
      price: "12500.00",
      cost: "3000.00",
      lineTotal: "25000.00",
    },
  ],
  history: [],
  journalEntryId: "44444444-4444-4444-8444-444444444444",
  paid: "10000.00",
  writtenOff: "0.00",
  outstanding: "15000.00",
  reversed: false,
  reversal: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireActor.mockResolvedValue(ACTOR);
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.salesGet.mockResolvedValue(POSTED_SALE);
  mocks.paymentsList.mockResolvedValue({
    rows: [{ id: PAY_ID, status: "posted" }],
    total: 1,
  });
  mocks.paymentsGet.mockResolvedValue({
    id: PAY_ID,
    docNumber: "RCV-2026-0005",
    amount: "10000.00",
    paidOn: "2026-11-05",
    method: "transfer",
    reversed: false,
  });
});

afterEach(cleanup);

describe("SaleBillPage", () => {
  it("renders the redesigned A4 bill with status badge, metadata, items, payments, totals, and signature blocks", async () => {
    render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { level: 1, name: "บิลยอดขายประมูล" })).toBeTruthy();
    expect(screen.getByText("AUC-2026-0012")).toBeTruthy();
    expect(screen.getByText("ค้างชำระ")).toBeTruthy();
    expect(screen.getByText("คุณสมชาย ใจดี")).toBeTruthy();
    expect(screen.getByText("PTY-2026-0001")).toBeTruthy();
    expect(screen.queryByText("วันครบกำหนดชำระ")).toBeNull();
    expect(screen.getByText("พระบูชาปึงเถ่ากง")).toBeTruthy();
    expect(screen.getByText("สำหรับ สาขาอยุธยา")).toBeTruthy();
    expect(screen.getByText("ส่งมอบของวันงานเรียบร้อย")).toBeTruthy();

    // Totals & payment history
    expect(screen.getByText("25,000.00 บาท")).toBeTruthy();
    expect(screen.getAllByText("10,000.00 บาท").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("15,000.00 บาท")).toBeTruthy();
    expect(screen.getByText(/RCV-2026-0005/)).toBeTruthy();

    // A4 shows signatures and active A4 switcher
    expect(screen.getByRole("region", { name: "ส่วนลงลายมือชื่อ" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "กระดาษ A4" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "พิมพ์บิล A4" })).toBeTruthy();
  });

  it("switches cleanly to 80mm thermal slip mode, configures 80mm @page print rules without hiding the bill header, and keeps signature blocks", async () => {
    mocks.salesGet.mockResolvedValue({ ...POSTED_SALE, paid: "25000.00", outstanding: "0.00" });
    const { container } = render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({ paper: "slip" }) }));

    expect(screen.getByText("ชำระครบแล้ว")).toBeTruthy();
    expect(screen.queryByText("วันครบกำหนดชำระ")).toBeNull();
    expect(screen.getByRole("link", { name: "กระดาษแถบ 80 มม." }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "พิมพ์บิลแถบ" })).toBeTruthy();
    const signRegion = screen.getByRole("region", { name: "ส่วนลงลายมือชื่อ" });
    expect(within(signRegion).getByText("ผู้จัดทำ / ผู้รับเงิน")).toBeTruthy();
    expect(within(signRegion).getByText("ผู้ประมูล / ผู้รับเอกสาร")).toBeTruthy();
    expect(within(signRegion).getByText("(คุณสมชาย ใจดี)")).toBeTruthy();

    const styleText = container.querySelector("style")?.textContent ?? "";
    expect(styleText).toContain("@page { size: 80mm auto;");
    expect(styleText).toContain("[data-text-scale] > header");
    expect(styleText).not.toMatch(/@media print\s*\{\s*header,/);
  });

  it("shows a fallback line item for posted opening sales that have no product items", async () => {
    mocks.salesGet.mockResolvedValue({
      ...POSTED_SALE,
      kind: "opening",
      heldOn: null,
      asOf: "2026-10-01",
      occurredOn: "2026-10-01",
      settlement: null,
      items: [],
      itemCount: 0,
      paid: "0.00",
      outstanding: "25000.00",
    });
    mocks.paymentsList.mockResolvedValue({ rows: [], total: 0 });

    render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { level: 1, name: "บิลยอดขายยกมา" })).toBeTruthy();
    expect(screen.queryByText("วันครบกำหนดชำระ")).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getByText("ยอดค้างชำระยกมา")).toBeTruthy();
    expect(screen.getByText("ยังไม่มีรายการรับชำระ")).toBeTruthy();
  });

  it("does not print the due date on A4 or 80mm slip bills, including cash sales", async () => {
    mocks.salesGet.mockResolvedValue({
      ...POSTED_SALE,
      settlement: "cash",
      cashAccountId: "66666666-6666-4666-8666-666666666666",
      dueOn: "2026-09-14",
      paid: "25000.00",
      outstanding: "0.00",
    });
    mocks.paymentsList.mockResolvedValue({ rows: [], total: 0 });

    render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({}) }));
    expect(screen.getByText("เงินสดเต็มจำนวน")).toBeTruthy();
    expect(screen.queryByText("วันครบกำหนดชำระ")).toBeNull();
    expect(screen.queryByText("14 ก.ย. 2569")).toBeNull();
    cleanup();

    render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({ paper: "slip" }) }));
    expect(screen.queryByText("วันครบกำหนดชำระ")).toBeNull();
    expect(screen.queryByText("14 ก.ย. 2569")).toBeNull();
  });

  it("shows warning banner instead of bill when sale is not posted", async () => {
    mocks.salesGet.mockResolvedValue({ ...POSTED_SALE, status: "draft" });
    render(await SaleBillPage({ params: Promise.resolve({ id: SALE_ID }), searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/พิมพ์บิลได้เมื่อยอดขายผ่านการตรวจสอบและยังไม่ถูกยกเลิก/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
