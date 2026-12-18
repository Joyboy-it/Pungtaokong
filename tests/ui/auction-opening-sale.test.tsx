// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  biddersList: vi.fn(),
  biddersGet: vi.fn(),
  createOpeningSaleAction: vi.fn(),
  actSaleAction: vi.fn(),
  searchBiddersAction: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn(), replace: vi.fn() }),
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
vi.mock("@/modules/auction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/auction")>();
  return {
    ...actual,
    auction: {
      bidders: {
        list: mocks.biddersList,
        get: mocks.biddersGet,
      },
    },
  };
});
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createOpeningSaleAction: mocks.createOpeningSaleAction,
  actSaleAction: mocks.actSaleAction,
  searchBiddersAction: mocks.searchBiddersAction,
}));

import NewOpeningSalePage from "@/app/(app)/app/(guarded)/auction/sales/opening/new/page";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const BOARD: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["board"] };

const BIDDER = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  code: "PTY-2026-0001",
  name: "คุณสมชาย ใจดี",
  phone: "0812345678",
  anonymized: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.biddersList.mockResolvedValue({ rows: [BIDDER], total: 1 });
  mocks.biddersGet.mockResolvedValue(BIDDER);
  mocks.createOpeningSaleAction.mockResolvedValue({ ok: true, id: "99999999-9999-4999-8999-999999999999" });
  mocks.actSaleAction.mockResolvedValue({ ok: true, status: "pending_review" });
  mocks.searchBiddersAction.mockResolvedValue({ ok: true, rows: [BIDDER] });
});

afterEach(cleanup);

describe("NewOpeningSalePage", () => {
  it("blocks viewers without record.create from accessing the form", async () => {
    mocks.requireActor.mockResolvedValue(BOARD);
    render(await NewOpeningSalePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("renders PageHead, BidderSearch combobox, live summary ticket, and submits after confirmation", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await NewOpeningSalePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { level: 1, name: "เพิ่มยอดขายยกมา" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/auction");
    expect(screen.getByText(/ยอดยกมาต้องผ่านผู้ตรวจและผู้อนุมัติ/)).toBeTruthy();

    const user = userEvent.setup();

    // Pick bidder from BidderSearch combobox
    const bidderInput = screen.getByRole("combobox", { name: "ผู้ประมูล" });
    await user.click(bidderInput);
    await user.click(screen.getByRole("option", { name: /คุณสมชาย ใจดี/ }));

    expect(screen.queryByLabelText("วันครบกำหนดชำระ")).toBeNull();

    // Fill amount and opening date
    await user.type(screen.getByLabelText("ยอดค้างยกมา (บาท)"), "25000");
    await user.type(screen.getByLabelText("ยกมา ณ วันที่"), "2026-10-01");
    await user.type(screen.getByLabelText("หมายเหตุ"), "ยกมาจากสมุดเดิม");

    // Live summary shows formatted amount
    expect(screen.getByText("25,000.00 บาท")).toBeTruthy();

    // Submit opens confirmation dialog
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("คุณสมชาย ใจดี");
    expect(dialog.textContent).toContain("25,000.00");

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() =>
      expect(mocks.createOpeningSaleAction).toHaveBeenCalledWith({
        bidderId: BIDDER.id,
        amount: "25000.00",
        asOf: "2026-10-01",
        note: "ยกมาจากสมุดเดิม",
      }),
    );
    expect(mocks.actSaleAction).toHaveBeenCalledWith({
      id: "99999999-9999-4999-8999-999999999999",
      action: "submit",
    });
    expect(mocks.push).toHaveBeenCalledWith("/app/auction/sales/99999999-9999-4999-8999-999999999999");
  });
});
