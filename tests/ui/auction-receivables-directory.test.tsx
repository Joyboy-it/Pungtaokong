// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import type { AgingBucket, ReceivableRow } from "@/modules/auction";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  receivablesList: vi.fn(),
  bidderGet: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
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
      receivables: {
        list: mocks.receivablesList,
      },
      bidders: {
        get: mocks.bidderGet,
      },
    },
  };
});

import ReceivablesPage from "@/app/(app)/app/(guarded)/auction/receivables/page";
import { receivablesHref } from "@/app/(app)/app/(guarded)/auction/receivables/href";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const BOARD: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["board"] };
const ADMIN: Actor = { id: "00000000-0000-4000-8000-000000000003", roles: ["system_admin"] };

const TOTALS: Record<AgingBucket, string> = {
  not_due: "12000.00",
  d1_7: "32000.00",
  d8_15: "0.00",
  d16_30: "0.00",
  d31_60: "0.00",
  over_60: "75000.00",
};

const COUNTS: Record<AgingBucket, number> = {
  not_due: 1,
  d1_7: 1,
  d8_15: 0,
  d16_30: 0,
  d31_60: 0,
  over_60: 1,
};

const ROWS: ReceivableRow[] = [
  {
    saleId: "11111111-1111-4111-8111-111111111111",
    kind: "opening",
    docNumber: "OPN-2026-0001",
    bidderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    bidderCode: "PTY-2026-0001",
    bidderName: "คุณธนพล ศิริวัฒนา",
    heldOn: null,
    dueOn: "2026-10-01",
    outstanding: "75000.00",
    daysOverdue: 78,
    bucket: "over_60",
    lastFollowUp: {
      assignee: "คุณสมหญิง",
      promisedOn: "2026-12-13",
      createdAt: new Date("2026-12-10T00:00:00Z"),
    },
  },
  {
    saleId: "22222222-2222-4222-8222-222222222222",
    kind: "sale",
    docNumber: "SAL-2026-0002",
    bidderId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    bidderCode: "PTY-2026-0002",
    bidderName: "ร้านทองดีเยาวราช",
    heldOn: "2026-12-01",
    dueOn: "2026-12-15",
    outstanding: "32000.00",
    daysOverdue: 3,
    bucket: "d1_7",
    lastFollowUp: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.receivablesList.mockResolvedValue({
    rows: ROWS,
    totals: TOTALS,
    total: "119000.00",
    counts: COUNTS,
    totalCount: 3,
    followedCount: 1,
    bidderCount: 3,
  });
  mocks.bidderGet.mockResolvedValue({ name: "คุณธนพล ศิริวัฒนา" });
});

afterEach(cleanup);

describe("receivablesHref", () => {
  it("omits empty defaults and keeps active query filters", () => {
    expect(receivablesHref({})).toBe("/app/auction/receivables");
    expect(receivablesHref({ bucket: "d1_7", q: "ทองดี", followUp: "none" })).toBe(
      "/app/auction/receivables?bucket=d1_7&q=%E0%B8%97%E0%B8%AD%E0%B8%87%E0%B8%94%E0%B8%B5&followUp=none",
    );
  });
});

describe("ReceivablesPage directory", () => {
  it("blocks unauthorized users without hitting the database", async () => {
    mocks.requireActor.mockResolvedValue(ADMIN);
    render(await ReceivablesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("renders KPI cards, 7 aging filter cards, search toolbar, and table with expected 6 column headers", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await ReceivablesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { level: 1, name: "ลูกหนี้ค้างชำระ" })).toBeTruthy();
    expect(screen.getByText("ยอดค้างรวม 119,000.00 บาท")).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: "กรองตามอายุหนี้" });
    expect(within(nav).getAllByRole("link")).toHaveLength(7);
    expect(within(nav).getByRole("link", { name: /^ทั้งหมด 119,000\.00 บาท/ }).getAttribute("aria-current")).toBe("true");
    expect(within(nav).getByRole("link", { name: /^เกินกำหนดมากกว่า 60 วัน 75,000\.00 บาท/ })).toBeTruthy();

    expect(screen.getByRole("search")).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "ผู้ประมูล",
      "วันที่ประมูล",
      "ครบกำหนด",
      "อายุหนี้",
      "ยอดค้าง",
      "ติดตามล่าสุด",
    ]);

    const rows = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole("link", { name: "คุณธนพล ศิริวัฒนา" }).getAttribute("href")).toBe(
      "/app/auction/sales/11111111-1111-4111-8111-111111111111",
    );
    expect(within(rows[0]).getAllByRole("cell")[4].textContent).toBe("75,000.00 บาท");
    expect(within(rows[0]).getByRole("link", { name: "รับชำระ" }).getAttribute("href")).toBe(
      "/app/auction/sales/11111111-1111-4111-8111-111111111111/pay",
    );
    expect(rows[1].textContent).toContain("ยังไม่เคยติดตาม");
  });

  it("hides payment links for board viewers without record.create", async () => {
    mocks.requireActor.mockResolvedValue(BOARD);
    render(await ReceivablesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole("link", { name: "รับชำระ" })).toBeNull();
  });

  it("passes parsed query filters (bucket, q, followUp) and renders filtered empty state", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.receivablesList.mockResolvedValue({
      rows: [],
      totals: TOTALS,
      total: "119000.00",
      counts: COUNTS,
      totalCount: 3,
      followedCount: 1,
      bidderCount: 3,
    });
    render(
      await ReceivablesPage({
        searchParams: Promise.resolve({ bucket: "d16_30", q: "ไม่มี", followUp: "none" }),
      }),
    );

    expect(mocks.receivablesList).toHaveBeenCalledWith(expect.anything(), MAKER, {
      bucket: "d16_30",
      q: "ไม่มี",
      followUp: "none",
    });
    expect(screen.getByText("ไม่มีลูกหนี้ตามตัวกรองนี้")).toBeTruthy();
  });
});
