// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  createOpeningDraftAction: vi.fn(),
  saveOpeningDraftAction: vi.fn(),
  actOnOpeningAction: vi.fn(),
  requestOpeningReversalAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
}));
vi.mock("@/app/(app)/app/(guarded)/treasury/opening/actions", () => ({
  createOpeningDraftAction: mocks.createOpeningDraftAction,
  saveOpeningDraftAction: mocks.saveOpeningDraftAction,
  actOnOpeningAction: mocks.actOnOpeningAction,
  requestOpeningReversalAction: mocks.requestOpeningReversalAction,
}));

import { OpeningActions } from "@/app/(app)/app/(guarded)/treasury/opening/OpeningActions";
import { OpeningWizard } from "@/app/(app)/app/(guarded)/treasury/opening/OpeningWizard";
import { openingActionSpecs } from "@/app/(app)/app/(guarded)/treasury/opening/specs";
import { bangkokDate } from "@/lib/time";
import type { Actor } from "@/modules/identity";

const DRAFT_ID = "11111111-1111-4111-8111-111111111111";
const ACCOUNTS = [
  { id: "a1", name: "ออมทรัพย์ A" },
  { id: "a2", name: "เงินสดย่อย" },
];
const PURPOSES = [
  { id: "p1", name: "ทุนการศึกษา" },
  { id: "p2", name: "ค่าอาหาร" },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createOpeningDraftAction.mockResolvedValue({ ok: true, id: DRAFT_ID });
  mocks.saveOpeningDraftAction.mockResolvedValue({ ok: true });
  mocks.actOnOpeningAction.mockResolvedValue({ ok: true, status: "pending_review" });
  mocks.requestOpeningReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

async function toStep2(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("บัญชีเงิน"), "a1");
  await user.click(screen.getByRole("button", { name: "วันนี้" }));
  await user.click(screen.getByRole("button", { name: "ถัดไป" }));
  await screen.findByText("ขั้นที่ 2 จาก 3");
}

describe("OpeningWizard", () => {
  it("step 1 requires an account and a date, shows both errors and focuses the first invalid field", async () => {
    const user = userEvent.setup();
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    expect(screen.getByText("ขั้นที่ 1 จาก 3")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("กรุณาเลือกบัญชีเงิน")).toBeTruthy();
    expect(screen.getByText("กรุณาเลือกวันที่ของยอดยกมา")).toBeTruthy();
    expect(mocks.createOpeningDraftAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("บัญชีเงิน")));
  });

  it("rejects a future date without calling the server", async () => {
    const user = userEvent.setup();
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    await user.selectOptions(screen.getByLabelText("บัญชีเงิน"), "a1");
    const future = new Date(Date.now() + 3 * 86_400_000);
    const day = bangkokDate(future);
    await user.type(screen.getByLabelText("ยอดยกมา ณ วันที่"), day);
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("วันที่ต้องไม่เป็นวันในอนาคต")).toBeTruthy();
    expect(mocks.createOpeningDraftAction).not.toHaveBeenCalled();
  });

  it("creates the draft, saves the date, moves on and shows 'บันทึกร่างแล้ว'", async () => {
    const user = userEvent.setup();
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    await toStep2(user);
    expect(mocks.createOpeningDraftAction).toHaveBeenCalledWith({ financialAccountId: "a1" });
    expect(mocks.saveOpeningDraftAction).toHaveBeenCalledWith({ id: DRAFT_ID, asOf: bangkokDate(new Date()) });
    expect(screen.getByText("บันทึกร่างแล้ว")).toBeTruthy();
    expect(screen.getByLabelText("เงินทั่วไป")).toBeTruthy();
    expect(screen.getByLabelText("ทุนการศึกษา")).toBeTruthy();
  });

  it("stays on step 1 and keeps a persistent message when the server refuses", async () => {
    const user = userEvent.setup();
    mocks.createOpeningDraftAction.mockResolvedValueOnce({ ok: false, message: "บัญชีนี้มียอดยกมาอยู่แล้ว" });
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    await user.selectOptions(screen.getByLabelText("บัญชีเงิน"), "a1");
    await user.click(screen.getByRole("button", { name: "เมื่อวาน" }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect((await screen.findByRole("alert")).textContent).toContain("บัญชีนี้มียอดยกมาอยู่แล้ว");
    expect(screen.getByText("ขั้นที่ 1 จาก 3")).toBeTruthy();
    expect(screen.queryByText("บันทึกร่างแล้ว")).toBeNull();
  });

  it("step 2 needs at least one amount and flags a malformed amount", async () => {
    const user = userEvent.setup();
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    await toStep2(user);
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("กรุณากรอกยอดอย่างน้อย 1 รายการ")).toBeTruthy();
    expect(mocks.saveOpeningDraftAction).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText("ทุนการศึกษา"), "12ab");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText(/จำนวนเงินไม่ถูกต้อง/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ทุนการศึกษา")));
    expect(mocks.saveOpeningDraftAction).toHaveBeenCalledTimes(1);
  });

  it("the summary lists each line and the total, and the confirm dialog states the account and total", async () => {
    const user = userEvent.setup();
    render(<OpeningWizard accounts={ACCOUNTS} purposes={PURPOSES} />);
    await toStep2(user);
    await user.type(screen.getByLabelText("เงินทั่วไป"), "1000");
    await user.type(screen.getByLabelText("ทุนการศึกษา"), "2,500.50");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await screen.findByText("ขั้นที่ 3 จาก 3");

    expect(mocks.saveOpeningDraftAction).toHaveBeenLastCalledWith({
      id: DRAFT_ID,
      lines: [
        { purposeId: null, amount: "1000.00" },
        { purposeId: "p1", amount: "2500.50" },
      ],
    });
    expect(screen.getByRole("heading", { name: "ตรวจสอบก่อนยืนยัน" })).toBeTruthy();
    expect(screen.getByText("ออมทรัพย์ A")).toBeTruthy();
    expect(screen.getByText("1,000.00 บาท")).toBeTruthy();
    expect(screen.getByText("2,500.50 บาท")).toBeTruthy();
    expect(screen.getByText("3,500.50 บาท")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ออมทรัพย์ A");
    expect(dialog.textContent).toContain("3,500.50 บาท");
    expect(mocks.actOnOpeningAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.actOnOpeningAction).toHaveBeenCalledWith({ id: DRAFT_ID, action: "submit" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/treasury/opening/${DRAFT_ID}`));
  });

  it("an existing draft opens with its account locked and amounts filled", async () => {
    const user = userEvent.setup();
    render(
      <OpeningWizard
        accounts={ACCOUNTS}
        purposes={PURPOSES}
        draft={{ id: DRAFT_ID, financialAccountId: "a2", asOf: "2026-01-31", lines: [{ purposeId: "p2", amount: "750.00" }] }}
      />,
    );
    expect((screen.getByLabelText("บัญชีเงิน") as HTMLSelectElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await screen.findByText("ขั้นที่ 2 จาก 3");
    expect(mocks.createOpeningDraftAction).not.toHaveBeenCalled();
    expect((screen.getByLabelText("ค่าอาหาร") as HTMLInputElement).value).toBe("750.00");
  });
});

describe("openingActionSpecs", () => {
  const maker = { id: "m", roles: ["maker"] } as Actor;
  const checker = { id: "c", roles: ["checker"] } as Actor;
  const approver = { id: "ap", roles: ["approver"], approverTier: 1 } as Actor;
  const poster = { id: "f", roles: ["finance_admin"] } as Actor;
  const names = (actor: Actor, status: Parameters<typeof openingActionSpecs>[1]["status"], makerId = "m") =>
    openingActionSpecs(actor, { status, makerId, round: 1 }, []).map((s) => s.action);

  it("offers each role only the steps it may take, and never a self review", () => {
    expect(names(maker, "draft")).toEqual(["cancel"]);
    expect(names(checker, "draft")).toEqual([]);
    expect(names(checker, "pending_review")).toEqual(["review", "sendBack", "reject"]);
    expect(names(maker, "pending_review")).toEqual([]);
    expect(names(approver, "pending_approval")).toEqual(["approve", "sendBack", "reject"]);
    expect(names(checker, "pending_approval")).toEqual([]);
    expect(names(poster, "approved")).toContain("post");
    expect(names(maker, "approved")).toEqual(["post"]);
    expect(names(checker, "approved")).toEqual([]);
    expect(names(maker, "posted")).toEqual(["reverse"]);
    expect(names(checker, "posted")).toEqual([]);
    expect(names(maker, "rejected")).toEqual([]);
  });

  it("every step that needs a reason says so, and none is silent about its effect", () => {
    const all = openingActionSpecs(checker, { status: "pending_review", makerId: "m", round: 1 }, []);
    for (const spec of all) {
      expect(spec.question).not.toBe("");
      expect(spec.done).not.toBe("");
    }
    expect(all.filter((s) => s.reason).map((s) => s.action)).toEqual(["sendBack", "reject"]);
  });
});

describe("OpeningActions", () => {
  const specs = openingActionSpecs({ id: "c", roles: ["checker"] } as Actor, { status: "pending_review", makerId: "m", round: 1 }, []);
  const summary = "ของบัญชี ออมทรัพย์ A รวม 3,500.50 บาท";

  it("restates the action, account and total, and needs a reason for sending back", async () => {
    const user = userEvent.setup();
    render(<OpeningActions id={DRAFT_ID} specs={specs} summary={summary} />);
    await user.click(screen.getByRole("button", { name: "ส่งกลับแก้ไข" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ส่งยอดยกมากลับให้ผู้บันทึกแก้ไข");
    expect(dialog.textContent).toContain("ออมทรัพย์ A");
    expect(dialog.textContent).toContain("3,500.50 บาท");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันส่งกลับแก้ไข" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ยอดไม่ตรงใบแจ้งยอด");
    await user.click(confirm);
    await waitFor(() =>
      expect(mocks.actOnOpeningAction).toHaveBeenCalledWith({ id: DRAFT_ID, action: "sendBack", reason: "ยอดไม่ตรงใบแจ้งยอด" }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("ส่งกลับให้ผู้บันทึกแก้ไขแล้ว");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the server's refusal as a persistent message and does not refresh", async () => {
    const user = userEvent.setup();
    mocks.actOnOpeningAction.mockResolvedValueOnce({ ok: false, message: "คุณไม่ใช่ผู้ตรวจสอบของรายการนี้" });
    render(<OpeningActions id={DRAFT_ID} specs={specs} summary={summary} />);
    await user.click(screen.getByRole("button", { name: "ตรวจสอบแล้ว" }));
    await user.click(screen.getByRole("button", { name: "ยืนยันการตรวจสอบ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ไม่ใช่ผู้ตรวจสอบ");
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.actOnOpeningAction).toHaveBeenCalledWith({ id: DRAFT_ID, action: "review" });
  });

  it("a reversal request goes through the reversal action", async () => {
    const user = userEvent.setup();
    const reverse = openingActionSpecs({ id: "m", roles: ["maker"] } as Actor, { status: "posted", makerId: "m", round: 1 }, []);
    render(<OpeningActions id={DRAFT_ID} specs={reverse} summary={summary} />);
    await user.click(screen.getByRole("button", { name: "ขอกลับรายการ" }));
    await user.type(screen.getByLabelText("เหตุผล"), "บันทึกผิดบัญชี");
    await user.click(screen.getByRole("button", { name: "ยืนยันขอกลับรายการ" }));
    await waitFor(() => expect(mocks.requestOpeningReversalAction).toHaveBeenCalledWith({ id: DRAFT_ID, reason: "บันทึกผิดบัญชี" }));
    expect(mocks.actOnOpeningAction).not.toHaveBeenCalled();
  });
});
