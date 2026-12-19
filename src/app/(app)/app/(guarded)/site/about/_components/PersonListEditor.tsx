"use client";

import { ChevronDown, ChevronUp, ClipboardList, Plus, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import { ABOUT_LIMITS, parsePersonLines } from "@/modules/site-content/about";
import type { AboutPerson } from "@/modules/site-content/about";
import { Button } from "@/ui/Button";
import { TextAreaField } from "@/ui/TextAreaField";
import siteStyles from "../../site.module.css";
import styles from "./about-admin.module.css";

const COLLAPSE_ABOVE = 10;

/** ตัวจัดการรายชื่อบุคคลภายในชุดคณะกรรมการหรือกลุ่มทำเนียบ รองรับเพิ่มทีละคน เรียงลำดับ และวางหลายบรรทัด */
export function PersonListEditor({
  groupLabel,
  members,
  disabled,
  onChange,
}: {
  groupLabel: string;
  members: AboutPerson[];
  disabled: boolean;
  onChange: (next: AboutPerson[]) => void;
}) {
  const baseId = useId();
  /** รายชื่อยาวพับไว้ก่อนเพื่อให้ฟอร์มไม่ยาวเกินไป ผู้ใช้กางเองได้ */
  const [listOpen, setListOpen] = useState(() => members.length <= COLLAPSE_ABOVE);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkError, setBulkError] = useState<string | null>(null);

  function updateMember(index: number, patch: Partial<AboutPerson>) {
    onChange(members.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function moveMember(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= members.length) return;
    const next = [...members];
    const current = next[index]!;
    next[index] = next[target]!;
    next[target] = current;
    onChange(next);
  }

  function removeMember(index: number) {
    onChange(members.filter((_, i) => i !== index));
  }

  function addBulk() {
    const parsed = parsePersonLines(bulkText);
    if (parsed.length === 0) {
      setBulkError("กรุณาวางรายชื่ออย่างน้อย 1 บรรทัด");
      return;
    }
    if (members.length + parsed.length > ABOUT_LIMITS.membersPerGroup) {
      setBulkError(`รวมรายชื่อได้ไม่เกิน ${ABOUT_LIMITS.membersPerGroup} รายชื่อต่อกลุ่ม`);
      return;
    }
    onChange([...members, ...parsed]);
    setListOpen(true);
    setBulkText("");
    setBulkError(null);
    setBulkOpen(false);
  }

  return (
    <div className={`${styles.stack} ${styles.personBlock}`}>
      <div className={styles.personHead}>
        <p className={styles.personCount}>
          รายชื่อใน{groupLabel} ({members.length} / {ABOUT_LIMITS.membersPerGroup} รายชื่อ)
        </p>
        {members.length > 0 ? (
          <Button
            variant="secondary"
            icon={listOpen ? ChevronUp : ChevronDown}
            aria-expanded={listOpen}
            onClick={() => setListOpen((open) => !open)}
          >
            {listOpen ? "ซ่อนรายชื่อ" : "แสดงรายชื่อ"}
          </Button>
        ) : null}
      </div>
      {members.length > 0 && listOpen ? (
        <div className={styles.personTable}>
          <div className={styles.personTableHead} aria-hidden="true">
            <span className={styles.personColCenter}>#</span>
            <span>ชื่อ-สกุล</span>
            <span>ตำแหน่ง (ถ้ามี)</span>
            <span className={styles.personColRight}>จัดการ</span>
          </div>
          <ul className={styles.personList}>
            {members.map((member, index) => {
              const nameId = `${baseId}-name-${index}`;
              const roleId = `${baseId}-role-${index}`;
              return (
                <li key={index} className={styles.personRow}>
                  <span className={styles.personIndex} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className={styles.personField}>
                    <label htmlFor={nameId} className={styles.personMobileLabel}>
                      ชื่อ-สกุล ลำดับที่ {index + 1}
                    </label>
                    <input
                      id={nameId}
                      type="text"
                      className={styles.personInput}
                      placeholder="ระบุชื่อ-สกุล"
                      value={member.name}
                      disabled={disabled}
                      autoComplete="off"
                      onChange={(e) => updateMember(index, { name: e.target.value })}
                    />
                  </div>
                  <div className={styles.personField}>
                    <label htmlFor={roleId} className={styles.personMobileLabel}>
                      ตำแหน่ง ลำดับที่ {index + 1} (ถ้ามี)
                    </label>
                    <input
                      id={roleId}
                      type="text"
                      className={styles.personInput}
                      placeholder="ตำแหน่ง (ถ้ามี)"
                      value={member.role}
                      disabled={disabled}
                      autoComplete="off"
                      onChange={(e) => updateMember(index, { role: e.target.value })}
                    />
                  </div>
                  <div className={styles.personControls}>
                    <div className={styles.moveGroup}>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label="เลื่อนขึ้น"
                        title="เลื่อนขึ้น"
                        disabled={disabled || index === 0}
                        onClick={() => moveMember(index, -1)}
                      >
                        <ChevronUp size={16} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label="เลื่อนลง"
                        title="เลื่อนลง"
                        disabled={disabled || index === members.length - 1}
                        onClick={() => moveMember(index, 1)}
                      >
                        <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                      aria-label="ลบ"
                      title="ลบรายชื่อนี้"
                      disabled={disabled}
                      onClick={() => removeMember(index)}
                    >
                      <Trash2 size={15} strokeWidth={2.1} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : members.length === 0 ? (
        <p className={siteStyles.note}>ยังไม่มีรายชื่อในกลุ่มนี้</p>
      ) : null}

      {bulkOpen ? (
        <div className={styles.bulkBox}>
          <TextAreaField
            label={`วางรายชื่อหลายบรรทัดสำหรับ${groupLabel}`}
            rows={5}
            value={bulkText}
            error={bulkError ?? undefined}
            disabled={disabled}
            onChange={(e) => {
              setBulkText(e.target.value);
              setBulkError(null);
            }}
          />
          <div className={styles.rowActions}>
            <Button icon={Plus} disabled={disabled} onClick={addBulk}>
              เพิ่มรายชื่อทั้งหมด
            </Button>
            <Button
              variant="secondary"
              icon={X}
              disabled={disabled}
              onClick={() => {
                setBulkOpen(false);
                setBulkError(null);
              }}
            >
              ปิดช่องวางรายชื่อ
            </Button>
          </div>
        </div>
      ) : null}

      <div className={styles.rowActions}>
        <Button
          variant="secondary"
          icon={Plus}
          disabled={disabled || members.length >= ABOUT_LIMITS.membersPerGroup}
          onClick={() => {
            onChange([...members, { name: "", role: "" }]);
            setListOpen(true);
          }}
        >
          เพิ่มรายชื่อ
        </Button>
        {!bulkOpen ? (
          <Button
            variant="secondary"
            icon={ClipboardList}
            disabled={disabled || members.length >= ABOUT_LIMITS.membersPerGroup}
            onClick={() => setBulkOpen(true)}
          >
            วางรายชื่อหลายบรรทัด
          </Button>
        ) : null}
      </div>
    </div>
  );
}
