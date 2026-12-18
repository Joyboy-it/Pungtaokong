"use client";

import { NotebookPen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import { addFollowUpAction } from "../../actions";
import { DAY } from "../../labels";
import styles from "./sale-detail.module.css";

/** เพิ่มบันทึกการติดตามยอดค้าง บันทึกแล้วแก้หรือลบไม่ได้ (ต่อท้ายเท่านั้น) */
export function FollowUps({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [promisedOn, setPromisedOn] = useState("");
  const [assignee, setAssignee] = useState("");
  const [errors, setErrors] = useState<{ note?: string; promisedOn?: string }>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const next: typeof errors = {};
    if (note.trim().length === 0) next.note = "กรุณาเขียนว่าติดต่อใครและตกลงกันอย่างไร";
    if (promisedOn && !DAY.test(promisedOn)) next.promisedOn = "วันที่นัดชำระไม่ถูกต้อง";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    busy.current = true;
    setPending(true);
    try {
      const result = await addFollowUpAction({
        saleId,
        note: note.trim(),
        ...(promisedOn ? { promisedOn } : {}),
        ...(assignee.trim() ? { assignee: assignee.trim() } : {}),
      });
      if (result.ok) {
        setNotice({ tone: "success", text: "บันทึกการติดตามแล้ว" });
        setNote("");
        setPromisedOn("");
        setAssignee("");
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.followForm} noValidate>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      <TextField
        label="บันทึกการติดตาม"
        helper="เขียนว่าติดต่อใคร ตกลงกันอย่างไร บันทึกแล้วแก้ไขหรือลบไม่ได้"
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setErrors((current) => ({ ...current, note: undefined }));
        }}
        autoComplete="off"
        error={errors.note}
      />
      <div className={styles.followFormGrid}>
        <TextField
          type="date"
          label="วันที่นัดชำระ"
          helper="ไม่บังคับ ต้องเป็นวันนี้หรือวันข้างหน้า"
          value={promisedOn}
          onChange={(e) => {
            setPromisedOn(e.target.value);
            setErrors((current) => ({ ...current, promisedOn: undefined }));
          }}
          error={errors.promisedOn}
        />
        <TextField
          label="ผู้ติดตาม"
          helper="ไม่บังคับ ชื่อผู้รับผิดชอบ"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div>
        <Button type="submit" icon={NotebookPen} pending={pending}>
          เพิ่มบันทึกการติดตาม
        </Button>
      </div>
    </form>
  );
}
