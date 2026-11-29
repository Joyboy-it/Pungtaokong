"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { TextField } from "@/ui/TextField";
import { createDonorAction, updateDonorAction } from "../donations/actions";
import styles from "../auction.module.css";

type Donor = { id: string; name: string; phone: string | null; address: string | null; note: string | null };

export function DonorForm({ donor }: { donor?: Donor }) {
  const router = useRouter();
  const [name, setName] = useState(donor?.name ?? "");
  const [phone, setPhone] = useState(donor?.phone ?? "");
  const [address, setAddress] = useState(donor?.address ?? "");
  const [note, setNote] = useState(donor?.note ?? "");
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    if (name.trim() === "") return setFailure("กรุณากรอกชื่อผู้บริจาค");
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const payload = { name: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() };
      const result = donor ? await updateDonorAction({ id: donor.id, ...payload }) : await createDonorAction(payload);
      if (!result.ok) return setFailure(result.message);
      router.push("/app/auction/donors");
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
      <form onSubmit={submit} className={styles.form} noValidate>
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <TextField id="donor-name" label="ชื่อผู้บริจาค" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <TextField id="donor-phone" label="เบอร์โทร" helper="ไม่บังคับ" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        <TextField id="donor-address" label="ที่อยู่" helper="ไม่บังคับ" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
        <TextField id="donor-note" label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        <Button type="submit" icon={Save} pending={pending}>
          บันทึกผู้บริจาค
        </Button>
      </form>
    </Card>
  );
}
