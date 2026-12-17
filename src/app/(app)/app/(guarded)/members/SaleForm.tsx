"use client";

import Decimal from "decimal.js";
import { Save, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { formatThb, toDb } from "@/lib/money";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { ErrorSummary } from "../auction/ErrorSummary";
import type { FieldProblem } from "../auction/ErrorSummary";
import styles from "../auction/auction.module.css";
import { actSaleAction, createSaleAction, saveSaleAction } from "./actions";
import { memberPhotoEndpoint, memberPhotoUrl } from "./photo-url";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png"];
const NETWORK = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

type Method = "cash" | "transfer";
type Reply = { ok?: boolean; message?: string } | null;
type Details = { name: string; phone: string | null; note: string | null; photoVersion: string | null };
type Draft = {
  id: string;
  memberId: string | null;
  codeText: string | null;
  amount: string | null;
  method: string | null;
  financialAccountId: string | null;
} & { memberName: string | null; memberPhone: string | null; memberNote: string | null; memberPhotoVersion: string | null };

type Errors = { name?: string; photo?: string; code?: string; amount?: string; account?: string; slip?: string };

export function SaleForm({
  draft,
  presetMember,
  codeChoices,
  accounts,
  saveOnly = false,
}: {
  draft?: Draft;
  /** ขายรหัสใหม่ให้สมาชิกเดิมที่รหัสถูกยกเลิก ข้อมูลสมาชิกถูกเติมให้และแก้ได้ */
  presetMember?: Details & { id: string };
  /** รหัสที่ว่างรอจำหน่าย (พิมพ์รหัสอื่นเองได้ ถ้ายังไม่มีในทะเบียนจะสร้างให้) */
  codeChoices: string[];
  accounts: { id: string; name: string; type: "cash" | "bank" }[];
  /** ผู้ดูแลการเงินแก้ร่างของคนอื่น แก้ได้เฉพาะรหัสกับยอดเงิน บันทึกอย่างเดียว ไม่ส่งตรวจ */
  saveOnly?: boolean;
}) {
  const router = useRouter();
  const initial: (Details & { id: string | null }) | null = draft
    ? { id: draft.memberId, name: draft.memberName ?? "", phone: draft.memberPhone, note: draft.memberNote, photoVersion: draft.memberPhotoVersion }
    : (presetMember ?? null);
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoKey, setPhotoKey] = useState(0);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [code, setCode] = useState(draft?.codeText ?? "");
  const [amount, setAmount] = useState(draft?.amount ? formatThb(new Decimal(draft.amount)) : "");
  const [method, setMethod] = useState<Method>(draft?.method === "transfer" ? "transfer" : "cash");
  const [accountId, setAccountId] = useState(draft?.financialAccountId ?? "");
  const [slip, setSlip] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const saleId = useRef(draft?.id ?? null);
  const listId = "member-code-choices";
  const photoUrl = initial?.id ? memberPhotoUrl(initial.id, initial.photoVersion) : null;

  const problems: FieldProblem[] = [
    ...(errors.name ? [{ id: "sale-name", message: errors.name }] : []),
    ...(errors.photo ? [{ id: "sale-photo", message: errors.photo }] : []),
    ...(errors.code ? [{ id: "sale-code", message: errors.code }] : []),
    ...(errors.amount ? [{ id: "sale-amount", message: errors.amount }] : []),
    ...(errors.account ? [{ id: "sale-account", message: errors.account }] : []),
    ...(errors.slip ? [{ id: "sale-slip", message: errors.slip }] : []),
  ];

  async function photoCall(memberId: string, init: RequestInit): Promise<string | null> {
    const response = await fetch(memberPhotoEndpoint(memberId), init);
    const reply = (await response.json().catch(() => null)) as Reply;
    return response.ok && reply?.ok ? null : (reply?.message ?? "จัดการรูปไม่สำเร็จ กรุณาลองอีกครั้ง");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    const value = parseMoneyInput(amount);
    const next: Errors = {};
    if (!saveOnly && name.trim().length === 0) next.name = "กรุณากรอกชื่อสมาชิก";
    if (photo && !TYPES.includes(photo.type)) next.photo = "รับเฉพาะรูป JPEG หรือ PNG";
    else if (photo && photo.size > MAX_BYTES) next.photo = "รูปใหญ่เกิน 10 MB กรุณาเลือกรูปที่เล็กกว่านี้";
    if (!/^[0-9]{1,8}$/.test(code.trim())) next.code = "รหัสต้องเป็นตัวเลข 0-9 ความยาว 1-8 หลัก";
    if (value === null || value.lte(0)) next.amount = "กรอกยอดเงินที่รับเป็นตัวเลขมากกว่า 0";
    if (method === "transfer" && accountId === "") next.account = "กรุณาเลือกบัญชีธนาคาร";
    if (method === "transfer" && !slip && !draft) next.slip = "การโอนต้องเลือกสลิปก่อนส่งตรวจสอบ";
    setErrors(next);
    if (Object.keys(next).length > 0 || value === null) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      if (saleId.current === null) {
        const created = await createSaleAction();
        if (!created.ok) return setFailure(created.message);
        saleId.current = created.id;
      }
      const saved = await saveSaleAction({
        id: saleId.current,
        ...(presetMember && !draft ? { memberId: presetMember.id } : {}),
        ...(saveOnly
          ? {}
          : { member: { name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}) } }),
        code: code.trim(),
        amount: toDb(value),
        method,
        financialAccountId: method === "transfer" ? accountId : null,
      });
      if (!saved.ok) return setFailure(saved.message);
      if (!saveOnly && saved.memberId) {
        if (photo) {
          const body = new FormData();
          body.set("file", photo);
          const problem = await photoCall(saved.memberId, { method: "POST", body });
          if (problem) return setFailure(`บันทึกข้อมูลแล้ว แต่ ${problem}`);
          setPhoto(null);
          setPhotoKey((key) => key + 1);
        } else if (removePhoto) {
          const problem = await photoCall(saved.memberId, { method: "DELETE" });
          if (problem) return setFailure(`บันทึกข้อมูลแล้ว แต่ ${problem}`);
        }
      }
      if (slip) {
        const body = new FormData();
        body.set("file", slip);
        const response = await fetch(`/app/members/${saleId.current}/proof`, { method: "POST", body });
        const reply = (await response.json().catch(() => null)) as Reply;
        if (!response.ok || !reply?.ok) return setFailure(reply?.message ?? "อัปโหลดสลิปไม่สำเร็จ");
        setSlip(null);
      }
      if (!saveOnly) {
        const sent = await actSaleAction({ id: saleId.current, action: "submit" });
        if (!sent.ok) return setFailure(sent.message);
      }
      router.push(`/app/members/${saleId.current}`);
      router.refresh();
    } catch {
      setFailure(NETWORK);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        {saveOnly ? null : (
          <>
            <TextField
              id="sale-name"
              label="ชื่อสมาชิก"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              autoComplete="off"
              maxLength={200}
              error={errors.name}
            />
            <TextField
              label="เบอร์โทรศัพท์"
              helper="ไม่บังคับ"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              autoComplete="off"
              maxLength={50}
            />
            <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" maxLength={1000} />
            {photoUrl && !removePhoto ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next */}
                <img src={photoUrl} alt="รูปถ่ายสมาชิกตอนนี้" width={96} height={96} />
                <Button variant="secondary" icon={Trash2} onClick={() => setRemovePhoto(true)}>
                  ลบรูปเมื่อบันทึก
                </Button>
              </div>
            ) : null}
            <TextField
              key={photoKey}
              id="sale-photo"
              label="รูปถ่ายสมาชิก"
              helper="ไม่บังคับ รับเฉพาะ JPEG หรือ PNG ไม่เกิน 10 MB"
              type="file"
              accept="image/jpeg,image/png"
              error={errors.photo}
              onChange={(e) => {
                setPhoto(e.target.files?.[0] ?? null);
                setErrors((prev) => ({ ...prev, photo: undefined }));
                if (e.target.files?.[0]) setRemovePhoto(false);
              }}
            />
            {photo ? (
              <Button
                variant="secondary"
                icon={Trash2}
                onClick={() => {
                  setPhoto(null);
                  setPhotoKey((key) => key + 1);
                }}
              >
                ไม่ใช้รูปที่เลือก
              </Button>
            ) : null}
          </>
        )}
        <TextField
          id="sale-code"
          label="รหัสสมาชิก"
          helper="เลือกจากรหัสที่ว่าง หรือพิมพ์ตัวเลขใหม่ 1-8 หลัก (เลข 0 นำหน้าถือเป็นคนละรหัสกับเลขที่ไม่มี 0)"
          value={code}
          list={listId}
          inputMode="numeric"
          maxLength={8}
          autoComplete="off"
          onChange={(e) => {
            setCode(e.target.value);
            setErrors((prev) => ({ ...prev, code: undefined }));
          }}
          error={errors.code}
        />
        <datalist id={listId}>
          {codeChoices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
        <MoneyField id="sale-amount" label="ยอดเงินที่รับ (บาท)" value={amount} onChange={setAmount} error={errors.amount} />
        <SelectField
          id="sale-method"
          label="วิธีรับเงิน"
          value={method}
          options={[
            { value: "cash", label: "เงินสด" },
            { value: "transfer", label: "โอนเงิน" },
          ]}
          onChange={(e) => {
            const next = e.target.value === "transfer" ? "transfer" : "cash";
            setMethod(next);
            if (next === "cash") setAccountId("");
          }}
        />
        {method === "transfer" ? (
          <SelectField
            id="sale-account"
            label="บัญชีธนาคาร"
            value={accountId}
            options={[
              { value: "", label: "เลือกบัญชี" },
              ...accounts.filter((a) => a.type === "bank").map((a) => ({ value: a.id, label: a.name })),
            ]}
            onChange={(e) => {
              setAccountId(e.target.value);
              setErrors((prev) => ({ ...prev, account: undefined }));
            }}
            error={errors.account}
          />
        ) : null}
        {method === "transfer" ? (
          <TextField
            id="sale-slip"
            label="สลิปการโอน"
            type="file"
            onChange={(e) => {
              setSlip(e.target.files?.[0] ?? null);
              setErrors((prev) => ({ ...prev, slip: undefined }));
            }}
            error={errors.slip}
          />
        ) : null}
        <Button type="submit" icon={saveOnly ? Save : Send} pending={pending}>
          {saveOnly ? "บันทึกการแก้ไข" : "ส่งตรวจสอบ"}
        </Button>
      </form>
    </Card>
  );
}
