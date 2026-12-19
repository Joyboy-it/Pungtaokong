// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  partyGet: vi.fn(),
  byBidder: vi.fn(),
  anonymizePartyAction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", () => ({
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({
  requireActor: mocks.requireActor,
}));
vi.mock("@/modules/parties", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/parties")>();
  return {
    ...actual,
    party: {
      ...actual.party,
      get: mocks.partyGet,
    },
  };
});
vi.mock("@/modules/auction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/auction")>();
  return {
    ...actual,
    auction: {
      ...actual.auction,
      receivables: {
        ...actual.auction.receivables,
        byBidder: mocks.byBidder,
      },
    },
  };
});
vi.mock("@/app/(app)/app/(guarded)/parties/actions", () => ({
  anonymizePartyAction: mocks.anonymizePartyAction,
}));

import PartyDetailPage from "@/app/(app)/app/(guarded)/parties/[id]/page";

const PARTY_ID = "96794b48-5880-4328-9df8-aeb29b5db852";
const SALE_ID = "22222222-2222-4222-8222-222222222222";
const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const FINANCE: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["finance_admin"] };

const SAMPLE_PARTY = {
  id: PARTY_ID,
  code: "PTY-2026-0042",
  kind: "company" as const,
  name: "ร้านทองดี",
  phone: "081-234-5678",
  address: "123 ถ.ราชดำเนิน ต.ในเมือง อ.เมือง",
  note: "ติดต่อช่วงบ่าย",
  anonymized: false,
  bidder: true,
  donor: true,
  salesCount: 4,
  donationsCount: 2,
  createdAt: new Date("2026-11-15T05:00:00.000Z"),
};

const SAMPLE_DEBT = {
  saleId: SALE_ID,
  kind: "sale" as const,
  docNumber: "SAL-2026-0018",
  bidderId: PARTY_ID,
  bidderCode: "PTY-2026-0042",
  bidderName: "ร้านทองดี",
  heldOn: "2026-11-01",
  dueOn: "2026-11-15",
  outstanding: "12500.00",
  daysOverdue: 10,
  bucket: "d8_15" as const,
  lastFollowUp: {
    promisedOn: "2026-12-25",
    assignee: "คุณนิด",
    createdAt: new Date("2026-12-10T05:00:00.000Z"),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.partyGet.mockResolvedValue(SAMPLE_PARTY);
  mocks.byBidder.mockResolvedValue({ total: "12500.00", rows: [SAMPLE_DEBT] });
  mocks.anonymizePartyAction.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("PartyDetailPage", () => {
  it("renders profile hero, contact details, quick actions, and open receivables for makers", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await PartyDetailPage({ params: Promise.resolve({ id: PARTY_ID }) }));

    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/parties");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ร้านทองดี");
    expect(screen.getByRole("link", { name: "แก้ไขข้อมูล" }).getAttribute("href")).toBe(`/app/parties/${PARTY_ID}/edit`);

    // Contact details including address and note
    expect(screen.getByRole("link", { name: "081-234-5678" }).getAttribute("href")).toBe("tel:081-234-5678");
    expect(screen.getByText("123 ถ.ราชดำเนิน ต.ในเมือง อ.เมือง")).toBeTruthy();
    expect(screen.getByText("ติดต่อช่วงบ่าย")).toBeTruthy();

    // Quick action pre-selecting this bidder
    expect(screen.getByRole("link", { name: /ขายประมูลให้บุคคลนี้/ }).getAttribute("href")).toBe(`/app/auction/sales/new?bidder=${PARTY_ID}`);

    // Open receivable with aging, follow-up, amount, and quick pay link
    expect(screen.getByRole("link", { name: "SAL-2026-0018" }).getAttribute("href")).toBe(`/app/auction/sales/${SALE_ID}`);
    expect(screen.getByRole("link", { name: "รับชำระเงิน" }).getAttribute("href")).toBe(`/app/auction/sales/${SALE_ID}/pay`);
    expect(screen.getAllByText(/12,500\.00 บาท/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/ติดตามล่าสุด/)).toBeTruthy();

    // Makers cannot see privacy anonymize button
    expect(screen.queryByRole("button", { name: "ลบข้อมูลส่วนตัว" })).toBeNull();
  });

  it("renders a clear empty state when there are no open receivables", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.byBidder.mockResolvedValue({ total: "0.00", rows: [] });
    render(await PartyDetailPage({ params: Promise.resolve({ id: PARTY_ID }) }));

    expect(screen.getByText("บุคคลนี้ไม่มียอดค้างชำระ")).toBeTruthy();
    expect(screen.getByText("0.00 บาท")).toBeTruthy();
  });

  it("offers privacy anonymization to finance_admin through a reason-required confirm dialog", async () => {
    mocks.requireActor.mockResolvedValue(FINANCE);
    render(await PartyDetailPage({ params: Promise.resolve({ id: PARTY_ID }) }));

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ลบข้อมูลส่วนตัว" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ร้านทองดี");
    const confirmBtn = within(dialog).getByRole("button", { name: "ยืนยันลบข้อมูลส่วนตัว" });
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(true);

    await user.type(within(dialog).getByLabelText("เหตุผล"), "เจ้าของข้อมูลขอลบ");
    await user.click(confirmBtn);
    await waitFor(() => expect(mocks.anonymizePartyAction).toHaveBeenCalledWith({ id: PARTY_ID, reason: "เจ้าของข้อมูลขอลบ" }));
  });

  it("shows anonymized notice and hides edit, quick actions, and anonymize controls when already anonymized", async () => {
    mocks.requireActor.mockResolvedValue(FINANCE);
    mocks.partyGet.mockResolvedValue({
      ...SAMPLE_PARTY,
      name: "ผู้ประมูลที่ลบข้อมูลแล้ว",
      phone: null,
      address: null,
      note: null,
      anonymized: true,
    });
    render(await PartyDetailPage({ params: Promise.resolve({ id: PARTY_ID }) }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ผู้ประมูลที่ลบข้อมูลแล้ว");
    expect(screen.getByText(/ลบข้อมูลส่วนตัวของบุคคลนี้แล้ว/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "แก้ไขข้อมูล" })).toBeNull();
    expect(screen.queryByRole("link", { name: /ขายประมูลให้บุคคลนี้/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบข้อมูลส่วนตัว" })).toBeNull();
  });
});
