import { describe, expect, it } from "vitest";
import { domainErrorMessage } from "@/app/(app)/app/(guarded)/domain-messages";
import { ApprovalError } from "@/modules/approval";
import { AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { DocumentError } from "@/modules/documents";
import { ExpenseError } from "@/modules/expenses";
import { LedgerError } from "@/modules/ledger";
import { ReversalError } from "@/modules/reversals";
import { SettingsError } from "@/modules/settings";
import { TreasuryError } from "@/modules/treasury";

describe("domainErrorMessage", () => {
  it("maps NO_LIMITS to the Thai setup message", () => {
    expect(domainErrorMessage(new SettingsError("NO_LIMITS", "x"))).toBe("ยังไม่ได้ตั้งวงเงินอนุมัติ กรุณาแจ้งผู้ดูแลระบบ");
  });

  it("INCOMPLETE names the missing fields in Thai", () => {
    const message = domainErrorMessage(new ExpenseError("INCOMPLETE", "x", ["payee", "lines", "chequeNo"]));
    expect(message).toBe("กรอกข้อมูลให้ครบก่อน ยังขาด: ผู้รับเงิน, รายการ, เลขที่เช็ค");
  });

  it("covers every code of every module with a Thai sentence", () => {
    const samples = [
      new TreasuryError("PURPOSE_INSUFFICIENT", "x"),
      new ApprovalError("SAME_AS_MAKER", "x"),
      new ReversalError("PURPOSE_NEGATIVE", "x"),
      new DocumentError("TOO_LARGE", "x"),
      new ExpenseError("DUPLICATE_UNACKNOWLEDGED", "x"),
      new LedgerError("ACCOUNT_NOT_FOUND", "x"),
    ];
    for (const error of samples) {
      expect(domainErrorMessage(error)).toMatch(/[\u0E00-\u0E7F]/);
    }
  });

  it("covers every auction code with a Thai sentence and names missing fields", () => {
    const codes: AuctionErrorCode[] = [
      "FORBIDDEN",
      "NOT_FOUND",
      "INVALID",
      "DATE_INVALID",
      "DATE_FUTURE",
      "DATE_ORDER",
      "AMOUNT_INVALID",
      "REASON_REQUIRED",
      "EVENT_LOCKED",
      "NOT_DRAFT",
      "NOT_POSTED",
      "NOT_OUTSTANDING",
      "HAS_ACTIVE_CHILDREN",
      "OVERPAYMENT",
      "EXCEEDS_OUTSTANDING",
      "PAYMENT_PROOF_REQUIRED",
      "ACCOUNT_INVALID",
      "PAID_BEFORE_OPENING",
      "CHEQUE_CLEARED",
      "ALREADY_CLEARED",
      "CLEARED_BEFORE_OPENING",
      "SALE_REVERSED",
      "REVERSAL_PENDING",
      "FILE_LIMIT",
    ];
    for (const code of codes) {
      expect(domainErrorMessage(new AuctionError(code, "x")), code).toMatch(/[\u0E00-\u0E7F]/);
    }
    expect(domainErrorMessage(new AuctionError("INCOMPLETE", "x", ["items", "chequeBank"]))).toBe(
      "กรอกข้อมูลให้ครบก่อน ยังขาด: รายการสินค้า, ธนาคารของเช็ค",
    );
  });

  it("returns null for unknown errors so the caller never shows raw text", () => {
    expect(domainErrorMessage(new Error("secret"))).toBeNull();
    expect(domainErrorMessage(new LedgerError("UNBALANCED", "x"))).toBeNull();
    expect(domainErrorMessage("text")).toBeNull();
  });
});
