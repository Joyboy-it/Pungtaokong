"use client";

import { Lock, LockOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import { setCodeLockedAction } from "./actions";

/** ล็อกไว้ประมูล (ธงกันขาย ไม่ผูกกับโมดูลประมูล) หรือปลดล็อก เฉพาะผู้ดูแลการเงิน */
export function CodeLockButton({ id, code, locked }: { id: string; code: string; locked: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await setCodeLockedAction({ id, locked: !locked, ...(locked || !note.trim() ? {} : { note: note.trim() }) });
      if (!result.ok) return setFailure(result.message);
      setNote("");
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div>
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      {locked ? null : (
        <TextField
          id={`lock-note-${id}`}
          label={`เหตุผลที่ล็อกรหัส ${code}`}
          helper="ไม่บังคับ เช่น ล็อกไว้ประมูลงานบุญ"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          autoComplete="off"
          maxLength={500}
        />
      )}
      <Button variant="secondary" icon={locked ? LockOpen : Lock} pending={pending} onClick={toggle}>
        {locked ? `ปลดล็อกรหัส ${code}` : `ล็อกรหัส ${code}`}
      </Button>
    </div>
  );
}
