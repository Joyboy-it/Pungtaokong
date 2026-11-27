"use client";

import { Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { searchBiddersAction } from "../../../actions";
import type { BidderChoice } from "../../../actions";
import styles from "../../../auction.module.css";

type Props = {
  selected: BidderChoice | null;
  initial: BidderChoice[];
  onSelect: (bidder: BidderChoice) => void;
  error?: string;
  /** ลิงก์ "เพิ่มผู้ประมูลใหม่" พากลับมาที่ฟอร์มนี้พร้อมผู้ประมูลที่เพิ่ม */
  addHref: string;
};

/** เลือกผู้ประมูลด้วยการค้นหา (ชื่อ รหัส หรือเบอร์โทร) แทนรายการยาวทั้งหมด */
export function BidderPicker({ selected, initial, onSelect, error, addHref }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<BidderChoice[]>(initial);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function search() {
    setPending(true);
    setFailure(null);
    try {
      const result = await searchBiddersAction({ q: q.trim() });
      if (result.ok) setResults(result.rows);
      else setFailure(result.message);
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      setPending(false);
    }
  }

  const shown = selected && !results.some((row) => row.id === selected.id) ? [selected, ...results] : results;
  const byId = new Map(shown.map((row) => [row.id, row]));

  return (
    <div>
      <div className={styles.inline}>
        <TextField
          label="ค้นหาผู้ประมูล"
          helper="พิมพ์ชื่อ รหัส หรือเบอร์โทร แล้วกดค้นหา"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
          autoComplete="off"
        />
        <Button icon={Search} variant="secondary" pending={pending} onClick={search}>
          ค้นหา
        </Button>
      </div>
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      {shown.length === 0 ? (
        <p className={styles.empty}>ไม่พบผู้ประมูลที่ตรงกับคำค้น ลองค้นด้วยคำอื่น หรือเพิ่มผู้ประมูลใหม่</p>
      ) : (
        <RadioCards
          name="sale-bidder"
          id="sale-bidder"
          legend="ผู้ประมูล"
          value={selected?.id ?? null}
          options={shown.map((row) => ({ value: row.id, label: row.name, hint: [row.code, row.phone].filter(Boolean).join(" · ") }))}
          onChange={(value) => {
            const found = byId.get(value);
            if (found) onSelect(found);
          }}
          error={error}
        />
      )}
      <div className={styles.actions}>
        <LinkButton href={addHref} icon={UserPlus} variant="secondary">
          เพิ่มผู้ประมูลใหม่
        </LinkButton>
      </div>
    </div>
  );
}
