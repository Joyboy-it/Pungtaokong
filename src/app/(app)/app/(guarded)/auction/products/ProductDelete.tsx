"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { removeProductAction } from "../actions";

export function ProductDelete({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setFailure(null);
    try {
      const result = await removeProductAction({ id });
      if (!result.ok) {
        setOpen(false);
        setFailure(result.message);
        return;
      }
      router.push("/app/auction/products");
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      <Button variant="secondary" icon={Trash2} onClick={() => setOpen(true)}>
        ลบสินค้า
      </Button>
      <ConfirmDialog open={open} title={`ลบสินค้า ${name}`} confirmLabel="ยืนยันลบสินค้า" pending={pending} onCancel={() => setOpen(false)} onConfirm={confirm}>
        <p>ลบได้เฉพาะสินค้าที่ยังไม่ถูกใช้ในยอดขาย หากใช้แล้วให้ปิดใช้งานแทน</p>
      </ConfirmDialog>
    </>
  );
}
