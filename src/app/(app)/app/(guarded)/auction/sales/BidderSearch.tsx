"use client";

import { Check, UserPlus, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import { LinkButton } from "@/ui/LinkButton";
import { TextField } from "@/ui/TextField";
import { searchBiddersAction } from "../actions";
import type { BidderChoice } from "../actions";
import styles from "./sale-counter.module.css";

/** รอหลังหยุดพิมพ์ก่อนค้น กันยิงคำขอทุกตัวอักษร */
const SEARCH_DELAY_MS = 250;
const LIST_ID = "sale-bidder-list";
const optionId = (index: number) => `${LIST_ID}-${index}`;
const detail = (row: BidderChoice) => [row.code, row.phone].filter(Boolean).join(" · ");

type Props = {
  selected: BidderChoice | null;
  /** รายชื่อเริ่มต้นที่แสดงเมื่อช่องว่าง */
  initial: BidderChoice[];
  onSelect: (bidder: BidderChoice) => void;
  error?: string | undefined;
  /** ลิงก์ "เพิ่มผู้ประมูลใหม่" พากลับมาที่ฟอร์มนี้พร้อมผู้ประมูลที่เพิ่ม */
  addHref: string;
};

/** การ์ดผู้ประมูลใบเดียว: ช่องเดียวที่พิมพ์ค้น (ชื่อ รหัส หรือเบอร์โทร) แล้วเลือกจากรายการที่ขึ้นใต้ช่อง ไม่ต้องกดปุ่มค้นหา
 *  เลือกแล้วช่องแสดงชื่อ มีรหัสกับเบอร์โทรใต้ช่อง (รูปแบบ combobox: ใช้ลูกศร Enter Esc ได้) */
export function BidderSearch({ selected, initial, onSelect, error, addHref }: Props) {
  const [text, setText] = useState(selected?.name ?? "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<BidderChoice[]>(initial);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  /** ยกเลิกคำค้นที่รออยู่หรือกำลังค้น และกลับไปรายชื่อเริ่มต้น */
  function reset() {
    if (timer.current) clearTimeout(timer.current);
    latest.current += 1;
    setQuery("");
    setRows(initial);
    setPending(false);
    setFailure(null);
    setActive(-1);
  }

  function search(value: string) {
    reset();
    if (value === "") return;
    const mine = latest.current;
    setQuery(value);
    setPending(true);
    timer.current = setTimeout(async () => {
      try {
        const result = await searchBiddersAction({ q: value });
        if (mine !== latest.current) return;
        if (result.ok) setRows(result.rows);
        else setFailure(result.message);
      } catch {
        if (mine === latest.current) setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
      } finally {
        if (mine === latest.current) setPending(false);
      }
    }, SEARCH_DELAY_MS);
  }

  function choose(row: BidderChoice) {
    reset();
    setText(row.name);
    setOpen(false);
    onSelect(row);
  }

  /** ปิดรายการและเอาชื่อผู้ที่เลือกไว้กลับมาใส่ช่อง (ถ้ายังไม่เลือกให้ว่าง) */
  function cancel() {
    reset();
    setText(selected?.name ?? "");
    setOpen(false);
  }

  function changed(e: ChangeEvent<HTMLInputElement>) {
    setText(e.target.value);
    setOpen(true);
    search(e.target.value.trim());
  }

  function leave(e: FocusEvent<HTMLDivElement>) {
    if (!box.current?.contains(e.relatedTarget as Node | null)) cancel();
  }

  const listed = open && !pending && !failure && rows.length > 0;

  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (rows.length === 0 || pending) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + rows.length) % rows.length);
    } else if (e.key === "Enter" && listed) {
      const index = active >= 0 ? active : rows.length === 1 ? 0 : -1;
      if (index >= 0) {
        e.preventDefault();
        choose(rows[index] as BidderChoice);
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      cancel();
    }
  }

  return (
    <div className={styles.partyCard} ref={box} onBlur={leave}>
      <span className={styles.partyIcon}>
        <UserRound size={26} strokeWidth={2} aria-hidden="true" />
      </span>
      <div className={styles.partyField}>
        <div className={styles.comboWrap}>
          <TextField
            id="sale-bidder"
            label="ผู้ประมูล"
            placeholder="พิมพ์ชื่อ รหัส หรือเบอร์โทร"
            value={text}
            error={error}
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls={listed ? LIST_ID : undefined}
            aria-activedescendant={listed && active >= 0 ? optionId(active) : undefined}
            autoComplete="off"
            onChange={changed}
            onFocus={(e) => {
              setOpen(true);
              e.target.select();
            }}
            onClick={() => setOpen(true)}
            onKeyDown={keys}
          />
          {open ? (
            <div className={styles.comboPopup} onMouseDown={(e) => e.preventDefault()}>
              {failure ? (
                <p role="alert" className={styles.comboNote}>
                  {failure}
                </p>
              ) : pending ? (
                <p aria-live="polite" className={styles.comboNote}>
                  กำลังค้นหา…
                </p>
              ) : rows.length === 0 ? (
                <p className={styles.comboNote}>{query ? `ไม่พบผู้ประมูลที่ตรงกับ “${query}” ลองค้นด้วยคำอื่น หรือเพิ่มผู้ประมูลใหม่` : "ยังไม่มีผู้ประมูลในทะเบียน เพิ่มผู้ประมูลใหม่ได้เลย"}</p>
              ) : (
                <ul id={LIST_ID} role="listbox" aria-label="ผู้ประมูล" className={styles.comboList}>
                  {rows.map((row, index) => (
                    <li
                      key={row.id}
                      id={optionId(index)}
                      role="option"
                      aria-selected={row.id === selected?.id}
                      className={index === active ? `${styles.comboOption} ${styles.comboActive}` : styles.comboOption}
                      onClick={() => choose(row)}
                    >
                      <span className={styles.comboName}>{row.name}</span>
                      <span className={styles.comboDetail}>{detail(row)}</span>
                      {row.id === selected?.id ? <Check size={20} strokeWidth={2.5} aria-hidden="true" className={styles.comboCheck} /> : null}
                    </li>
                  ))}
                </ul>
              )}
              <div className={styles.addBidder}>
                <LinkButton href={addHref} icon={UserPlus} variant="secondary">
                  เพิ่มผู้ประมูลใหม่
                </LinkButton>
              </div>
            </div>
          ) : null}
        </div>
        {selected ? <p className={styles.partySub}>{detail(selected)}</p> : null}
      </div>
    </div>
  );
}
