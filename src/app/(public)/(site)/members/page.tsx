import { ArrowLeft, ArrowRight, BadgeCheck, Crown, Gavel, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { NUMBERS_PER_PAGE, members } from "@/modules/members";
import type { PublicNumberCell, PublicNumberStatus, PublicNumberTable } from "@/modules/members";
import { InnerPage } from "../_components/InnerPage";
import styles from "./members.module.css";

export const metadata: Metadata = {
  title: "รหัสสมาชิก",
  description: "ตรวจสอบสถานะและความหมายของเลขรหัสสมาชิกที่ลงทะเบียนแล้ว ใช้ในการประมูล และเลขว่าง",
};

type Query = { page?: string | string[]; go?: string | string[]; status?: string | string[] };
const FILTERS = ["sold", "locked", "available"] as const;
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
const fmt = (value: number) => value.toLocaleString("th-TH");

const EMPTY: PublicNumberTable = { max: 0, page: 1, pages: 1, cells: [], counts: { sold: 0, locked: 0, free: 0 } };

const LEGEND: { tone: "sold" | "locked" | "free"; text: string }[] = [
  { tone: "free", text: "ว่าง" },
  { tone: "sold", text: "ลงทะเบียนแล้ว" },
  { tone: "locked", text: "ใช้ในการประมูล / รหัสประมูล (VIP)" },
];

async function readBoard(page: number, status: PublicNumberStatus | null): Promise<PublicNumberTable> {
  try {
    return await withTransaction((tx) =>
      members.codes.publicNumbers(tx, { page, ...(status ? { status: [status] } : {}) }),
    );
  } catch (error) {
    console.error("public member codes failed:", error instanceof Error ? error.name : "unknown error");
    return EMPTY;
  }
}

function Card({ cell }: { cell: PublicNumberCell }) {
  const theme = cell.auction ? "vip" : cell.status;
  const pill =
    cell.status === "sold"
      ? cell.auction
        ? "ลงทะเบียนแล้ว · VIP"
        : "ลงทะเบียนแล้ว"
      : cell.status === "locked"
        ? "ใช้ในการประมูล"
        : "ว่าง";
  const footer =
    cell.status === "sold"
      ? cell.auction
        ? "ลงทะเบียนแล้ว · รหัสประมูล"
        : "ลงทะเบียนแล้ว"
      : cell.status === "locked"
        ? "สงวนไว้สำหรับการประมูล"
        : "ว่าง · สอบถามที่มูลนิธิ";
  const FooterIcon =
    cell.status === "sold"
      ? cell.auction
        ? Crown
        : BadgeCheck
      : cell.status === "locked"
        ? Gavel
        : Sparkles;
  return (
    <li className={styles.slot}>
      <article className={styles.card} data-theme={theme} tabIndex={0}>
        <div className={styles.face}>
          <div className={styles.band}>
            <span className={styles.bandLeft}>
              <span className={styles.chip} aria-hidden="true" />
              <span className={styles.label}>{pill}</span>
            </span>
            <span className={styles.brand}>{cell.auction ? "VIP ประมูล" : "รหัสสมาชิก"}</span>
          </div>
          <div className={styles.plate}>
            <span className={styles.serialTag}>MEMBER NO.</span>
            <span className={styles.num}>{cell.code}</span>
            <span className={styles.meaning}>{cell.shortMeaning || "รหัสสมาชิก"}</span>
          </div>
          <div className={styles.footer}>
            <FooterIcon className={styles.footerIcon} size={14} strokeWidth={2.2} aria-hidden="true" />
            <span className={styles.footText}>{footer}</span>
          </div>
        </div>
        {cell.longMeaning ? (
          <div className={styles.tip} role="tooltip">
            <strong className={styles.tipHead}>{`ความหมายเลข ${cell.code}`}</strong>
            {cell.longMeaning}
          </div>
        ) : null}
      </article>
    </li>
  );
}

export default async function PublicMembersPage({ searchParams }: { searchParams?: Promise<Query> } = {}) {
  const query = (await searchParams) ?? {};
  const go = Math.floor(Number(first(query.go)));
  const jumping = Number.isFinite(go) && go >= 1;
  const rawStatus = first(query.status).split(",")[0] ?? "";
  const selected: PublicNumberStatus | null =
    !jumping && (FILTERS as readonly string[]).includes(rawStatus) ? (rawStatus as PublicNumberStatus) : null;
  const wanted = jumping ? Math.ceil(go / NUMBERS_PER_PAGE) : Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const table = await readBoard(wanted, selected);
  const start = (table.page - 1) * NUMBERS_PER_PAGE + 1;
  const end = Math.min(table.max, start + NUMBERS_PER_PAGE - 1);

  const counts: [tone: "sold" | "locked" | "free", key: PublicNumberStatus, label: string, value: number][] = [
    ["sold", "sold", "ลงทะเบียนแล้ว", table.counts.sold],
    ["locked", "locked", "ใช้ในการประมูล", table.counts.locked],
    ["free", "available", "ว่าง", table.counts.free],
  ];
  const shown =
    selected === "sold"
      ? table.counts.sold
      : selected === "locked"
        ? table.counts.locked
        : selected === "available"
          ? table.counts.free
          : 0;

  const pageHref = (pageNo: number, next: PublicNumberStatus | null = selected) => {
    const params = new URLSearchParams();
    if (next) params.set("status", next);
    if (pageNo > 1) params.set("page", String(pageNo));
    const text = params.toString();
    return text ? `/members?${text}` : "/members";
  };
  const toggleHref = (key: PublicNumberStatus) => pageHref(1, selected === key ? null : key);

  return (
    <InnerPage
      frame="wide"
      title="รหัสสมาชิก"
      lead="ตรวจสอบเลขรหัสสมาชิกที่ลงทะเบียนแล้ว ใช้ในการประมูล และเลขว่าง กดเลือกสถานะเพื่อกรองทีละกลุ่ม และชี้ที่บัตรเพื่ออ่านความหมายของเลข"
    >
      <div className={styles.wrap}>
        <section className={styles.summary} aria-label="สรุปรหัสสมาชิกและตัวกรองสถานะ">
          <p className={styles.peak}>
            <span>เลขสูงสุดในระบบ</span>
            <strong>{fmt(table.max)}</strong>
          </p>
          <ul className={styles.counts}>
            {counts.map(([tone, key, label, value]) => (
              <li key={key} className={`${styles.count} ${styles[tone]}`}>
                <Link
                  href={toggleHref(key)}
                  aria-pressed={selected === key}
                  aria-label={`${selected === key ? "กำลังแสดง" : "ดูเฉพาะ"} ${label}`}
                >
                  <span>
                    <i aria-hidden="true" />
                    {label}
                  </span>
                  <b>{fmt(value)}</b>
                </Link>
              </li>
            ))}
          </ul>
          {table.max > 0 ? (
            <div
              className={styles.meter}
              role="img"
              aria-label={`ลงทะเบียนแล้ว ${fmt(table.counts.sold)} ใช้ในการประมูล ${fmt(table.counts.locked)} ว่าง ${fmt(table.counts.free)}`}
            >
              {counts.map(([tone, , , value]) =>
                value > 0 ? <span key={tone} className={styles[tone]} style={{ width: `${(value / table.max) * 100}%` }} /> : null,
              )}
            </div>
          ) : null}
          <p className={styles.filterNote}>
            {selected ? (
              <>
                {`กำลังแสดง ${fmt(shown)} เลขในสถานะที่เลือก`} <Link href="/members">แสดงทุกสถานะ</Link>
              </>
            ) : (
              "กดการ์ดสถานะด้านบนเพื่อเลือกดูทีละสถานะ กดซ้ำอีกครั้งเพื่อแสดงทุกสถานะ"
            )}
          </p>
        </section>

        {table.max === 0 ? (
          <p className={styles.empty}>ยังไม่มีรายการรหัสสมาชิกในขณะนี้</p>
        ) : (
          <section className={styles.board} aria-label="ตารางบัตรรหัสสมาชิก">
            <div className={styles.toolbar}>
              <nav className={styles.pager} aria-label="เลือกหน้าตารางเลข">
                {table.page > 1 ? (
                  <Link className={styles.step} href={pageHref(table.page - 1)}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    ก่อนหน้า
                  </Link>
                ) : null}
                <p className={styles.range}>
                  {selected ? `หน้า ${table.page}/${table.pages}` : `เลข ${fmt(start)}–${fmt(end)} · หน้า ${table.page}/${table.pages}`}
                </p>
                {table.page < table.pages ? (
                  <Link className={styles.step} href={pageHref(table.page + 1)}>
                    ถัดไป
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ) : null}
              </nav>
              <form method="get" action="/members" role="search" className={styles.jump}>
                <label className={styles.jumpLabel} htmlFor="public-go-number">
                  ไปที่เลข
                </label>
                <input
                  id="public-go-number"
                  className={styles.jumpInput}
                  name="go"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="off"
                />
                <button className={styles.jumpButton} type="submit">
                  ไป
                </button>
              </form>
            </div>

            <ul className={styles.legend}>
              {LEGEND.map((item) => (
                <li key={item.text}>
                  <span className={`${styles.swatch} ${styles[item.tone]}`} aria-hidden="true" />
                  {item.text}
                </li>
              ))}
            </ul>

            {table.cells.length === 0 ? (
              <p className={styles.empty}>ไม่มีเลขในสถานะที่เลือก</p>
            ) : (
              <ol className={styles.grid} aria-label={selected ? "เลขรหัสสมาชิกในสถานะที่เลือก" : `เลข ${fmt(start)} ถึง ${fmt(end)}`}>
                {table.cells.map((cell) => (
                  <Card key={cell.number} cell={cell} />
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </InnerPage>
  );
}
