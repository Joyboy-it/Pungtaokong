// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Save } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Button", () => {
  it("renders its label with an icon and the accessible name equals the label", () => {
    const { container } = render(<Button icon={Save}>บันทึกร่าง</Button>);
    const button = screen.getByRole("button", { name: "บันทึกร่าง" });
    expect(button).toBeTruthy();
    const icon = container.querySelector("svg");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("pending is disabled and aria-busy, and a second click does not call onClick", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <Button icon={Save} onClick={onClick}>
        ส่งตรวจสอบ
      </Button>,
    );
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button icon={Save} onClick={onClick} pending>
        ส่งตรวจสอบ
      </Button>,
    );
    const pending = screen.getByRole("button", { name: /ส่งตรวจสอบ/ });
    expect(pending.hasAttribute("disabled")).toBe(true);
    expect(pending.getAttribute("aria-busy")).toBe("true");
    await user.click(pending);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("TextField", () => {
  it("associates the label with the input", () => {
    render(<TextField label="อีเมล" />);
    expect(screen.getByLabelText("อีเมล")).toBeTruthy();
  });

  it("with an error sets aria-invalid and describes the input with the message", () => {
    render(<TextField label="อีเมล" error="กรุณากรอกอีเมล" />);
    const input = screen.getByLabelText("อีเมล");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toContain("กรุณากรอกอีเมล");
  });

  it("describes the input with the helper text when there is no error", () => {
    render(<TextField label="จำนวนเงิน" helper="ตัวเลขเท่านั้น เช่น 1,500.00" />);
    const input = screen.getByLabelText("จำนวนเงิน");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(document.getElementById(input.getAttribute("aria-describedby") as string)?.textContent).toContain(
      "ตัวเลขเท่านั้น",
    );
  });

  it("accepts a pasted value", async () => {
    const user = userEvent.setup();
    render(<TextField label="รหัส" />);
    const input = screen.getByLabelText("รหัส") as HTMLInputElement;
    await user.click(input);
    await user.paste("123456");
    expect(input.value).toBe("123456");
  });
});

describe("Banner", () => {
  it("error has role alert, success has role status, and neither disappears after 15 seconds", () => {
    vi.useFakeTimers();
    render(
      <>
        <Banner tone="error">บันทึกไม่สำเร็จ</Banner>
        <Banner tone="success">บันทึกเรียบร้อยแล้ว</Banner>
      </>,
    );
    expect(screen.getByRole("alert").textContent).toContain("บันทึกไม่สำเร็จ");
    expect(screen.getByRole("status").textContent).toContain("บันทึกเรียบร้อยแล้ว");

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
