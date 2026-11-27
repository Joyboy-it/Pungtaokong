"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { BidderKind } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { createBidderAction, updateBidderAction } from "./actions";
import { ErrorSummary } from "./ErrorSummary";
import type { FieldProblem } from "./ErrorSummary";
import { BIDDER_KINDS } from "./labels";
import styles from "./auction.module.css";

type Props = {
  /** มี = แก้ไขผู้ประมูลเดิม ไม่มี = เพิ่มใหม่ */
  bidder?: { id: string; kind: BidderKind; name: string; phone: string | null };
  /** หน้าที่กลับไปหลังเพิ่มสำเร็จ (เช่น หน้าสร้างยอดขายที่เพิ่มผู้ประมูลกลางทาง) ไม่ส่ง = หน้าผู้ประมูลคนนั้น */
  returnTo?: string;
};

export function BidderForm({ bidder, returnTo }: Props) {
  const router = useRouter();
  const [kind, setKind] = useState<BidderKind>(bidder?.kind ?? "person");
  const [name, setName] = useState(bidder?.name ?? "");
  const [phone, setPhone] = useState(bidder?.phone ?? "");
  const [nameError, setNameError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = nameError ? [{ id: "bidder-name", message: nameError }] : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    if (name.trim().length === 0) {
      setNameError("กรุณากรอกชื่อผู้ประมูล");
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      if (bidder) {
        const result = await updateBidderAction({ id: bidder.id, kind, name: name.trim(), phone: phone.trim() });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/bidders/${bidder.id}`);
      } else {
        const result = await createBidderAction({ kind, name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) });
        if (!result.ok) return setFailure(result.message);
        router.push(returnTo ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}bidder=${result.id}` : `/app/auction/bidders/${result.id}`);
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
      <h2>{bidder ? "แก้ไขผู้ประมูล" : "เพิ่มผู้ประมูล"}</h2>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <RadioCards name="bidderKind" legend="ประเภทผู้ประมูล" value={kind} options={[...BIDDER_KINDS]} onChange={setKind} />
        <TextField
          id="bidder-name"
          label="ชื่อผู้ประมูล"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          autoComplete="off"
          error={nameError}
        />
        <TextField
          label="เบอร์โทรศัพท์"
          helper="ไม่บังคับ ใช้ติดต่อเมื่อติดตามยอดค้าง"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="off"
        />
        <Button type="submit" icon={Save} pending={pending}>
          {bidder ? "บันทึกการแก้ไข" : "บันทึกผู้ประมูล"}
        </Button>
      </form>
    </Card>
  );
}
