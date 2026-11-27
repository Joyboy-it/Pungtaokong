"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { DateField } from "@/ui/DateField";
import { TextField } from "@/ui/TextField";
import { createEventAction, updateEventAction } from "./actions";
import { ErrorSummary } from "./ErrorSummary";
import type { FieldProblem } from "./ErrorSummary";
import { DAY } from "./labels";
import styles from "./auction.module.css";

type Props = {
  /** มี = แก้ไขรอบเดิม ไม่มี = เพิ่มรอบใหม่ */
  event?: { id: string; name: string; heldOn: string; place: string | null; responsible: string | null; note: string | null };
  /** รอบที่มียอดขายบันทึกบัญชีแล้วแก้วันที่ไม่ได้ */
  dateLocked?: boolean;
};

type Errors = { name?: string; heldOn?: string };

export function EventForm({ event, dateLocked = false }: Props) {
  const router = useRouter();
  const [name, setName] = useState(event?.name ?? "");
  const [heldOn, setHeldOn] = useState(event?.heldOn ?? "");
  const [place, setPlace] = useState(event?.place ?? "");
  const [responsible, setResponsible] = useState(event?.responsible ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [
    ...(errors.name ? [{ id: "event-name", message: errors.name }] : []),
    ...(errors.heldOn ? [{ id: "event-date", message: errors.heldOn }] : []),
  ];

  async function submit(submitted: FormEvent) {
    submitted.preventDefault();
    if (busy.current) return;
    setFailure(null);
    const next: Errors = {};
    if (name.trim().length === 0) next.name = "กรุณากรอกชื่อรอบประมูล";
    if (!DAY.test(heldOn)) next.heldOn = "กรุณาเลือกวันที่ประมูล";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const fields = { name: name.trim(), place: place.trim(), responsible: responsible.trim(), note: note.trim() };
      if (event) {
        const result = await updateEventAction({ id: event.id, ...fields, ...(dateLocked ? {} : { heldOn }) });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/events/${event.id}`);
      } else {
        const result = await createEventAction({ ...fields, heldOn });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/events/${result.id}`);
      }
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <h2>{event ? "แก้ไขรอบประมูล" : "เพิ่มรอบประมูล"}</h2>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <TextField
          id="event-name"
          label="ชื่อรอบประมูล"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((current) => ({ ...current, name: undefined }));
          }}
          autoComplete="off"
          error={errors.name}
        />
        {dateLocked ? (
          <Banner tone="warning">รอบนี้มียอดขายที่บันทึกบัญชีแล้ว จึงแก้วันที่ประมูลไม่ได้</Banner>
        ) : (
          <DateField
            id="event-date"
            label="วันที่ประมูล"
            value={heldOn}
            onChange={(value) => {
              setHeldOn(value);
              setErrors((current) => ({ ...current, heldOn: undefined }));
            }}
            error={errors.heldOn}
          />
        )}
        <TextField label="สถานที่" helper="ไม่บังคับ" value={place} onChange={(e) => setPlace(e.target.value)} autoComplete="off" />
        <TextField
          label="ผู้รับผิดชอบ"
          helper="ไม่บังคับ ชื่อผู้ดูแลรอบนี้"
          value={responsible}
          onChange={(e) => setResponsible(e.target.value)}
          autoComplete="off"
        />
        <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        <Button type="submit" icon={Save} pending={pending}>
          {event ? "บันทึกการแก้ไข" : "บันทึกรอบประมูล"}
        </Button>
      </form>
    </Card>
  );
}
