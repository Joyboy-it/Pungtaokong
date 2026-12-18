// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import type { ReceivableRow, SaleRow, SaleSummary } from "@/modules/auction";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  salesList: vi.fn(),
  salesSummary: vi.fn(),
  receivablesList: vi.fn(),
  productsList: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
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
vi.mock("@/modules/auction", () => ({
  auction: {
    sales: {
      list: mocks.salesList,
      summary: mocks.salesSummary,
    },
    receivables: {
      list: mocks.receivablesList,
    },
    products: {
      list: mocks.productsList,
    },
  },
}));

import AuctionHomePage from "@/app/(app)/app/(guarded)/auction/page";
import { auctionHref } from "@/app/(app)/app/(guarded)/auction/href";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const BOARD: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["board"] };
const ADMIN: Actor = { id: "00000000-0000-4000-8000-000000000003", roles: ["system_admin"] };

const SUMMARY: SaleSummary = {
  all: 3,
  draft: 1,
  pending: 1,
  posted: 1,
  cash: 1,
  installment: 1,
  opening: 1,
  postedTotal: "15000.00",
};

const ROWS: SaleRow[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "sale",
    docNumber: "SAL-2026-0001",
    makerId: MAKER.id,
    makerName: "เจ้าหน้าที่ ก",
    heldOn: "2026-12-01",
    bidderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    bidderCode: "PTY-2026-0001",
    bidderName: "คุณสมชาย ใจดี",
    dueOn: "2026-12-15",
    total: "15000.00",
    itemCount: 2,
    settlement: "installment",
    seasonKey: "2026-12",
    status: "posted",
    round: 1,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    postedAt: new Date("2026-12-01T01:00:00Z"),
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    kind: "sale",
    docNumber: null,
    makerId: MAKER.id,
    makerName: "เจ้าหน้าที่ ก",
    heldOn: "2026-12-10",
    bidderId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    bidderCode: "PTY-2026-0002",
    bidderName: "ร้านทองดี",
    dueOn: "2026-12-24",
    total: "5000.00",
    itemCount: 1,
    settlement: "cash",
    seasonKey: "2026-12",
    status: "draft",
    round: 1,
    createdAt: new Date("2026-12-10T00:00:00Z"),
    postedAt: null,
  },
];

const RECEIVABLES: { rows: ReceivableRow[]; totals: Record<string, string>; total: string } = {
  rows: [
    {
      saleId: "11111111-1111-4111-8111-111111111111",
      kind: "sale",
      docNumber: "SAL-2026-0001",
      bidderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      bidderCode: "PTY-2026-0001",
      bidderName: "คุณสมชาย ใจดี",
      heldOn: "2026-12-01",
      dueOn: "2026-12-15",
      outstanding: "10000.00",
      daysOverdue: 3,
      bucket: "d1_7",
      lastFollowUp: null,
    },
  ],
  totals: { not_due: "0.00", d1_7: "10000.00", d8_15: "0.00", d16_30: "0.00", d31_60: "0.00", over_60: "0.00" },
  total: "10000.00",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.salesList.mockResolvedValue({ rows: ROWS, total: ROWS.length });
  mocks.salesSummary.mockResolvedValue(SUMMARY);
  mocks.receivablesList.mockResolvedValue(RECEIVABLES);
  mocks.productsList.mockResolvedValue({ rows: [], total: 12, counts: { all: 12, active: 10, inactive: 2 } });
});

afterEach(cleanup);

describe("auctionHref", () => {
  it("omits defaults and keeps active query filters", () => {
    expect(auctionHref({})).toBe("/app/auction");
    expect(auctionHref({ sort: "newest", page: 1 })).toBe("/app/auction");
    expect(auctionHref({ q: "สมชาย", type: "cash", status: "posted", sort: "total_desc", page: 2 })).toBe(
      "/app/auction?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&type=cash&status=posted&sort=total_desc&page=2",
    );
  });
});

describe("AuctionHomePage directory", () => {
  it("blocks unauthorized users without hitting the database", async () => {
    mocks.requireActor.mockResolvedValue(ADMIN);
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("renders KPI cards, shortcuts, search toolbar, and sales rows for a maker", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { level: 1, name: "ประมูล" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "ยอดขายล่าสุด" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app");
    expect(screen.getByRole("link", { name: "ขายประมูล" }).getAttribute("href")).toBe("/app/auction/sales/new");
    expect(screen.getByRole("link", { name: /ลูกหนี้ค้างชำระ/ }).getAttribute("href")).toBe("/app/auction/receivables");
    expect(screen.getByRole("link", { name: /สินค้า/ }).getAttribute("href")).toBe("/app/auction/products");
    expect(screen.getByRole("link", { name: /ยอดขายยกมา/ }).getAttribute("href")).toBe("/app/auction/sales/opening/new");
    expect(screen.queryByRole("link", { name: /รายงานการขาย/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /บุคคลภายนอก/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^บริจาค/ })).toBeNull();

    expect(screen.getByRole("search")).toBeTruthy();

    const postedLink = screen.getByRole("link", { name: /คุณสมชาย ใจดี/ });
    expect(postedLink.getAttribute("href")).toBe("/app/auction/sales/11111111-1111-4111-8111-111111111111");
    expect(postedLink.textContent).toContain("SAL-2026-0001");
    expect(postedLink.textContent).toContain("PTY-2026-0001");
    expect(screen.getByText("เกิน 3 วัน")).toBeTruthy();
    expect(screen.getByText("ค้าง 10,000.00 บาท")).toBeTruthy();
    expect(screen.getByRole("link", { name: "รับชำระ" }).getAttribute("href")).toBe(
      "/app/auction/sales/11111111-1111-4111-8111-111111111111/pay",
    );

    const draftLink = screen.getByRole("link", { name: /ร้านทองดี/ });
    expect(draftLink.getAttribute("href")).toBe("/app/auction/sales/22222222-2222-4222-8222-222222222222/edit");
    expect(screen.getByRole("link", { name: "แก้ไข" }).getAttribute("href")).toBe(
      "/app/auction/sales/22222222-2222-4222-8222-222222222222/edit",
    );
  });

  it("shows report shortcut and hides recording actions for board viewers", async () => {
    mocks.requireActor.mockResolvedValue(BOARD);
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("link", { name: /รายงานการขาย/ }).getAttribute("href")).toBe("/app/auction/reports");
    expect(screen.queryByRole("link", { name: "ขายประมูล" })).toBeNull();
    expect(screen.queryByRole("link", { name: /ยอดขายยกมา/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "รับชำระ" })).toBeNull();
    expect(screen.queryByRole("link", { name: "แก้ไข" })).toBeNull();
  });

  it("shows empty message when there are no sales yet", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.salesList.mockResolvedValue({ rows: [], total: 0 });
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/ยังไม่มียอดขาย/)).toBeTruthy();
  });

  it("passes parsed query filters and shows empty search message when nothing matches", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.salesList.mockResolvedValue({ rows: [], total: 0 });
    render(
      await AuctionHomePage({
        searchParams: Promise.resolve({ q: "ไม่มี", type: "cash", status: "posted", sort: "total_desc", page: "2" }),
      }),
    );

    expect(mocks.salesList).toHaveBeenCalledWith(expect.anything(), MAKER, {
      page: 2,
      pageSize: 20,
      q: "ไม่มี",
      type: "cash",
      status: "posted",
      sort: "total_desc",
    });
    expect(screen.getByText(/ไม่พบยอดขายที่ตรงกับคำค้น/)).toBeTruthy();
  });

  it("navigates when changing status or sort dropdowns", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await AuctionHomePage({ searchParams: Promise.resolve({ q: "สมชาย" }) }));

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("กรองตามสถานะ"), "posted");
    expect(mocks.push).toHaveBeenCalledWith("/app/auction?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&status=posted");

    await user.selectOptions(screen.getByLabelText("เรียงลำดับ"), "total_desc");
    expect(mocks.push).toHaveBeenCalledWith("/app/auction?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&sort=total_desc");
  });
});
