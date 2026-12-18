import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarDays,
  Clock,
  Crown,
  ExternalLink,
  FileText,
  Hash,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import type { Action } from "@/modules/approval";
import { can } from "@/modules/identity";
import { members, numberMeaning, numberMeaningLong } from "@/modules/members";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../guard";
import { money, thaiDateTime, thaiDay } from "../../format";
import { requireId } from "../../auction/access";
import { PAYMENT_METHOD_LABEL } from "../../auction/labels";
import { auctionActionSpecs } from "../../auction/specs";
import { orNotFound } from "../access";
import { memberPhotoUrl } from "../photo-url";
import { SaleActions } from "../SaleActions";
import styles from "./member-detail.module.css";

const ACTION_WORDS: Record<Action, string> = {
  submit: "ส่งตรวจสอบ",
  review: "ตรวจสอบแล้ว",
  approve: "อนุมัติ",
  sendBack: "ส่งกลับแก้ไข",
  reject: "ไม่อนุมัติ",
  cancel: "ยกเลิก",
  post: "รับเงินแล้ว",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function initialOf(name: string): string {
  const cleaned = name.replace(/^(คุณ|นาย|นาง|นางสาว)\s*/u, "").trim();
  return Array.from(cleaned || name)[0] ?? "ส";
}

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const { detail, accountName, customMeaning } = await orNotFound(() =>
    withTransaction(async (tx) => {
      const sale = await members.sales.get(tx, actor, id);
      const [account, meanings] = await Promise.all([
        sale.financialAccountId ? treasury.getFinancialAccount(tx, sale.financialAccountId) : Promise.resolve(null),
        sale.codeText ? members.codes.listMeanings(tx, actor).catch(() => []) : Promise.resolve([]),
      ]);
      const normalized = sale.codeText ? sale.codeText.replace(/^0+/, "") : "";
      const foundMeaning = meanings.find((row) => row.code === normalized) ?? null;
      return { detail: sale, accountName: account?.name ?? null, customMeaning: foundMeaning };
    }),
  );

  const own = detail.makerId === actor.id;
  const posted = detail.status === "posted";
  const who = detail.memberName ?? "ยังไม่ระบุสมาชิก";
  const photo = detail.memberId ? memberPhotoUrl(detail.memberId, detail.memberPhotoVersion) : null;
  const specs = auctionActionSpecs({
    noun: "การจำหน่ายรหัสสมาชิก",
    path: "A",
    actor,
    record: detail,
    steps: detail.history,
    canSubmit: detail.status === "draft" && own,
    canReverse: posted && !detail.reversed && (!detail.reversal || detail.reversal.status === "rejected" || detail.reversal.status === "cancelled"),
  });

  const canEdit = detail.status === "draft" && !posted && ((own && can(actor, "record.create")) || can(actor, "treasury.manage"));
  const canPrint = posted && !detail.reversed && Boolean(detail.docNumber);
  const canResell = detail.reversed && Boolean(detail.memberId) && can(actor, "record.create");

  const cardTheme = detail.reversed ? "reversed" : detail.fromAuction ? "vip" : posted ? "posted" : "draft";
  const cardPill = detail.reversed
    ? "ยกเลิกแล้ว"
    : detail.fromAuction
      ? posted
        ? "ลงทะเบียนแล้ว · VIP"
        : "รหัสประมูล · VIP"
      : posted
        ? "ลงทะเบียนแล้ว"
        : "กำลังดำเนินการ";
  const shortText = detail.codeText ? (customMeaning?.shortText ?? numberMeaning(detail.codeText)) : "";
  const longText = detail.codeText ? (customMeaning?.longText ?? numberMeaningLong(detail.codeText)) : "";
  const combinedNote = [detail.memberNote, detail.note].filter(Boolean).join(" · ");

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link className={styles.backLink} href="/app/members">
          <ArrowLeft size={16} aria-hidden="true" />
          กลับรายการสมาชิก
        </Link>
        <div className={styles.topRight}>
          <StatusBadge status={detail.status} round={detail.round} postedWord="รับเงินแล้ว" />
        </div>
      </header>

      {detail.reversed ? <Banner tone="warning">การจำหน่ายนี้ถูกยกเลิกแล้ว รหัสนี้กลับไปว่างและจำหน่ายใหม่ได้</Banner> : null}
      {detail.status === "pending_review" && own ? (
        <Banner tone="warning">รายการนี้ส่งตรวจสอบแล้ว แก้ตรงๆ ไม่ได้ กดดึงกลับมาแก้ไขด้านล่าง แล้วรายการจะกลับเป็นร่าง</Banner>
      ) : null}

      <section className={styles.hero} data-vip={detail.fromAuction && !detail.reversed ? "true" : "false"} aria-label="ข้อมูลสมาชิกและบัตรรหัสสมาชิก">
        <div className={styles.identity}>
          <div className={styles.profileRow}>
            <div className={styles.avatarFrame}>
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next
                <img className={styles.avatarImg} src={photo} alt={`รูปถ่ายของ ${who}`} width={112} height={112} />
              ) : (
                <span className={styles.avatarInitial} aria-hidden="true">
                  {initialOf(who)}
                </span>
              )}
            </div>
            <div className={styles.nameBlock}>
              <div className={styles.eyebrowRow}>
                {detail.fromAuction ? (
                  <span className={styles.vipChip}>
                    <Crown size={13} aria-hidden="true" />
                    รหัสจากการประมูล · VIP
                  </span>
                ) : null}
                {detail.docNumber ? (
                  <span className={styles.docChip}>
                    <ReceiptText size={13} aria-hidden="true" />
                    {detail.docNumber}
                  </span>
                ) : null}
              </div>
              <h1 className={styles.memberName}>{who}</h1>
              <div className={styles.subMeta}>
                {detail.memberPhone ? (
                  <span className={styles.metaItem}>
                    <Phone size={15} aria-hidden="true" />
                    <a className={styles.phoneLink} href={`tel:${detail.memberPhone.replace(/\s+/g, "")}`}>
                      {detail.memberPhone}
                    </a>
                  </span>
                ) : null}
                <span className={styles.metaItem}>
                  <UserCheck size={15} aria-hidden="true" />
                  ผู้บันทึก: {detail.makerName}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.kpiStrip}>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>ยอดเงินจำหน่ายรหัส</span>
              <strong className={styles.kpiAmount}>{detail.amount ? `${money(detail.amount)} บาท` : "ยังไม่ระบุ"}</strong>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>วิธีรับเงิน</span>
              <span className={styles.kpiValue}>{detail.method ? PAYMENT_METHOD_LABEL[detail.method] : "ยังไม่ระบุ"}</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>วันที่ได้รับเงิน</span>
              <span className={styles.kpiValue}>{detail.receivedOn ? thaiDay(detail.receivedOn) : "ยังไม่ระบุ"}</span>
            </div>
          </div>

          {canEdit || canPrint || canResell ? (
            <div className={styles.quickActions}>
              {canEdit ? (
                <LinkButton href={`/app/members/${id}/edit`} icon={Pencil}>
                  แก้ไขร่าง
                </LinkButton>
              ) : null}
              {canPrint ? (
                <LinkButton href={`/app/members/${id}/receipt`} icon={Printer} variant="secondary">
                  พิมพ์สลิปรับเงิน
                </LinkButton>
              ) : null}
              {canResell && detail.memberId ? (
                <LinkButton href={`/app/members/new?member=${detail.memberId}`} icon={RefreshCw} variant="secondary">
                  จำหน่ายรหัสใหม่ให้สมาชิกคนนี้
                </LinkButton>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className={styles.cardStage}>
          <div className={styles.memberCard} data-theme={cardTheme}>
            <div className={styles.mcFace}>
              <div className={styles.mcBand}>
                <span className={styles.mcBandLeft}>
                  <span className={styles.mcChip} aria-hidden="true" />
                  <span className={styles.mcPill}>{cardPill}</span>
                </span>
                <span className={styles.mcBrand}>{detail.fromAuction ? "VIP ประมูล" : "รหัสสมาชิก"}</span>
              </div>
              <div className={styles.mcPlate}>
                <span className={styles.mcSerialTag}>MEMBER NO.</span>
                <span className={styles.mcNum}>{detail.codeText ?? "—"}</span>
                <span className={styles.mcMeaning}>{shortText || "ยังไม่ได้กำหนดรหัส"}</span>
              </div>
              <div className={styles.mcFooter}>
                <span className={styles.mcHolder}>
                  {detail.fromAuction ? <Crown size={14} aria-hidden="true" /> : <BadgeCheck size={14} aria-hidden="true" />}
                  <span>{who}</span>
                </span>
                {detail.receivedOn ? <span className={styles.mcDate}>{thaiDay(detail.receivedOn)}</span> : null}
              </div>
            </div>
          </div>
          {longText && detail.codeText ? (
            <p className={styles.meaningCallout}>
              <strong>{`ความหมายเลข ${detail.codeText}: `}</strong>
              {longText}
            </p>
          ) : null}
        </div>
      </section>

      <div className={styles.workspace}>
        <div className={styles.col}>
          <section className={styles.panel} aria-label="รายละเอียดการลงทะเบียน">
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                <UserRound size={18} aria-hidden="true" />
                รายละเอียดการลงทะเบียน
              </h2>
            </div>
            <dl className={styles.detailList}>
              <div className={styles.detailRow}>
                <dt>
                  <UserRound size={16} aria-hidden="true" />
                  ชื่อสมาชิก
                </dt>
                <dd>{who}</dd>
              </div>
              <div className={styles.detailRow}>
                <dt>
                  <Phone size={16} aria-hidden="true" />
                  เบอร์โทรศัพท์
                </dt>
                <dd>{detail.memberPhone ? detail.memberPhone : <span className={styles.mutedText}>ไม่ได้ระบุ</span>}</dd>
              </div>
              <div className={styles.detailRow}>
                <dt>
                  <Hash size={16} aria-hidden="true" />
                  รหัสสมาชิก
                </dt>
                <dd>
                  {detail.codeText ? (
                    `${detail.codeText}${detail.fromAuction ? " · รหัสจากการประมูล (VIP)" : " · รหัสทั่วไป"}`
                  ) : (
                    <span className={styles.mutedText}>ยังไม่ระบุ</span>
                  )}
                </dd>
              </div>
              <div className={styles.detailRow}>
                <dt>
                  <Wallet size={16} aria-hidden="true" />
                  วิธีรับเงิน
                </dt>
                <dd>{detail.method ? PAYMENT_METHOD_LABEL[detail.method] : <span className={styles.mutedText}>ยังไม่ระบุ</span>}</dd>
              </div>
              {accountName ? (
                <div className={styles.detailRow}>
                  <dt>
                    <Building2 size={16} aria-hidden="true" />
                    บัญชีที่รับเงิน
                  </dt>
                  <dd>{accountName}</dd>
                </div>
              ) : null}
              <div className={styles.detailRow}>
                <dt>
                  <CalendarDays size={16} aria-hidden="true" />
                  วันที่ได้รับเงิน
                </dt>
                <dd>{detail.receivedOn ? thaiDay(detail.receivedOn) : <span className={styles.mutedText}>ยังไม่ระบุ</span>}</dd>
              </div>
              <div className={styles.detailRow}>
                <dt>
                  <ReceiptText size={16} aria-hidden="true" />
                  เลขที่เอกสาร
                </dt>
                <dd>{detail.docNumber ?? <span className={styles.mutedText}>ออกเมื่อยืนยันรับเงิน</span>}</dd>
              </div>
              {combinedNote ? (
                <div className={styles.detailRow}>
                  <dt>
                    <MessageCircle size={16} aria-hidden="true" />
                    หมายเหตุ
                  </dt>
                  <dd>{combinedNote}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {detail.files.length > 0 ? (
            <section className={styles.panel} aria-label="หลักฐานการโอนเงิน">
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>
                  <FileText size={18} aria-hidden="true" />
                  หลักฐานการโอนเงิน
                </h2>
                <span className={styles.panelCount}>{detail.files.length} ไฟล์</span>
              </div>
              <ul className={styles.proofGrid}>
                {detail.files.map((file) => {
                  const href = `/app/members/${id}/proof/${file.id}`;
                  const isImage = file.mime.startsWith("image/");
                  return (
                    <li key={file.id}>
                      <a className={styles.proofCard} href={href} target="_blank" rel="noopener noreferrer">
                        <div className={styles.proofThumb}>
                          {isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element -- หลักฐานการโอนมาจากเส้นทางตรวจสิทธิ์เฉพาะของระบบ
                            <img src={href} alt={file.fileName} />
                          ) : (
                            <FileText size={36} strokeWidth={1.6} aria-hidden="true" />
                          )}
                        </div>
                        <div className={styles.proofInfo}>
                          <span className={styles.proofName}>{file.fileName}</span>
                          <span className={styles.proofMeta}>
                            <span>{formatFileSize(file.size)}</span>
                            <ExternalLink size={13} aria-hidden="true" />
                          </span>
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className={`${styles.col} ${styles.sideCol}`}>
          {specs.length > 0 ? (
            <section className={styles.panel} aria-label="การดำเนินการ">
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>
                  <ShieldCheck size={18} aria-hidden="true" />
                  การดำเนินการ
                </h2>
              </div>
              <SaleActions
                id={id}
                specs={specs}
                summary={`รหัส ${detail.codeText ?? ""} ของ ${who} ${detail.amount ? `${money(detail.amount)} บาท` : ""}`}
              />
            </section>
          ) : null}

          <section className={styles.panel} aria-label="ประวัติการดำเนินการ">
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                <Clock size={18} aria-hidden="true" />
                ประวัติการดำเนินการ
              </h2>
              {detail.history.length > 0 ? <span className={styles.panelCount}>{detail.history.length} ขั้นตอน</span> : null}
            </div>

            {detail.reversal ? (
              <div className={styles.reversalBox}>
                <div className={styles.reversalHead}>
                  <span>คำขอยกเลิกรายการ</span>
                  <StatusBadge status={detail.reversal.status} postedWord="ยกเลิกแล้ว" />
                </div>
                <p className={styles.reversalReason}>{detail.reversal.reason}</p>
              </div>
            ) : null}

            {detail.history.length === 0 ? (
              <p className={styles.emptyTimeline}>ยังไม่มีประวัติการดำเนินการ</p>
            ) : (
              <ol className={styles.timeline}>
                {detail.history.map((entry, index) => (
                  <li key={`${entry.round}-${entry.action}-${index}`} className={styles.timelineItem} data-action={entry.action}>
                    <p className={styles.tlAction}>
                      <strong>{ACTION_WORDS[entry.action as Action] ?? entry.action}</strong> โดย {entry.actorName}
                    </p>
                    <p className={styles.tlTime}>{thaiDateTime(entry.at)}</p>
                    {entry.reason ? <p className={styles.tlReason}>เหตุผล: {entry.reason}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
