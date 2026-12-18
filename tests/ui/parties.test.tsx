// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  createPartyAction: vi.fn(),
  updatePartyAction: vi.fn(),
  removePartyAction: vi.fn(),
  anonymizePartyAction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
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
vi.mock("@/app/(app)/app/(guarded)/parties/actions", () => ({
  createPartyAction: mocks.createPartyAction,
  updatePartyAction: mocks.updatePartyAction,
  removePartyAction: mocks.removePartyAction,
  anonymizePartyAction: mocks.anonymizePartyAction,
}));

import { PartyForm } from "@/app/(app)/app/(guarded)/parties/PartyForm";
import PartiesPage from "@/app/(app)/app/(guarded)/parties/page";
import BidderDetailPage from "@/app/(app)/app/(guarded)/parties/[id]/page";
import NewPartyPage from "@/app/(app)/app/(guarded)/parties/new/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { actor, maker } from "../helpers/expenses";
import { auctionWorld, postedSale } from "../helpers/auction";
import type { AuctionWorld } from "../helpers/auction";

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

afterAll(async () => {
  await disconnect();
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.createPartyAction.mockResolvedValue({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
  mocks.updatePartyAction.mockResolvedValue({ ok: true });
  mocks.removePartyAction.mockResolvedValue({ ok: true });
  mocks.anonymizePartyAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

async function renderAs(viewer: Actor, show: (w: AuctionWorld, tx: Tx) => Promise<React.ReactElement> | React.ReactElement) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    render(await show(w, tx));
  });
}

const FINANCE = actor(["finance_admin"]);

describe("PartyForm", () => {
  it("requires a name, shows the error beside the field and in the summary, and does not call the server", async () => {
    const user = userEvent.setup();
    render(<PartyForm />);
    await user.click(screen.getByRole("button", { name: "บันทึกบุคคลภายนอก" }));
    expect(screen.getAllByText("กรุณากรอกชื่อหรือชื่อร้าน")).toHaveLength(2);
    expect(mocks.createPartyAction).not.toHaveBeenCalled();
  });

  it("creates a company and goes to its page", async () => {
    const user = userEvent.setup();
    render(<PartyForm />);
    await user.click(screen.getByRole("radio", { name: /บริษัทหรือร้านค้า/ }));
    await user.type(screen.getByLabelText("ชื่อหรือบริษัท/ร้านค้า"), "ร้านทองดี");
    await user.type(screen.getByLabelText("เบอร์โทรศัพท์"), "0812345678");
    await user.click(screen.getByRole("button", { name: "บันทึกบุคคลภายนอก" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app/parties/11111111-1111-4111-8111-111111111111"));
    expect(mocks.createPartyAction).toHaveBeenCalledWith({ kind: "company", name: "ร้านทองดี", phone: "0812345678" });
  });

  it("returns to the page that sent the user here, carrying the new person", async () => {
    const user = userEvent.setup();
    render(<PartyForm returnTo="/app/auction/sales/new?event=abc" />);
    await user.type(screen.getByLabelText("ชื่อหรือบริษัท/ร้านค้า"), "คุณใหม่");
    await user.click(screen.getByRole("button", { name: "บันทึกบุคคลภายนอก" }));
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/app/auction/sales/new?event=abc&bidder=11111111-1111-4111-8111-111111111111"),
    );
  });
});

describe("auction bidder pages", () => {
  it("searches by name, code and phone and shows each bidder with its code", async () => {
    let code = "";
    await renderAs(maker(), async (w, tx) => {
      code = (await auction.bidders.get(tx, maker(), w.bidderId)).code;
      return PartiesPage({ searchParams: Promise.resolve({}) });
    });
    const row = screen.getByRole("link", { name: /คุณสมชาย ใจดี/ });
    expect(row.textContent).toContain(code);
    expect(row.getAttribute("href")).toMatch(/^\/app\/parties\/[0-9a-f-]{36}$/);
    expect(screen.getByRole("search")).toBeTruthy();
    cleanup();

    for (const q of ["สมชาย", code, "0812345678"]) {
      await renderAs(maker(), () => PartiesPage({ searchParams: Promise.resolve({ q }) }));
      expect(screen.getByRole("link", { name: /คุณสมชาย ใจดี/ }), q).toBeTruthy();
      cleanup();
    }
    await renderAs(maker(), () => PartiesPage({ searchParams: Promise.resolve({ q: "ไม่มีชื่อนี้แน่นอน" }) }));
    expect(screen.getByText(/ไม่พบบุคคลภายนอกที่ตรงกับคำค้น/)).toBeTruthy();
  });

  it("shows the no-permission banner and reads nothing for someone without income permission", async () => {
    mocks.requireActor.mockResolvedValue(actor(["system_admin"]));
    render(await PartiesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("shows the bidder's outstanding total and open debts on its page, with a back button", async () => {
    await renderAs(actor(["maker", "checker"]), async (w, tx) => {
      await postedSale(tx, w, "12500.00");
      return BidderDetailPage({ params: Promise.resolve({ id: w.bidderId }) });
    });
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/parties");
    expect(screen.getAllByText(/12,500\.00 บาท/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("link", { name: "แก้ไขข้อมูล" })).toBeTruthy();
  });

  it("offers 'ลบข้อมูลส่วนตัว' only to finance admins, through a confirm dialog that names the bidder and demands a reason", async () => {
    await renderAs(maker(), (w) => BidderDetailPage({ params: Promise.resolve({ id: w.bidderId }) }));
    expect(screen.queryByRole("button", { name: "ลบข้อมูลส่วนตัว" })).toBeNull();
    cleanup();

    let bidderId = "";
    await renderAs(FINANCE, (w) => {
      bidderId = w.bidderId;
      return BidderDetailPage({ params: Promise.resolve({ id: w.bidderId }) });
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ลบข้อมูลส่วนตัว" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("คุณสมชาย ใจดี");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันลบข้อมูลส่วนตัว" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ผู้ประมูลขอให้ลบข้อมูล");
    await user.click(confirm);
    await waitFor(() => expect(mocks.anonymizePartyAction).toHaveBeenCalledWith({ id: bidderId, reason: "ผู้ประมูลขอให้ลบข้อมูล" }));
  });

  it("hides the edit and anonymize buttons once a bidder is anonymized, and says so", async () => {
    await renderAs(FINANCE, async (w, tx) => {
      await auction.bidders.anonymize(tx, FINANCE, w.bidderId, "ขอลบข้อมูล");
      return BidderDetailPage({ params: Promise.resolve({ id: w.bidderId }) });
    });
    expect(screen.getByText(/ลบข้อมูลส่วนตัวของบุคคลนี้แล้ว/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ลบข้อมูลส่วนตัว" })).toBeNull();
    expect(screen.queryByRole("link", { name: "แก้ไขข้อมูล" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ผู้ประมูลที่ลบข้อมูลแล้ว");
  });

  it("only returns to pages inside the income area after adding a bidder", async () => {
    mocks.requireActor.mockResolvedValue(maker());
    render(await NewPartyPage({ searchParams: Promise.resolve({ return: "https://evil.example/x" }) }));
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/parties");
    cleanup();
    render(await NewPartyPage({ searchParams: Promise.resolve({ return: "/app/auction/sales/new?event=abc" }) }));
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/auction/sales/new?event=abc");
  });

  it("blocks the new-bidder page for non-makers", async () => {
    mocks.requireActor.mockResolvedValue(actor(["checker"]));
    render(await NewPartyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
  });
});
