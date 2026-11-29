"use client";

import { UserPlus } from "lucide-react";
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { TextField } from "@/ui/TextField";
import { createDonorAction, searchDonorAction } from "./actions";
import styles from "./donation-form.module.css";

type Choice = { id: string; name: string };

export type DonorComboHandle = { resolve: () => Promise<string | null> };

export const DonorCombo = forwardRef<DonorComboHandle, {
  donors: Choice[];
  donorId: string;
  query: string;
  onQuery: (value: string) => void;
  onPick: (donor: Choice) => void;
}>(function DonorCombo({ donors, donorId, query, onQuery, onPick }, ref) {
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Choice[]>(donors);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const pickedName = useRef(donorId ? query : "");

  const name = query.trim();
  const exact = rows.filter((row) => row.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
  const canAdd = name.length > 0 && exact.length === 0;
  const options = canAdd ? [...rows, { id: "new", name }] : rows;

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      if (name === "") {
        if (!cancelled) setRows(donors);
        return;
      }
      const result = await searchDonorAction({ q: name }).catch(() => null);
      if (!cancelled && result?.ok) setRows(result.rows);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [name, donors]);

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useImperativeHandle(ref, () => ({
    async resolve() {
      const typed = query.trim();
      if (typed === "") return null;
      if (donorId && pickedName.current.trim().toLocaleLowerCase() === typed.toLocaleLowerCase()) return donorId;
      const matches = rows.filter((row) => row.name.trim().toLocaleLowerCase() === typed.toLocaleLowerCase());
      if (matches.length === 1) {
        pickedName.current = matches[0].name;
        onPick(matches[0]);
        return matches[0].id;
      }
      if (matches.length > 1) {
        setFailure("มีชื่อนี้หลายคน กรุณาเลือกจากรายการ");
        setOpen(true);
        return null;
      }
      setAdding(true);
      setFailure(null);
      try {
        const created = await createDonorAction({ name: typed });
        if (!created.ok) {
          setFailure(created.message);
          return null;
        }
        const donor = { id: created.id, name: typed };
        pickedName.current = typed;
        onPick(donor);
        return created.id;
      } catch {
        setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
        return null;
      } finally {
        setAdding(false);
      }
    },
  }));

  async function choose(option: Choice) {
    if (option.id !== "new") {
      pickedName.current = option.name;
      onPick(option);
      setOpen(false);
      return;
    }
    setAdding(true);
    setFailure(null);
    try {
      const created = await createDonorAction({ name: option.name });
      if (!created.ok) {
        setFailure(created.message);
        return;
      }
      const donor = { id: created.id, name: option.name };
      setRows((current) => [donor, ...current.filter((row) => row.id !== donor.id)]);
      pickedName.current = donor.name;
      onPick(donor);
      setOpen(false);
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      setAdding(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(options.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Enter" && open && options[active]) {
      event.preventDefault();
      void choose(options[active]);
    }
  }

  return (
    <div className={styles.combo} ref={boxRef}>
      <TextField
        id="donation-donor"
        label="ผู้บริจาค"
        helper="พิมพ์เพื่อค้นหา ถ้ายังไม่มีชื่อนี้ให้เลือกเพิ่มชื่อ"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        value={query}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          onQuery(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul id={listId} className={styles.comboList} role="listbox">
          {options.length === 0 ? <li className={styles.comboEmpty}>{name === "" ? "พิมพ์ชื่อเพื่อค้นหาหรือเพิ่มชื่อใหม่" : "ไม่พบชื่อ เลือกเพิ่มชื่อด้านล่างได้"}</li> : null}
          {options.map((option, index) => (
            <li key={option.id === "new" ? `new-${option.name}` : option.id} role="presentation">
              <button
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={option.id === donorId || index === active}
                className={index === active ? styles.comboActive : styles.comboOption}
                disabled={adding}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void choose(option)}
              >
                {option.id === "new" ? (
                  <>
                    <UserPlus size={20} aria-hidden="true" />
                    เพิ่มชื่อ {option.name}
                  </>
                ) : (
                  option.name
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {failure ? <p className={styles.comboError}>{failure}</p> : null}
    </div>
  );
});
