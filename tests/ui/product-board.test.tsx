// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductBoard } from "@/app/(app)/app/(guarded)/auction/sales/ProductBoard";
import type { ProductChoice } from "@/app/(app)/app/(guarded)/auction/actions";

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());

const product = (patch: Partial<ProductChoice> & Pick<ProductChoice, "id" | "code" | "name">): ProductChoice => ({
  location: null,
  salePrice: "1000.00",
  unit: "ชุด",
  stockQty: 5,
  ...patch,
});

const PRODUCTS: ProductChoice[] = [
  product({ id: "o1", code: "P002", name: "ส้ม", location: "เทวดาฟ้าดิน" }),
  product({ id: "o2", code: "P026", name: "ส้ม", location: "เล่าปี่เถากง", salePrice: "12500.50", stockQty: 0 }),
  product({ id: "l1", code: "P012", name: "สิงโต", location: "เจ้าที่" }),
  product({ id: "a1", code: "P017", name: "แอปเปิ้ล" }),
];

const tiles = () => screen.getByRole("group", { name: "สินค้า" });
const rail = () => screen.getByRole("group", { name: "กลุ่มสินค้า" });
const search = () => screen.getByRole("searchbox", { name: "ค้นหาสินค้า" });

describe("ProductBoard", () => {
  it("shows name and for on a tile, without a catalog price, and adds the tapped product", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductBoard products={PRODUCTS} onAdd={onAdd} />);
    const tile = within(tiles()).getByRole("button", { name: /ส้ม.*สำหรับ เล่าปี่เถากง/ });
    expect(tile.textContent).not.toContain("12,500.50");
    expect(tile.textContent).not.toContain("บาท");
    expect(tile.textContent).not.toContain("ในทะเบียน");
    await user.click(tile);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("o2");
  });

  it("shows no placeholder text on a product that has no for value", () => {
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    const tile = within(tiles()).getByRole("button", { name: /แอปเปิ้ล/ });
    expect(tile.textContent).not.toContain("สำหรับ");
    expect(tile.textContent).not.toContain("ไม่ระบุ");
  });

  it("lets the same tile be tapped again for another line", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductBoard products={PRODUCTS} onAdd={onAdd} />);
    const tile = within(tiles()).getByRole("button", { name: /สิงโต/ });
    await user.click(tile);
    await user.click(tile);
    expect(onAdd).toHaveBeenCalledTimes(2);
  });

  it("groups by product name with a count on each group: a chosen group hides the other products but keeps every group", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    expect(within(rail()).getByRole("button", { name: "ทั้งหมด 4" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(rail()).getByRole("button", { name: "ส้ม 2" })).toBeTruthy();
    await user.click(within(rail()).getByRole("button", { name: "สิงโต 1" }));
    expect(within(tiles()).queryByRole("button", { name: /ส้ม/ })).toBeNull();
    expect(within(tiles()).getByRole("button", { name: /สิงโต/ })).toBeTruthy();
    expect(within(rail()).getByRole("button", { name: "ส้ม 2" })).toBeTruthy();
  });

  it("switches to grouping by for, puts products without a value under ทั่วไป, and remembers the choice", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    expect(screen.getByRole("button", { name: "ตามสินค้า" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "ตามสำหรับ" }));
    expect(screen.getByRole("button", { name: "ตามสำหรับ" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(rail()).getByRole("button", { name: "เจ้าที่ 1" })).toBeTruthy();
    expect(within(rail()).getByRole("button", { name: "ทั่วไป 1" })).toBeTruthy();
    expect(within(rail()).queryByRole("button", { name: /^ส้ม/ })).toBeNull();

    await user.click(within(rail()).getByRole("button", { name: "ทั่วไป 1" }));
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    expect(within(tiles()).getByRole("button", { name: /แอปเปิ้ล/ })).toBeTruthy();

    // กลุ่มที่เลือกแล้ว ค่า "สำหรับ" ซ้ำกับหัวกลุ่ม จึงไม่แสดงซ้ำบนปุ่ม
    await user.click(within(rail()).getByRole("button", { name: "เจ้าที่ 1" }));
    expect(within(tiles()).getByRole("button", { name: /สิงโต/ }).textContent).not.toContain("สำหรับ");

    unmount();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "ตามสำหรับ" })).toBeTruthy();
    expect((await screen.findByRole("button", { name: "ตามสำหรับ" })).getAttribute("aria-pressed")).toBe("true");
  });

  it("hides the grouping switch when no product has a for value", () => {
    render(<ProductBoard products={[product({ id: "a1", code: "P017", name: "แอปเปิ้ล" }), product({ id: "a2", code: "P018", name: "สาลี่" })]} onAdd={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "ตามสำหรับ" })).toBeNull();
  });

  it("offers the groups as one labelled select for the phone layout", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    const select = screen.getByLabelText("กลุ่ม") as HTMLSelectElement;
    expect(within(select).getByRole("option", { name: "ส้ม (2)" })).toBeTruthy();
    await user.selectOptions(select, "สิงโต");
    expect(within(tiles()).queryByRole("button", { name: /ส้ม/ })).toBeNull();
  });

  it("searches by name, code or for", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.type(search(), "P012");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    await user.clear(search());
    await user.type(search(), "เล่าปี่");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    await user.clear(search());
    await user.type(search(), "ส้ม");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(2);
  });

  it("shows how many products match and clears the filter with one labelled button", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    expect(screen.queryByText(/^แสดง \d+ จาก/)).toBeNull();
    await user.type(search(), "ส้ม");
    expect(screen.getByText("แสดง 2 จาก 4 รายการ")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect((search() as HTMLInputElement).value).toBe("");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(4);
  });

  it("disables the groups that have no match for the search but keeps their zero count", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.type(search(), "ส้ม");
    const lion = within(rail()).getByRole("button", { name: "สิงโต 0" }) as HTMLButtonElement;
    expect(lion.disabled).toBe(true);
    expect(within(rail()).getByRole("button", { name: "ส้ม 2" })).toBeTruthy();
  });

  it("adds the only match when Enter is pressed in the search box, clears it, and does nothing when several match", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductBoard products={PRODUCTS} onAdd={onAdd} />);
    await user.type(search(), "ส้ม{Enter}");
    expect(onAdd).not.toHaveBeenCalled();
    await user.clear(search());
    await user.type(search(), "P012{Enter}");
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("l1");
    expect((search() as HTMLInputElement).value).toBe("");
  });

  it("says what was searched when nothing is found and recovers with a labelled button", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.type(search(), "ไม่มีของนี้");
    expect(screen.getByText("ไม่พบสินค้าที่ตรงกับ “ไม่มีของนี้”")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ล้างคำค้น" }));
    expect(within(tiles()).getAllByRole("button")).toHaveLength(4);
  });

  it("offers to see every group when the chosen group has no product left for the search", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.click(within(rail()).getByRole("button", { name: "สิงโต 1" }));
    await user.type(search(), "ส้ม");
    expect(screen.getByRole("button", { name: "ดูทุกกลุ่ม" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ดูทุกกลุ่ม" }));
    expect(within(tiles()).getAllByRole("button")).toHaveLength(2);
  });

  it("says so when there is no active product at all", () => {
    render(<ProductBoard products={[]} onAdd={vi.fn()} />);
    expect(screen.getByText("ยังไม่มีสินค้าที่ใช้งาน เพิ่มสินค้าที่หน้าทะเบียนสินค้า")).toBeTruthy();
  });

  it("shows how many lines of a product are already in the bill, in the name of the button", () => {
    render(<ProductBoard products={PRODUCTS} counts={{ o1: 2 }} onAdd={vi.fn()} />);
    expect(screen.getByText("ในบิล 2")).toBeTruthy();
    expect(screen.queryByText("ในบิล 1")).toBeNull();
    expect(within(tiles()).getByRole("button", { name: /ในบิล 2.*ส้ม/ })).toBeTruthy();
  });

  it("tells what was added and how many lines of it are in the bill, and keeps saying it", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.click(within(tiles()).getByRole("button", { name: /สิงโต/ }));
    expect(screen.queryByText(/ลงบิลแล้ว/)).toBeNull();
    rerender(<ProductBoard products={PRODUCTS} counts={{ l1: 1 }} onAdd={vi.fn()} />);
    expect(screen.getByText("เพิ่ม สิงโต สำหรับ เจ้าที่ ลงบิลแล้ว (ในบิล 1 บรรทัด)")).toBeTruthy();
    rerender(<ProductBoard products={PRODUCTS} counts={{ l1: 2 }} onAdd={vi.fn()} />);
    expect(screen.getByText("เพิ่ม สิงโต สำหรับ เจ้าที่ ลงบิลแล้ว (ในบิล 2 บรรทัด)")).toBeTruthy();
    rerender(<ProductBoard products={PRODUCTS} counts={{}} onAdd={vi.fn()} />);
    expect(screen.queryByText(/ลงบิลแล้ว/)).toBeNull();
  });

  it("offers ขายบ่อย as a toggle button that limits the tiles to the frequently sold products, in the order of the history", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductBoard products={PRODUCTS} frequentIds={["l1", "gone", "o1"]} onAdd={onAdd} />);
    expect(screen.queryByRole("group", { name: "สินค้าขายบ่อย" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "ขายบ่อย" })).toBeNull();
    const button = screen.getByRole("button", { name: "ขายบ่อย" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(4);

    await user.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    const names = within(tiles())
      .getAllByRole("button")
      .map((tile) => tile.textContent);
    expect(names).toHaveLength(2);
    expect(names[0]).toContain("สิงโต");
    expect(names[1]).toContain("ส้ม");
    await user.click(within(tiles()).getByRole("button", { name: /สิงโต/ }));
    expect(onAdd).toHaveBeenCalledWith("l1");

    await user.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(4);
  });

  it("combines the ขายบ่อย filter with the search and lets the filter button clear it", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} frequentIds={["l1", "o1"]} onAdd={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "ขายบ่อย" }));
    await user.type(search(), "สิงโต");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(screen.getByRole("button", { name: "ขายบ่อย" }).getAttribute("aria-pressed")).toBe("false");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(4);
  });

  it("hides the ขายบ่อย button when there is no history or none of it is still sold", () => {
    const { rerender } = render(<ProductBoard products={PRODUCTS} frequentIds={[]} onAdd={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "ขายบ่อย" })).toBeNull();
    rerender(<ProductBoard products={PRODUCTS} frequentIds={["gone"]} onAdd={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "ขายบ่อย" })).toBeNull();
  });

  it("keeps a photo slot on every tile that is hidden from screen readers and does not change the button name", () => {
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    const tile = within(tiles()).getByRole("button", { name: /สิงโต/ });
    const slot = tile.querySelector("[data-photo-slot]");
    expect(slot).not.toBeNull();
    expect(slot?.getAttribute("aria-hidden")).toBe("true");
    expect(tile.textContent).not.toContain("รูป");
  });

  it("shows the product photo in the slot when it has one and keeps the icon for the rest", () => {
    const withPhoto = [
      product({ id: "p1", code: "P001", name: "พระบูชา", photoUrl: "/app/auction/products/p1/photo?v=abc" }),
      product({ id: "p2", code: "P002", name: "แจกัน" }),
    ];
    render(<ProductBoard products={withPhoto} onAdd={vi.fn()} />);
    const photo = within(tiles()).getByRole("button", { name: /พระบูชา/ }).querySelector("[data-photo-slot] img");
    expect(photo?.getAttribute("src")).toBe("/app/auction/products/p1/photo?v=abc");
    expect(photo?.getAttribute("alt")).toBe("");
    expect(photo?.getAttribute("loading")).toBe("lazy");
    const plain = within(tiles()).getByRole("button", { name: /แจกัน/ });
    expect(plain.querySelector("[data-photo-slot] img")).toBeNull();
    expect(plain.querySelector("[data-photo-slot] svg")).not.toBeNull();
    expect(within(tiles()).getByRole("button", { name: /พระบูชา/ }).textContent).not.toContain("รูป");
  });
});
