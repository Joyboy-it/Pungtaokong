"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { PartyKind } from "@/modules/parties";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { ErrorSummary } from "../auction/ErrorSummary";
import type { FieldProblem } from "../auction/ErrorSummary";
import { BIDDER_KINDS } from "../auction/labels";
import styles from "../auction/auction.module.css";
import { createPartyAction, updatePartyAction } from "./actions";

type Props = {
  person?: { id: string; kind: PartyKind; name: string; phone: string | null; address: string | null; note: string | null };
  /** กลับไปหน้าภายในรายรับหลังเพิ่มสำเร็จ และส่งรหัสคนใหม่เป็น bidder */
  returnTo?: string;
};

export function PartyForm({ person, returnTo }: Props) {
  const router = useRouter();
  const [kind, setKind] = useState<PartyKind>(person?.kind ?? "person");
  const [name, setName] = useState(person?.name ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [address, setAddress] = useState(person?.address ?? "");
  const [note, setNote] = useState(person?.note ?? "");
  const [nameError, setNameError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const problems: FieldProblem[] = nameError ? [{ id: "party-name", message: nameError }] : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    if (name.trim().length === 0) {
      setNameError("กรุณากรอกชื่อหรือชื่อร้าน");
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }
    busy.current = true;
    setPending(true);
    const payload = {
      kind,
      name: name.trim(),
      ...(phone.trim() ? { phone: phone.trim() } : { phone: "" }),
      ...(address.trim() ? { address: address.trim() } : { address: "" }),
      ...(note.trim() ? { note: note.trim() } : { note: "" }),
    };
    try {
      if (person) {
        const result = await updatePartyAction({ id: person.id, ...payload });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/parties/${person.id}`);
      } else {
        const result = await createPartyAction({
          kind,
          name: name.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(address.trim() ? { address: address.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        if (!result.ok) return setFailure(result.message);
        router.push(returnTo ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}bidder=${result.id}` : `/app/parties/${result.id}`);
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
      <h2>{person ? "แก้ไขบุคคลภายนอก" : "เพิ่มบุคคลภายนอก"}</h2>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <RadioCards name="partyKind" legend="ประเภท" value={kind} options={[...BIDDER_KINDS]} onChange={setKind} />
        <TextField
          id="party-name"
          label="ชื่อหรือบริษัท/ร้านค้า"
          helper="ช่องเดียว ใส่ชื่อคน หรือชื่อบริษัทหรือร้านค้า"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          autoComplete="off"
          error={nameError}
        />
        <TextField label="เบอร์โทรศัพท์" helper="ไม่บังคับ" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" />
        <TextField label="ที่อยู่" helper="ไม่บังคับ" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" />
        <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        <Button type="submit" icon={Save} pending={pending}>
          {person ? "บันทึกการแก้ไข" : "บันทึกบุคคลภายนอก"}
        </Button>
      </form>
    </Card>
  );
}
