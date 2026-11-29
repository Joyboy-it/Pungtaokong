"use client";

import { Briefcase, Car, FolderTree, Hammer, HeartHandshake, Landmark, PartyPopper, Utensils, Wrench, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createElement, useState } from "react";
import styles from "../../expenses.module.css";
import { groupCategories } from "./category-board";
import type { BoardCategory } from "./category-board";

const ALL = "ทั้งหมด";
const TONES = ["blue", "green", "amber", "violet", "rose"] as const;

const GROUP_ICONS: Record<string, LucideIcon> = {
  ค่าใช้จ่ายสำนักงาน: Briefcase,
  ค่าสาธารณูปโภค: Zap,
  ค่าเดินทาง: Car,
  ค่าอาหารและรับรอง: Utensils,
  ค่าจ้างและบริการ: Wrench,
  ค่าซ่อมบำรุง: Hammer,
  ค่าใช้จ่ายกิจกรรม: PartyPopper,
  ค่าใช้จ่ายเพื่อสาธารณประโยชน์: HeartHandshake,
  ค่าใช้จ่ายบริหาร: Landmark,
};

function iconFor(name: string): LucideIcon {
  return GROUP_ICONS[name] ?? FolderTree;
}

type Props = {
  categories: BoardCategory[];
  onAdd: (id: string) => void;
  /** จำนวนบรรทัดในบิลของแต่ละหมวด ใช้โชว์ป้าย "ในบิล" บนปุ่ม */
  counts?: Record<string, number>;
};

export function CategoryBoard({ categories, onAdd, counts = {} }: Props) {
  const groups = groupCategories(categories);
  const [groupName, setGroupName] = useState(ALL);
  // ทุกหมวดเป็นหมวดเดี่ยว (ชื่อกลุ่มเท่ากับชื่อปุ่ม) ไม่ต้องมีแถบกลุ่มซ้ำกับปุ่ม
  const nested = groups.some((group) => group.tiles.length > 1 || group.tiles[0]?.name !== group.name);
  const entries = groups.flatMap((group, index) =>
    group.tiles.map((tile) => ({ tile, group: group.name, tone: TONES[index % TONES.length] as string })),
  );
  const shown = nested && groupName !== ALL ? entries.filter((entry) => entry.group === groupName) : entries;

  return (
    <div className={nested ? `${styles.board} ${styles.boardNested}` : styles.board}>
      {nested ? (
        <div className={styles.rail} role="group" aria-label="หมวดหลัก">
          <GroupButton name={ALL} pressed={groupName === ALL} onClick={() => setGroupName(ALL)} />
          {groups.map((group) => (
            <GroupButton key={group.name} name={group.name} pressed={groupName === group.name} onClick={() => setGroupName(group.name)} />
          ))}
        </div>
      ) : null}
      <div className={styles.tilePane}>
        <div className={styles.tiles} role="group" aria-label="รายการหมวด">
          {categories.length === 0 ? <p className={styles.lead}>ยังไม่มีหมวดรายจ่าย</p> : null}
          {shown.map(({ tile, group, tone }) => {
            const inBill = counts[tile.id] ?? 0;
            return (
              <button key={tile.id} type="button" className={styles.tile} onClick={() => onAdd(tile.id)} aria-label={tile.label}>
                {inBill > 0 ? (
                  <span className={styles.inBill} aria-hidden="true">
                    {`ในบิล ${inBill}`}
                  </span>
                ) : null}
                <span className={styles.tileIcon} data-tone={tone}>
                  {createElement(iconFor(group), { size: 28, strokeWidth: 2, "aria-hidden": true })}
                </span>
                <span className={styles.tileName}>{tile.name}</span>
                {nested && groupName === ALL && tile.name !== group ? <span className={styles.tileGroup}>{group}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function GroupButton({ name, pressed, onClick }: { name: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" className={pressed ? styles.railOn : styles.railOff} aria-pressed={pressed} onClick={onClick}>
      {createElement(iconFor(name), { size: 28, strokeWidth: 2, "aria-hidden": true })}
      <span>{name}</span>
    </button>
  );
}
