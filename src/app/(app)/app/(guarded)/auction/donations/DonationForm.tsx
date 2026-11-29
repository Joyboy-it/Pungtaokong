"use client";

import Decimal from "decimal.js";
import { ArrowRightLeft, Banknote, Heart, Landmark, MessageCircle, RotateCcw, Save, Send, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatThb, toDb } from "@/lib/money";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { actDonationAction, createDonationAction, saveDonationAction } from "./actions";
import { DonorCombo } from "./DonorCombo";
import type { DonorComboHandle } from "./DonorCombo";
import styles from "./donation-form.module.css";

type Choice = { id: string; name: string };
type Method = "cash" | "transfer";
type Draft = {
  id: string;
  donorId: string | null;
  amount: string | null;
  method: string | null;
  financialAccountId: string | null;
  note: string | null;
  donorName?: string | null;
};

const NOTE_MAX = 200;
const METHODS: { value: Method; label: string; icon: typeof Banknote }[] = [
  { value: "cash", label: "เงินสด", icon: Banknote },
  { value: "transfer", label: "โอนเงิน", icon: ArrowRightLeft },
];

export function DonationForm({
  draft,
  donors,
  accounts,
  saveOnly = false,
}: {
  draft?: Draft;
  donors: Choice[];
  accounts: { id: string; name: string; type: "cash" | "bank" }[];
  /** แก้รายการที่ส่งตรวจแล้วแต่ยังไม่ลงบัญชี บันทึกอย่างเดียว ไม่ส่งตรวจซ้ำ */
  saveOnly?: boolean;
}) {
  const router = useRouter();
  const donorBox = useRef<DonorComboHandle>(null);
  const [donorId, setDonorId] = useState(draft?.donorId ?? "");
  const [query, setQuery] = useState(donors.find((donor) => donor.id === draft?.donorId)?.name ?? draft?.donorName ?? "");
  const [anonymous, setAnonymous] = useState(Boolean(draft) && draft?.donorId === null);
  const [amount, setAmount] = useState(draft?.amount ? formatThb(new Decimal(draft.amount)) : "");
  const [method, setMethod] = useState<Method | null>(draft?.method === "cash" || draft?.method === "transfer" ? draft.method : null);
  const [accountId, setAccountId] = useState(draft?.financialAccountId ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const id = useRef(draft?.id ?? null);

  const accountChoices = accounts.filter((account) => account.type === "bank");

  function chooseMethod(next: Method) {
    setMethod(next);
    const kept = accounts.some((account) => account.id === accountId && account.type === (next === "transfer" ? "bank" : "cash"));
    if (next !== "transfer" || !kept) setAccountId("");
  }

  function clearForm() {
    if (busy.current) return;
    setDonorId("");
    setQuery("");
    setAnonymous(false);
    setAmount("");
    setMethod(null);
    setAccountId("");
    setNote("");
    setFile(null);
    setFileKey((key) => key + 1);
    setFailure(null);
  }

  async function persist() {
    if (busy.current) return;
    setFailure(null);
    const value = parseMoneyInput(amount);
    let chosenId = donorId;
    if (!anonymous) {
      const chosen = await donorBox.current?.resolve();
      if (!chosen) {
        if (query.trim() === "") setFailure("กรุณาเลือกผู้บริจาค หรือเลือกไม่ระบุชื่อ");
        return;
      }
      chosenId = chosen;
    }
    if (value === null || value.lte(0) || method === null) {
      setFailure("กรอกยอดเงิน และวิธีรับเงินให้ครบก่อน");
      return;
    }
    if (method === "transfer" && accountId === "") {
      setFailure("กรุณาเลือกบัญชีธนาคาร");
      return;
    }
    if (method === "transfer" && !file && !draft) {
      setFailure("การโอนต้องเลือกสลิปก่อนส่งตรวจสอบ");
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      if (id.current === null) {
        const created = await createDonationAction();
        if (!created.ok) return setFailure(created.message);
        id.current = created.id;
      }
      const saved = await saveDonationAction({
        id: id.current,
        donorId: anonymous ? null : chosenId || null,
        amount: toDb(value),
        method,
        financialAccountId: method === "transfer" ? accountId : null,
        note,
      });
      if (!saved.ok) return setFailure(saved.message);
      if (file) {
        const body = new FormData();
        body.set("file", file);
        const response = await fetch(`/app/auction/donations/${id.current}/proof`, { method: "POST", body });
        const reply = (await response.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
        if (!response.ok || !reply?.ok) return setFailure(reply?.message ?? "อัปโหลดสลิปไม่สำเร็จ");
        setFile(null);
      }
      if (!saveOnly) {
        const sent = await actDonationAction({ id: id.current, action: "submit" });
        if (!sent.ok) return setFailure(sent.message);
      }
      router.push(`/app/auction/donations/${id.current}`);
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
      <div className={styles.sheet}>
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <fieldset className={styles.group}>
          <legend className={styles.sectionLabel}>
            <UserRound size={22} aria-hidden="true" />
            ประเภทการทำบุญ
          </legend>
          <div className={styles.choices}>
            <label className={styles.choice}>
              <input type="radio" name="donor-kind" checked={!anonymous} onChange={() => setAnonymous(false)} />
              <Landmark size={22} aria-hidden="true" />
              <span className={styles.choiceText}>
                <strong>ระบุชื่อ</strong>
                <small>ค้นหาหรือพิมพ์ชื่อใหม่</small>
              </span>
            </label>
            <label className={styles.choice}>
              <input type="radio" name="donor-kind" checked={anonymous} onChange={() => { setAnonymous(true); setDonorId(""); }} />
              <UserRound size={22} aria-hidden="true" />
              <span className={styles.choiceText}>
                <strong>ไม่ระบุชื่อ</strong>
                <small>ขอร่วมทำบุญตามจิตศรัทธา</small>
              </span>
            </label>
          </div>
        </fieldset>
        {anonymous ? null : (
          <DonorCombo
            ref={donorBox}
            donors={donors}
            donorId={donorId}
            query={query}
            onQuery={(value) => {
              setQuery(value);
              setDonorId("");
            }}
            onPick={(donor) => {
              setDonorId(donor.id);
              setQuery(donor.name);
            }}
          />
        )}
        <MoneyField id="donation-amount" label="จำนวนเงิน (บาท)" value={amount} onChange={setAmount} />
        <fieldset className={styles.group}>
          <legend className={styles.sectionLabel}>
            <Heart size={22} aria-hidden="true" />
            วิธีรับเงิน
          </legend>
          <div className={styles.methods}>
            {METHODS.map((item) => (
              <label key={item.value} className={styles.pill}>
                <input type="radio" name="donation-method" checked={method === item.value} onChange={() => chooseMethod(item.value)} />
                <item.icon size={22} aria-hidden="true" />
                <span className={styles.pillText}>{item.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {method === "transfer" ? (
          <SelectField
            id="donation-account"
            label="บัญชีธนาคาร"
            value={accountId}
            options={[{ value: "", label: "เลือกบัญชี" }, ...accountChoices.map((account) => ({ value: account.id, label: account.name }))]}
            onChange={(e) => setAccountId(e.target.value)}
          />
        ) : null}
        {method === "transfer" ? (
          <TextField key={fileKey} id="donation-slip" label="สลิปการโอน" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        ) : null}
        <div className={styles.note}>
          <label className={styles.sectionLabel} htmlFor="donation-note">
            <MessageCircle size={22} aria-hidden="true" />
            หมายเหตุ (ถ้ามี)
          </label>
          <textarea
            id="donation-note"
            value={note}
            maxLength={NOTE_MAX}
            autoComplete="off"
            placeholder="ระบุหมายเหตุเพิ่มเติม..."
            onChange={(e) => setNote(e.target.value)}
          />
          <p className={styles.count}>
            {note.length}/{NOTE_MAX}
          </p>
        </div>
        <div className={styles.actions}>
          <Button className={styles.bigAction} variant="secondary" icon={RotateCcw} disabled={pending} onClick={clearForm}>
            ล้างข้อมูล
          </Button>
          <Button className={styles.bigAction} icon={saveOnly ? Save : Send} pending={pending} onClick={() => persist()}>
            {saveOnly ? "บันทึกการแก้ไข" : "ส่งตรวจสอบ"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
