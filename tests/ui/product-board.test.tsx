// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductBoard } from "@/app/(app)/app/(guarded)/auction/sales/ProductBoard";
import type { ProductChoice } from "@/app/(app)/app/(guarded)/auction/actions";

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
];

const tiles = () => screen.getByRole("group", { name: "สินค้า" });

describe("ProductBoard", () => {
  it("shows name, location, price and register stock on a tile and adds the tapped product", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductBoard products={PRODUCTS} onAdd={onAdd} />);
    const tile = within(tiles()).getByRole("button", { name: /ส้ม.*เล่าปี่เถากง/ });
    expect(tile.textContent).toContain("12,500.50");
    expect(tile.textContent).toContain("ในทะเบียน 0 ชุด");
    await user.click(tile);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("o2");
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

  it("groups by product name: a chosen name hides the other products but keeps every name button", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    expect(screen.getByRole("button", { name: "ทั้งหมด" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "สิงโต" }));
    expect(within(tiles()).queryByRole("button", { name: /ส้ม/ })).toBeNull();
    expect(within(tiles()).getByRole("button", { name: /สิงโต/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส้ม" })).toBeTruthy();
  });

  it("searches by name, code or location", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    const box = screen.getByRole("searchbox", { name: "ค้นหาสินค้า" });
    await user.type(box, "P012");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    await user.clear(box);
    await user.type(box, "เล่าปี่");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(1);
    await user.clear(box);
    await user.type(box, "ส้ม");
    expect(within(tiles()).getAllByRole("button")).toHaveLength(2);
  });

  it("says so when the search finds nothing", async () => {
    const user = userEvent.setup();
    render(<ProductBoard products={PRODUCTS} onAdd={vi.fn()} />);
    await user.type(screen.getByRole("searchbox", { name: "ค้นหาสินค้า" }), "ไม่มีของนี้");
    expect(screen.getByText("ไม่พบสินค้าที่ตรงกับคำค้น")).toBeTruthy();
  });

  it("says so when there is no active product at all", () => {
    render(<ProductBoard products={[]} onAdd={vi.fn()} />);
    expect(screen.getByText("ยังไม่มีสินค้าที่ใช้งาน เพิ่มสินค้าที่หน้าทะเบียนสินค้า")).toBeTruthy();
  });

  it("shows how many lines of a product are already in the bill", () => {
    render(<ProductBoard products={PRODUCTS} counts={{ o1: 2 }} onAdd={vi.fn()} />);
    expect(screen.getByText("ในบิล 2")).toBeTruthy();
    expect(screen.queryByText("ในบิล 1")).toBeNull();
  });
});
