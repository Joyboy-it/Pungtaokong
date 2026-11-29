"use client";

import { Printer } from "lucide-react";
import { Button } from "@/ui/Button";

/** เปิดหน้าต่างพิมพ์ของเบราว์เซอร์ (ซ่อนเมนูและปุ่มตอนพิมพ์ด้วย CSS ของหน้าใบรับเงิน) */
export function PrintButton({ label = "พิมพ์ใบรับเงิน" }: { label?: string }) {
  return (
    <Button icon={Printer} onClick={() => window.print()}>
      {label}
    </Button>
  );
}
