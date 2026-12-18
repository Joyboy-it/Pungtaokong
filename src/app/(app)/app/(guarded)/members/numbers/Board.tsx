import { ArrowLeft, ArrowRight, ArrowUpRight, Clock, Gavel, Sparkles, UserCheck } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { NUMBERS_PER_PAGE, members, numberMeaning, numberMeaningLong, parseMemberCode } from "@/modules/members";
import type { NumberCell, NumberMeaning, NumberStatus } from "@/modules/members";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { canSeeIncome } from "../../auction/access";
import { EditMeaningButton, MeaningForm } from "./MeaningForm";
import { NumberLockForm } from "./NumberLockForm";
import { RegisterCellButton } from "./RegisterCellButton";
import { UnlockButton } from "./UnlockButton";
import styles from "./numbers.module.css";

type Query = { page?: string | string[]; go?: string | string[]; edit?: string | string[]; status?: string | string[] };
const FILTERS = ["sold", "pending", "locked", "available"] as const;
type FilterStatus = (typeof FILTERS)[number];
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
const fmt = (value: number) => value.toLocaleString("th-TH");

const LABEL: Record<NumberStatus, string> = {
  available: "ว่าง",
  sold: "ลงทะเบียน",
  pending: "รอตรวจ",
  locked: "ประมูล",
};

const LEGEND: { tone: "sold" | "pending" | "locked" | ""; text: string }[] = [
  { tone: "", text: "ว่าง ขายได้" },
  { tone: "sold", text: "ลงทะเบียนแล้ว" },
  { tone: "pending", text: "รอตรวจสอบ" },
  { tone: "locked", text: "ใช้ในการประมูล" },
];

function meaningKey(code: string): string {
  const stripped = code.trim().replace(/^0+/, "");
  return /^[1-9][0-9]*$/.test(stripped) ? stripped : code;
}

function Cell({
  cell,
  canSell,
  canLock,
  custom,
  accounts,
}: {
  cell: NumberCell;
  canSell: boolean;
  canLock: boolean;
  custom: NumberMeaning | undefined;
  accounts: { id: string; name: string; type: "cash" | "bank" }[];
}) {
  const registerable = cell.status === "available" && canSell;
  const href =
    (cell.status === "sold" || cell.status === "pending") && cell.saleId
      ? `/app/members/${cell.saleId}`
      : null;
  const meaning = custom?.shortText ?? numberMeaning(cell.code);
  const detail = custom?.longText ?? numberMeaningLong(cell.code);
  const holder =
    cell.status === "sold" || cell.status === "pending"
      ? (cell.memberName ?? (cell.status === "pending" ? "ยังไม่ระบุชื่อ" : "ไม่ทราบชื่อ"))
      : cell.status === "locked"
        ? (cell.lockNote ?? "ใช้ในการประมูล")
        : canSell
          ? "กดเพื่อลงทะเบียน"
          : "ยังไม่ลงทะเบียน";
  const FooterIcon =
    cell.status === "sold"
      ? UserCheck
      : cell.status === "pending"
        ? Clock
        : cell.status === "locked"
          ? Gavel
          : Sparkles;
  const body = (
    <>
      <span className={styles.face}>
        <span className={styles.band}>
          <span className={styles.bandLeft}>
            <span className={styles.chip} aria-hidden="true" />
            <span className={styles.label}>{cell.status === "available" && canSell ? "ว่าง · ขาย" : LABEL[cell.status]}</span>
          </span>
          {!canLock ? <span className={styles.brand}>รหัสสมาชิก</span> : null}
        </span>
        <span className={styles.plate}>
          <span className={styles.serialRow}>
            <span className={styles.serialTag}>MEMBER NO.</span>
            {custom ? <span className={styles.customMark}>เขียนเอง</span> : null}
          </span>
          <span className={styles.num}>{cell.code}</span>
          <span className={styles.meaning}>{meaning || "ยังไม่มีความหมาย"}</span>
        </span>
        <span className={styles.footer}>
          <FooterIcon className={styles.footerIcon} size={13} strokeWidth={2.2} aria-hidden="true" />
          <span className={styles.who}>{holder}</span>
          {cell.status === "available" && canSell ? <ArrowUpRight className={styles.goIcon} size={15} aria-hidden="true" /> : null}
          {cell.status === "locked" && canLock && cell.codeId ? <UnlockButton id={cell.codeId} code={cell.code} /> : null}
        </span>
      </span>
      {detail ? (
        <span className={styles.tip} role="tooltip">
          <strong className={styles.tipHead}>{`ความหมายเลข ${cell.code}`}</strong>
          {detail}
        </span>
      ) : null}
    </>
  );
  return (
    <li className={styles.slot} data-status={cell.status}>
      {registerable ? (
        <RegisterCellButton code={cell.code} accounts={accounts}>
          {body}
        </RegisterCellButton>
      ) : href ? (
        <Link className={styles.cell} data-status={cell.status} href={href}>
          {body}
        </Link>
      ) : (
        <div className={styles.cell} data-status={cell.status}>
          {body}
        </div>
      )}
      {canLock ? (
        <EditMeaningButton
          className={styles.editWord}
          code={meaningKey(cell.code)}
          shortText={meaning}
          longText={detail}
          custom={Boolean(custom)}
        />
      ) : null}
    </li>
  );
}

export default async function MemberNumbersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <header className={styles.hero}>
          <Link className={styles.back} href="/app">
            <ArrowLeft size={16} aria-hidden="true" />
            ย้อนกลับ
          </Link>
          <h1>สมาชิก</h1>
        </header>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูสมาชิก หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const go = Math.floor(Number(first(query.go)));
  const jumping = Number.isFinite(go) && go >= 1;
  const selected = jumping
    ? []
    : first(query.status)
        .split(",")
        .filter((item): item is FilterStatus => (FILTERS as readonly string[]).includes(item));
  const wanted = jumping ? Math.ceil(go / NUMBERS_PER_PAGE) : Math.max(1, Math.floor(Number(first(query.page))) || 1);
  let editCode = "";
  const editRaw = first(query.edit).trim();
  if (editRaw) {
    try {
      editCode = parseMemberCode(editRaw);
    } catch {
      editCode = "";
    }
  }
  const canSell = can(actor, "record.create");
  const canLock = can(actor, "treasury.manage");
  const { table, meanings, accounts } = await withTransaction(async (tx) => {
    const [table, meanings, accountRows] = await Promise.all([
      members.codes.numbers(tx, actor, { page: wanted, ...(selected.length > 0 ? { status: selected } : {}) }),
      members.codes.listMeanings(tx, actor),
      canSell ? treasury.listFinancialAccounts(tx, actor, { activeOnly: true }) : Promise.resolve([]),
    ]);
    return {
      table,
      meanings,
      accounts: accountRows.map(({ id, name, type }) => ({ id, name, type })),
    };
  });
  const byCode = new Map(meanings.map((row) => [row.code, row]));
  const editing = editCode ? byCode.get(editCode) : undefined;
  const start = (table.page - 1) * NUMBERS_PER_PAGE + 1;
  const end = Math.min(table.max, start + NUMBERS_PER_PAGE - 1);
  const counts: [string, FilterStatus, string, number][] = [
    ["sold", "sold", "ลงทะเบียนแล้ว", table.counts.sold],
    ["pending", "pending", "รอตรวจสอบ", table.counts.pending],
    ["locked", "locked", "ใช้ในการประมูล", table.counts.locked],
    ["free", "available", "ว่าง", table.counts.free],
  ];
  const filtering = selected.length > 0;
  const shown = filtering
    ? selected.reduce(
        (sum, key) => sum + (key === "sold" ? table.counts.sold : key === "pending" ? table.counts.pending : key === "locked" ? table.counts.locked : table.counts.free),
        0,
      )
    : 0;
  const pageHref = (pageNo: number, next = selected) => {
    const params = new URLSearchParams();
    if (next.length > 0) params.set("status", next.join(","));
    if (pageNo > 1) params.set("page", String(pageNo));
    const text = params.toString();
    return text ? `/app/members?${text}` : "/app/members";
  };
  const toggleHref = (key: FilterStatus) => pageHref(1, selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key]);

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <Link className={styles.back} href="/app">
          <ArrowLeft size={16} aria-hidden="true" />
          ย้อนกลับ
        </Link>
        <h1>สมาชิก</h1>
      </header>
      <section className={styles.summary} aria-label="สรุปตารางเลข">
        <p className={styles.peak}>
          <span>เลขสูงสุด</span>
          <strong>{fmt(table.max)}</strong>
        </p>
        <ul className={styles.counts}>
          {counts.map(([tone, key, label, value]) => (
            <li key={key} className={`${styles.count} ${styles[tone]}`}>
              <Link href={toggleHref(key)} aria-pressed={selected.includes(key)} aria-label={`${selected.includes(key) ? "กำลังแสดง" : "ดูเฉพาะ"} ${label}`}>
                <span>
                  <i aria-hidden="true" />
                  {label}
                </span>
                <b>{fmt(value)}</b>
              </Link>
            </li>
          ))}
        </ul>
        <p className={styles.filterNote}>
          {filtering ? (
            <>
              {`กำลังแสดง ${fmt(shown)} เลขในสถานะที่เลือก`} <Link href="/app/members">แสดงทุกสถานะ</Link>
            </>
          ) : (
            "กดการ์ดสถานะเพื่อดูเฉพาะกลุ่มนั้น กดซ้ำเพื่อเลือกเพิ่มหรือเอาออก"
          )}
        </p>
        {table.max > 0 ? (
          <div
            className={styles.meter}
            role="img"
            aria-label={`ลงทะเบียนแล้ว ${fmt(table.counts.sold)} รอตรวจสอบ ${fmt(table.counts.pending)} ประมูล ${fmt(table.counts.locked)} ว่าง ${fmt(table.counts.free)}`}
          >
            {counts.map(([tone, , , value]) =>
              value > 0 ? <span key={tone} className={styles[tone]} style={{ width: `${(value / table.max) * 100}%` }} /> : null,
            )}
          </div>
        ) : null}
      </section>
      {canLock ? (
        <div className={styles.adminActions}>
          <NumberLockForm />
          <MeaningForm
            key={editCode || "blank"}
            initialCode={editCode}
            initialShort={editing?.shortText ?? (editCode ? numberMeaning(editCode) : "")}
            initialLong={editing?.longText ?? (editCode ? numberMeaningLong(editCode) : "")}
            custom={Boolean(editing)}
          />
        </div>
      ) : null}
      {canLock && meanings.length > 0 ? (
        <ul className={styles.saved} aria-label="เลขที่เขียนความหมายเอง">
          {meanings.map((row) => (
            <li key={row.code}>
              <EditMeaningButton code={row.code} shortText={row.shortText} longText={row.longText} custom />
            </li>
          ))}
        </ul>
      ) : null}
      {table.max === 0 ? (
        <p className={styles.empty}>ยังไม่มีเลขที่ลงทะเบียนหรือแจ้งไว้ เมื่อมีการจำหน่ายรหัสหรือแจ้งเลขประมูล ตารางจะแสดงตั้งแต่เลข 1 ไปจนถึงเลขสูงสุด</p>
      ) : (
        <section className={styles.board} aria-label="กระดานเลข">
          <div className={styles.toolbar}>
            <nav className={styles.pager} aria-label="เลือกช่วงเลข">
              {table.page > 1 ? (
                <Link className={styles.step} href={pageHref(table.page - 1)}>
                  <ArrowLeft size={16} aria-hidden="true" />
                  ก่อนหน้า
                </Link>
              ) : null}
              <p className={styles.range}>{filtering ? `หน้า ${table.page}/${table.pages}` : `${fmt(start)}–${fmt(end)} · หน้า ${table.page}/${table.pages}`}</p>
              {table.page < table.pages ? (
                <Link className={styles.step} href={pageHref(table.page + 1)}>
                  ถัดไป
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : null}
            </nav>
            <form method="get" action="/app/members" role="search" className={styles.jump}>
              <label className={styles.jumpLabel} htmlFor="go-number">
                ไปที่เลข
              </label>
              <input id="go-number" className={styles.jumpInput} name="go" inputMode="numeric" maxLength={8} autoComplete="off" />
              <button className={styles.jumpButton} type="submit">
                ไป
              </button>
            </form>
          </div>
          <ul className={styles.legend}>
            {LEGEND.map((item) => (
              <li key={item.text}>
                <span className={[styles.swatch, item.tone ? styles[item.tone] : null].filter(Boolean).join(" ")} aria-hidden="true" />
                {item.text}
              </li>
            ))}
          </ul>
          {table.cells.length === 0 ? (
            <p className={styles.empty}>ไม่มีเลขในสถานะที่เลือก</p>
          ) : (
            <ol className={styles.grid} aria-label={filtering ? "เลขในสถานะที่เลือก" : `เลข ${fmt(start)} ถึง ${fmt(end)}`}>
              {table.cells.map((cell) => (
                <Cell key={cell.number} cell={cell} canSell={canSell} canLock={canLock} custom={byCode.get(meaningKey(cell.code))} accounts={accounts} />
              ))}
            </ol>
          )}
        </section>
      )}
      {table.specials.length > 0 ? (
        <section className={`${styles.board} ${styles.specials}`} aria-labelledby="specials">
          <h2 id="specials">รหัสเดิมที่ขึ้นต้นด้วย 0</h2>
          <p>รหัสเหล่านี้ไม่เรียงในตารางเลข</p>
          <ul className={styles.grid}>
            {table.specials.map((cell) => (
              <Cell key={cell.code} cell={{ ...cell, number: 0 }} canSell={false} canLock={canLock} custom={byCode.get(meaningKey(cell.code))} accounts={accounts} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
