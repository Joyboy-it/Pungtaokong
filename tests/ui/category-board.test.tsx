// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategoryBoard } from "@/app/(app)/app/(guarded)/expenses/[id]/edit/CategoryBoard";
import { groupCategories } from "@/app/(app)/app/(guarded)/expenses/[id]/edit/category-board";

afterEach(() => cleanup());

const TWO = [
  { id: "f", label: "ค่าสาธารณูปโภค › ค่าไฟ" },
  { id: "m", label: "ค่าวัสดุ" },
];

describe("groupCategories", () => {
  it("splits on the first separator and keeps the full label", () => {
    const groups = groupCategories([
      { id: "a", label: "ค่าวัสดุ" },
      { id: "b", label: "ค่าสาธารณูปโภค › ค่าไฟ" },
      { id: "c", label: "ค่าสาธารณูปโภค › ค่าน้ำ › ห้องโถง" },
    ]);
    const utilities = groups.find((group) => group.name === "ค่าสาธารณูปโภค");
    const materials = groups.find((group) => group.name === "ค่าวัสดุ");
    expect(groups).toHaveLength(2);
    expect(materials?.tiles).toEqual([{ id: "a", label: "ค่าวัสดุ", name: "ค่าวัสดุ" }]);
    expect(utilities?.tiles).toEqual([
      { id: "c", label: "ค่าสาธารณูปโภค › ค่าน้ำ › ห้องโถง", name: "ค่าน้ำ › ห้องโถง" },
      { id: "b", label: "ค่าสาธารณูปโภค › ค่าไฟ", name: "ค่าไฟ" },
    ]);
  });

  it("sorts groups and tiles in Thai order, not input order", () => {
    const groups = groupCategories([
      { id: "2", label: "ข › ข" },
      { id: "1", label: "ก › ฮ" },
      { id: "3", label: "ก › ก" },
    ]);
    expect(groups.map((group) => group.name)).toEqual(["ก", "ข"]);
    expect(groups[0]?.tiles.map((tile) => tile.name)).toEqual(["ก", "ฮ"]);
  });

  it("returns nothing when there are no categories", () => {
    expect(groupCategories([])).toEqual([]);
  });
});

describe("CategoryBoard", () => {
  it("starts on ทั้งหมด and adds the tapped category once", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<CategoryBoard categories={TWO} onAdd={onAdd} />);
    expect(screen.getByRole("button", { name: "ทั้งหมด" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "ค่าสาธารณูปโภค › ค่าไฟ" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("f");
  });

  it("a chosen group hides the other group's tiles but keeps every group button", async () => {
    const user = userEvent.setup();
    render(<CategoryBoard categories={TWO} onAdd={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "ค่าสาธารณูปโภค" }));
    const tiles = screen.getByRole("group", { name: "รายการหมวด" });
    expect(within(tiles).getByRole("button", { name: "ค่าสาธารณูปโภค › ค่าไฟ" })).toBeTruthy();
    expect(within(tiles).queryByRole("button", { name: "ค่าวัสดุ" })).toBeNull();
    expect(screen.getByRole("button", { name: "ค่าสาธารณูปโภค" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ทั้งหมด" })).toBeTruthy();
  });

  it("says when there are no categories at all", () => {
    render(<CategoryBoard categories={[]} onAdd={vi.fn()} />);
    expect(screen.getByText("ยังไม่มีหมวดรายจ่าย")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "หมวดหลัก" })).toBeNull();
  });

  it("hides the group rail when every category is a single tile", () => {
    render(
      <CategoryBoard
        categories={[
          { id: "a", label: "ค่าวัสดุ" },
          { id: "b", label: "ค่าเดินทาง" },
        ]}
        onAdd={vi.fn()}
      />,
    );
    expect(screen.queryByRole("group", { name: "หมวดหลัก" })).toBeNull();
    expect(screen.getByRole("button", { name: "ค่าวัสดุ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ค่าเดินทาง" })).toBeTruthy();
  });

  it("shows how many lines of a category are already in the bill", () => {
    render(<CategoryBoard categories={[{ id: "a", label: "ค่าวัสดุ" }]} counts={{ a: 2 }} onAdd={vi.fn()} />);
    expect(screen.getByText("ในบิล 2")).toBeTruthy();
  });
});
