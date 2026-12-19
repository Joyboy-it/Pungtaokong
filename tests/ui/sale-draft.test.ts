import { describe, expect, it } from "vitest";
import { autosavePatch, billTotal, blankForm, canCreate, fullPatch, rowAmount, validateSale } from "@/app/(app)/app/(guarded)/auction/sales/sale-draft";
import type { Row, SaleForm } from "@/app/(app)/app/(guarded)/auction/sales/sale-draft";

const HELD_ON = "2026-11-01";
const TODAY = "2026-11-20";

const row = (patch: Partial<Row> = {}): Row => ({
  key: "r1",
  productId: "p1",
  name: "ส้ม",
  location: "เทวดาฟ้าดิน",
  price: "1,000.00",
  quantity: "1",
  note: "",
  ...patch,
});

const form = (patch: Partial<SaleForm> = {}): SaleForm => ({
  ...blankForm(TODAY),
  heldOn: HELD_ON,
  bidderId: "b1",
  rows: [row()],
  dueOn: "2026-11-15",
  ...patch,
});

const open = { today: TODAY, locked: false };

describe("rowAmount and billTotal", () => {
  it("multiplies price by quantity, allows 0 for freebies, and adds the valid rows only", () => {
    expect(rowAmount(row({ price: "250.50", quantity: "3" }))?.toFixed(2)).toBe("751.50");
    expect(rowAmount(row({ price: "0", quantity: "1" }))?.toFixed(2)).toBe("0.00");
    expect(rowAmount(row({ price: "0.00", quantity: "2" }))?.toFixed(2)).toBe("0.00");
    expect(rowAmount(row({ price: "100", quantity: "0" }))).toBeNull();
    expect(rowAmount(row({ price: "abc" }))).toBeNull();
    expect(
      billTotal([
        row({ price: "1000" }),
        row({ key: "r2", price: "250.50" }),
        row({ key: "r3", price: "0" }),
        row({ key: "r4", price: "" }),
      ]).toFixed(2),
    ).toBe("1250.50");
  });
});

describe("blankForm", () => {
  it("starts on the given day with the due date 14 days later", () => {
    expect(blankForm("2026-11-20")).toMatchObject({ heldOn: "2026-11-20", dueOn: "2026-12-04", bidderId: "", rows: [] });
  });
});

describe("canCreate", () => {
  it("needs a bidder and an auction date that is today or earlier", () => {
    expect(canCreate(form(), TODAY)).toBe(true);
    expect(canCreate(form({ heldOn: TODAY }), TODAY)).toBe(true);
    expect(canCreate(form({ bidderId: "" }), TODAY)).toBe(false);
    expect(canCreate(form({ heldOn: "" }), TODAY)).toBe(false);
    expect(canCreate(form({ heldOn: "2026-11-21" }), TODAY)).toBe(false);
  });
});

describe("validateSale", () => {
  it("accepts a complete bill", () => {
    expect(validateSale(form(), open)).toEqual({});
  });

  it("asks for the auction date, the bidder and at least one item", () => {
    const problems = validateSale(form({ heldOn: "", bidderId: "", rows: [] }), open);
    expect(problems.heldOn).toBe("กรุณาเลือกวันที่ประมูล");
    expect(problems.bidder).toBe("กรุณาเลือกผู้ประมูล");
    expect(problems.items).toBe("กรุณาเพิ่มอย่างน้อยหนึ่งรายการ");
  });

  it("rejects an auction date in the future", () => {
    expect(validateSale(form({ heldOn: "2026-11-21" }), open).heldOn).toBe("วันที่ประมูลต้องไม่เป็นวันในอนาคต");
  });

  it("does not ask for the date or the bidder once the draft exists", () => {
    const problems = validateSale(form({ heldOn: "2026-12-31", bidderId: "" }), { today: TODAY, locked: true });
    expect(problems.heldOn).toBeUndefined();
    expect(problems.bidder).toBeUndefined();
  });

  it("allows a zero-priced freebie row alongside a paid row, and rejects a bill whose total is 0", () => {
    expect(validateSale(form({ rows: [row({ key: "a", price: "1,000.00" }), row({ key: "b", price: "0" })] }), open)).toEqual({});
    const zeroOnly = validateSale(form({ rows: [row({ key: "a", price: "0.00" })] }), open);
    expect(zeroOnly.rows).toBeUndefined();
    expect(zeroOnly.items).toBe("ยอดรวมทั้งบิลต้องมากกว่า 0 บาท (ของแถมราคา 0 บาทใช้ได้เมื่อมีรายการที่มีราคาในบิลเดียวกัน)");
  });

  it("flags a missing price, an invalid price and a zero quantity beside their own row", () => {
    const problems = validateSale(
      form({
        rows: [row({ key: "a", price: "" }), row({ key: "b", price: "-1" }), row({ key: "c", quantity: "0" }), row({ key: "d", price: "1,5" })],
      }),
      open,
    );
    expect(problems.rows?.a?.price).toBe("กรุณากรอกราคา");
    expect(problems.rows?.b?.price).toBe("ราคาไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00 หรือ 0");
    expect(problems.rows?.c?.quantity).toBe("กรุณากรอกจำนวนอย่างน้อย 1");
    expect(problems.rows?.d?.price).toBe("ราคาไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00 หรือ 0");
  });

  it("requires a cash account for a cash sale", () => {
    expect(validateSale(form({ settlement: "cash" }), open).account).toBe("กรุณาเลือกบัญชีเงินสด");
    expect(validateSale(form({ settlement: "cash", cashAccountId: "c1" }), open).account).toBeUndefined();
  });

  it("rejects a missing due date and a due date before the auction date", () => {
    expect(validateSale(form({ dueOn: "" }), open).dueOn).toBe("กรุณาเลือกวันครบกำหนดชำระ");
    expect(validateSale(form({ dueOn: "2026-10-01" }), open).dueOn).toBe("วันครบกำหนดต้องไม่ก่อนวันที่ประมูล");
    expect(validateSale(form({ dueOn: "2026-11-01" }), open).dueOn).toBeUndefined();
  });
});

describe("fullPatch", () => {
  it("sends items as database money strings, the settlement, the due date and the trimmed note", () => {
    const patch = fullPatch(form({ rows: [row({ price: "12,500.5", quantity: "2", note: " ของดี " })], note: " หมายเหตุ " }));
    expect(patch).toEqual({
      items: [{ productId: "p1", price: "12500.50", quantity: 2, note: "ของดี" }],
      settlement: "installment",
      dueOn: "2026-11-15",
      note: "หมายเหตุ",
    });
  });

  it("sends the cash account only for a cash sale", () => {
    expect(fullPatch(form({ settlement: "cash", cashAccountId: "c1" })).cashAccountId).toBe("c1");
    expect("cashAccountId" in fullPatch(form({ settlement: "installment", cashAccountId: "c1" }))).toBe(false);
  });
});

describe("autosavePatch", () => {
  it("returns nothing until there is a valid item", () => {
    expect(autosavePatch(form({ rows: [] }))).toBeNull();
    expect(autosavePatch(form({ rows: [row({ price: "" })] }))).toBeNull();
    expect(autosavePatch(form({ rows: [row(), row({ key: "r2", quantity: "0" })] }))).toBeNull();
  });

  it("saves only the parts that are valid", () => {
    const patch = autosavePatch(form({ dueOn: "2026-10-01", settlement: "cash", cashAccountId: "" }));
    expect(patch?.items).toEqual([{ productId: "p1", price: "1000.00", quantity: 1 }]);
    expect(patch && "dueOn" in patch).toBe(false);
    expect(patch && "settlement" in patch).toBe(false);
  });

  it("includes a valid due date, a cash sale with an account, and the note", () => {
    const patch = autosavePatch(form({ settlement: "cash", cashAccountId: "c1", note: "ด่วน" }));
    expect(patch).toMatchObject({ settlement: "cash", cashAccountId: "c1", dueOn: "2026-11-15", note: "ด่วน" });
  });
});
