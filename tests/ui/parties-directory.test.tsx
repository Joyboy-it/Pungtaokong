// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import type { PartyCounts, PartyRow } from "@/modules/parties";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  list: vi.fn(),
  summary: vi.fn(),
  createPartyAction: vi.fn(),
  removePartyAction: vi.fn(),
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
vi.mock("@/modules/parties", () => ({
  party: {
    list: mocks.list,
    summary: mocks.summary,
  },
}));
vi.mock("@/app/(app)/app/(guarded)/parties/actions", () => ({
  createPartyAction: mocks.createPartyAction,
  removePartyAction: mocks.removePartyAction,
}));

import PartiesPage from "@/app/(app)/app/(guarded)/parties/page";
import { partiesHref } from "@/app/(app)/app/(guarded)/parties/href";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const CHECKER: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["checker"] };
const ADMIN: Actor = { id: "00000000-0000-4000-8000-000000000003", roles: ["system_admin"] };

const COUNTS: PartyCounts = { all: 3, person: 2, company: 1, bidder: 1, donor: 1, unused: 1 };

const ROWS: PartyRow[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    code: "PTY-2026-0001",
    kind: "person",
    name: "คุณสมชาย ใจดี",
    phone: "0812345678",
    address: "123 ถ.เจริญกรุง",
    note: "ลูกค้าประจำ",
    anonymized: false,
    bidder: true,
    donor: true,
    salesCount: 2,
    donationsCount: 3,
    createdAt: new Date("2026-12-01T00:00:00Z"),
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    code: "PTY-2026-0002",
    kind: "company",
    name: "ร้านทองดี",
    phone: null,
    address: null,
    note: null,
    anonymized: false,
    bidder: false,
    donor: false,
    salesCount: 0,
    donationsCount: 0,
    createdAt: new Date("2026-12-02T00:00:00Z"),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.list.mockResolvedValue({ rows: ROWS, total: ROWS.length });
  mocks.summary.mockResolvedValue(COUNTS);
  mocks.createPartyAction.mockResolvedValue({ ok: true, id: "33333333-3333-4333-8333-333333333333" });
  mocks.removePartyAction.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("partiesHref", () => {
  it("omits defaults and keeps active query filters", () => {
    expect(partiesHref({})).toBe("/app/parties");
    expect(partiesHref({ sort: "newest", page: 1 })).toBe("/app/parties");
    expect(partiesHref({ q: "สมชาย", kind: "company", role: "bidder", sort: "name", page: 2 })).toBe(
      "/app/parties?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&kind=company&role=bidder&sort=name&page=2",
    );
  });
});

describe("PartiesPage directory", () => {
  it("blocks unauthorized users without hitting the database", async () => {
    mocks.requireActor.mockResolvedValue(ADMIN);
    render(await PartiesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("renders KPI cards, search toolbar, rows with contact details, and delete button only for unused parties", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await PartiesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("search")).toBeTruthy();
    const rowLink = screen.getByRole("link", { name: /คุณสมชาย ใจดี/ });
    expect(rowLink.textContent).toContain("PTY-2026-0001");
    expect(rowLink.getAttribute("href")).toBe("/app/parties/11111111-1111-4111-8111-111111111111");
    expect(screen.getByText("0812345678")).toBeTruthy();
    expect(screen.getByText("123 ถ.เจริญกรุง")).toBeTruthy();
    expect(screen.getByText("ลูกค้าประจำ")).toBeTruthy();

    // Only unused party (ร้านทองดี) gets a delete button
    const deleteButtons = screen.getAllByRole("button", { name: "ลบ" });
    expect(deleteButtons).toHaveLength(1);

    const user = userEvent.setup();
    await user.click(deleteButtons[0]);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ร้านทองดี");
    expect(dialog.textContent).toContain("PTY-2026-0002");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันลบ" }));
    await waitFor(() => expect(mocks.removePartyAction).toHaveBeenCalledWith({ id: "22222222-2222-4222-8222-222222222222" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("hides create, edit, and delete controls for viewers without record.create", async () => {
    mocks.requireActor.mockResolvedValue(CHECKER);
    render(await PartiesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("button", { name: "เพิ่มบุคคลภายนอก" })).toBeNull();
    expect(screen.queryByRole("link", { name: "แก้ไข" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบ" })).toBeNull();
  });

  it("opens an inline popup when clicking 'เพิ่มบุคคลภายนอก', validates, creates, closes, and refreshes without navigating", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await PartiesPage({ searchParams: Promise.resolve({}) }));

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "เพิ่มบุคคลภายนอก" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    await user.click(within(dialog).getByRole("button", { name: "บันทึกบุคคลภายนอก" }));
    expect(within(dialog).getByText("กรุณากรอกชื่อหรือชื่อร้าน")).toBeTruthy();
    expect(mocks.createPartyAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("radio", { name: "บริษัทหรือร้านค้า" }));
    await user.type(within(dialog).getByLabelText(/ชื่อหรือบริษัท\/ร้านค้า/), "ร้านใหม่จำกัด");
    await user.type(within(dialog).getByLabelText("เบอร์โทรศัพท์"), "0899999999");
    await user.type(within(dialog).getByLabelText("ที่อยู่"), "99 ถ.สุขุมวิท");
    await user.type(within(dialog).getByLabelText("หมายเหตุ"), "ผู้สนับสนุนใหม่");
    await user.click(within(dialog).getByRole("button", { name: "บันทึกบุคคลภายนอก" }));

    await waitFor(() =>
      expect(mocks.createPartyAction).toHaveBeenCalledWith({
        kind: "company",
        name: "ร้านใหม่จำกัด",
        phone: "0899999999",
        address: "99 ถ.สุขุมวิท",
        note: "ผู้สนับสนุนใหม่",
      }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("passes parsed filters and shows empty search message when nothing matches", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.list.mockResolvedValue({ rows: [], total: 0 });
    render(await PartiesPage({ searchParams: Promise.resolve({ q: "ไม่มี", kind: "company", role: "donor", sort: "name", page: "2" }) }));

    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), MAKER, {
      page: 2,
      pageSize: 20,
      q: "ไม่มี",
      kind: "company",
      role: "donor",
      sort: "name",
    });
    expect(screen.getByText(/ไม่พบบุคคลภายนอกที่ตรงกับคำค้น/)).toBeTruthy();
  });

  it("navigates when changing role or sort dropdowns", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await PartiesPage({ searchParams: Promise.resolve({ q: "สมชาย" }) }));

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("กรองตามบทบาท"), "bidder");
    expect(mocks.push).toHaveBeenCalledWith("/app/parties?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&role=bidder");

    await user.selectOptions(screen.getByLabelText("เรียงลำดับ"), "code");
    expect(mocks.push).toHaveBeenCalledWith("/app/parties?q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&sort=code");
  });
});
