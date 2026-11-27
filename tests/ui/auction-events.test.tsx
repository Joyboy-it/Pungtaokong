// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  createEventAction: vi.fn(),
  updateEventAction: vi.fn(),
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
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createEventAction: mocks.createEventAction,
  updateEventAction: mocks.updateEventAction,
}));

import AuctionHomePage from "@/app/(app)/app/(guarded)/auction/page";
import { EventForm } from "@/app/(app)/app/(guarded)/auction/EventForm";
import EditEventPage from "@/app/(app)/app/(guarded)/auction/events/[id]/edit/page";
import EventDetailPage from "@/app/(app)/app/(guarded)/auction/events/[id]/page";
import NewEventPage from "@/app/(app)/app/(guarded)/auction/events/new/page";
import { prisma } from "@/lib/db";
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
  mocks.createEventAction.mockResolvedValue({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
  mocks.updateEventAction.mockResolvedValue({ ok: true });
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

describe("EventForm", () => {
  it("labels every field and, when left empty, shows an error beside each field and a summary on top without calling the server", async () => {
    const user = userEvent.setup();
    render(<EventForm />);
    for (const label of ["ชื่อรอบประมูล", "วันที่ประมูล", "สถานที่", "ผู้รับผิดชอบ", "หมายเหตุ"]) {
      expect(screen.getByLabelText(label), label).toBeTruthy();
    }
    await user.click(screen.getByRole("button", { name: "บันทึกรอบประมูล" }));

    expect(screen.getByRole("alert").textContent).toContain("กรุณาแก้ 2 ข้อก่อนบันทึก");
    expect(screen.getAllByText("กรุณากรอกชื่อรอบประมูล")).toHaveLength(2);
    expect(screen.getAllByText("กรุณาเลือกวันที่ประมูล")).toHaveLength(2);
    expect(mocks.createEventAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
  });

  it("sends the trimmed values and opens the new event page", async () => {
    const user = userEvent.setup();
    render(<EventForm />);
    await user.type(screen.getByLabelText("ชื่อรอบประมูล"), "  ประมูลปีใหม่  ");
    await user.type(screen.getByLabelText("วันที่ประมูล"), "2026-11-20");
    await user.type(screen.getByLabelText("สถานที่"), "ศาลาวัด");
    await user.click(screen.getByRole("button", { name: "บันทึกรอบประมูล" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app/auction/events/11111111-1111-4111-8111-111111111111"));
    expect(mocks.createEventAction).toHaveBeenCalledWith(expect.objectContaining({ name: "ประมูลปีใหม่", heldOn: "2026-11-20", place: "ศาลาวัด" }));
  });

  it("keeps what was typed and shows the server's Thai message when saving fails", async () => {
    mocks.createEventAction.mockResolvedValue({ ok: false, message: "วันที่ต้องไม่เป็นวันในอนาคต" });
    const user = userEvent.setup();
    render(<EventForm />);
    await user.type(screen.getByLabelText("ชื่อรอบประมูล"), "ประมูลทดสอบ");
    await user.type(screen.getByLabelText("วันที่ประมูล"), "2026-11-20");
    await user.click(screen.getByRole("button", { name: "บันทึกรอบประมูล" }));

    expect((await screen.findByRole("alert")).textContent).toContain("วันที่ต้องไม่เป็นวันในอนาคต");
    expect((screen.getByLabelText("ชื่อรอบประมูล") as HTMLInputElement).value).toBe("ประมูลทดสอบ");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("explains instead of offering the date when the event is locked, and never sends the date", async () => {
    const user = userEvent.setup();
    render(<EventForm event={{ id: "e1", name: "รอบเดิม", heldOn: "2026-11-01", place: null, responsible: null, note: null }} dateLocked />);
    expect(screen.queryByLabelText("วันที่ประมูล")).toBeNull();
    expect(screen.getByText(/แก้วันที่ประมูลไม่ได้/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "บันทึกการแก้ไข" }));
    await waitFor(() => expect(mocks.updateEventAction).toHaveBeenCalled());
    expect(mocks.updateEventAction.mock.calls[0]?.[0]).not.toHaveProperty("heldOn");
  });
});

describe("auction event pages", () => {
  it("tells someone without income permission that they may not view, and hides the pages' data", async () => {
    mocks.requireActor.mockResolvedValue(actor(["system_admin"]));
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("lists events with the shortcuts for a maker and offers 'เพิ่มรอบประมูล'", async () => {
    await renderAs(maker(), async (w, tx) => {
      await postedSale(tx, w);
      return AuctionHomePage({ searchParams: Promise.resolve({}) });
    });
    expect(screen.getByRole("link", { name: /ประมูลทดสอบ/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ลูกหนี้ค้างชำระ/ }).getAttribute("href")).toBe("/app/auction/receivables");
    expect(screen.getByRole("link", { name: /เช็คที่รอเรียกเก็บ/ }).getAttribute("href")).toBe("/app/auction/cheques");
    expect(screen.getByRole("link", { name: /ผู้ประมูล/ }).getAttribute("href")).toBe("/app/auction/bidders");
    expect(screen.getByRole("link", { name: "เพิ่มรอบประมูล" })).toBeTruthy();
  });

  it("shows the event summary and its sales, with a back button and 'เพิ่มยอดขาย' for makers", async () => {
    let eventId = "";
    await renderAs(maker(), async (w) => {
      eventId = w.eventId;
      return EventDetailPage({ params: Promise.resolve({ id: w.eventId }), searchParams: Promise.resolve({}) });
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ประมูลทดสอบ");
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app/auction");
    expect(screen.getByRole("link", { name: "เพิ่มยอดขาย" }).getAttribute("href")).toBe(`/app/auction/sales/new?event=${eventId}`);
    expect(screen.getByText("ยังไม่มียอดขายในรอบนี้")).toBeTruthy();
  });

  it("does not offer the add-sale and edit buttons to someone who only reads", async () => {
    await renderAs(actor(["board"]), (w) =>
      EventDetailPage({ params: Promise.resolve({ id: w.eventId }), searchParams: Promise.resolve({}) }),
    );
    expect(screen.queryByRole("link", { name: "เพิ่มยอดขาย" })).toBeNull();
    expect(screen.queryByRole("link", { name: "แก้ไขรอบประมูล" })).toBeNull();
  });

  it("answers 404 for an id that is not a UUID and for an event that does not exist", async () => {
    mocks.requireActor.mockResolvedValue(maker());
    await expect(EventDetailPage({ params: Promise.resolve({ id: "x" }), searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    await withRollback(async (tx) => {
      mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      await expect(
        EventDetailPage({ params: Promise.resolve({ id: "22222222-2222-4222-8222-222222222222" }), searchParams: Promise.resolve({}) }),
      ).rejects.toThrow("NOT_FOUND");
    });
  });

  it("blocks the new and edit pages for non-makers", async () => {
    mocks.requireActor.mockResolvedValue(actor(["checker"]));
    render(await NewEventPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    cleanup();
    await renderAs(actor(["checker"]), async (w) => EditEventPage({ params: Promise.resolve({ id: w.eventId }) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(screen.getByRole("link", { name: "ย้อนกลับ" })).toBeTruthy();
  });
});