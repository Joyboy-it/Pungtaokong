import { CalendarDays, Hash, MessageCircle, Pencil, Phone, Printer, RefreshCw, UserRound, Wallet } from "lucide-react";
import { withTransaction } from "@/lib/db";
import type { Action } from "@/modules/approval";
import { can } from "@/modules/identity";
import { members } from "@/modules/members";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../guard";
import { HistoryList } from "../../HistoryList";
import { PageHead } from "../../PageHead";
import { money, thaiDay } from "../../format";
import { requireId } from "../../auction/access";
import styles from "../../auction/auction.module.css";
import detail_ from "../../auction/donations/donation-detail.module.css";
import { PAYMENT_METHOD_LABEL } from "../../auction/labels";
import { auctionActionSpecs } from "../../auction/specs";
import { orNotFound } from "../access";
import { memberPhotoUrl } from "../photo-url";
import { SaleActions } from "../SaleActions";

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const detail = await orNotFound(() => withTransaction((tx) => members.sales.get(tx, actor, id)));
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

  return (
    <>
      <PageHead
        backHref="/app/members"
        title={who}
        description={detail.codeText ? `รหัสสมาชิก ${detail.codeText}` : "ยังไม่ระบุรหัส"}
        action={<StatusBadge status={detail.status} round={detail.round} postedWord="รับเงินแล้ว" />}
      />
      {detail.reversed ? <Banner tone="warning">การจำหน่ายนี้ถูกยกเลิกแล้ว รหัสนี้กลับไปว่างและจำหน่ายใหม่ได้</Banner> : null}
      <Card>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next
          <img src={photo} alt={`รูปถ่ายของ ${who}`} width={120} height={120} />
        ) : null}
        <div className={detail_.hero}>
          <p className={detail_.heroLabel}>ยอดเงินจำหน่ายรหัส</p>
          <p className={detail_.heroAmount}>{detail.amount ? `${money(detail.amount)} บาท` : "ยังไม่ระบุ"}</p>
          {detail.docNumber ? <p className={detail_.heroDoc}>เลขที่ {detail.docNumber}</p> : null}
        </div>
        <dl className={detail_.facts}>
          <div className={detail_.fact}>
            <dt>
              <UserRound size={22} aria-hidden="true" />
              สมาชิก
            </dt>
            <dd>{who}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <Phone size={22} aria-hidden="true" />
              เบอร์โทรศัพท์
            </dt>
            <dd>{detail.memberPhone ?? "ไม่มี"}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <Hash size={22} aria-hidden="true" />
              รหัสสมาชิก
            </dt>
            <dd>{detail.codeText ?? "ยังไม่ระบุ"}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <CalendarDays size={22} aria-hidden="true" />
              วันที่ได้รับเงิน
            </dt>
            <dd>{detail.receivedOn ? thaiDay(detail.receivedOn) : "ยังไม่ระบุ"}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <Wallet size={22} aria-hidden="true" />
              วิธีรับเงิน
            </dt>
            <dd>{detail.method ? PAYMENT_METHOD_LABEL[detail.method] : "ยังไม่ระบุ"}</dd>
          </div>
          {detail.memberNote || detail.note ? (
            <div className={`${detail_.fact} ${detail_.wide}`}>
              <dt>
                <MessageCircle size={22} aria-hidden="true" />
                หมายเหตุ
              </dt>
              <dd>{[detail.memberNote, detail.note].filter(Boolean).join(" · ")}</dd>
            </div>
          ) : null}
        </dl>
        {detail.files.length > 0 ? (
          <ul>
            {detail.files.map((file) => (
              <li key={file.id}>
                <a href={`/app/members/${id}/proof/${file.id}`} target="_blank" rel="noopener noreferrer">
                  {`ดูสลิป: ${file.fileName}`}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      {detail.status === "pending_review" && own ? (
        <Banner tone="warning">รายการนี้ส่งตรวจสอบแล้ว แก้ตรงๆ ไม่ได้ กดดึงกลับมาแก้ไขด้านล่าง แล้วรายการจะกลับเป็นร่าง</Banner>
      ) : null}
      <div className={styles.actions}>
        {detail.status === "draft" && !posted && ((own && can(actor, "record.create")) || can(actor, "treasury.manage")) ? (
          <LinkButton href={`/app/members/${id}/edit`} icon={Pencil}>
            แก้ไขร่าง
          </LinkButton>
        ) : null}
        {posted && !detail.reversed && detail.docNumber ? (
          <LinkButton href={`/app/members/${id}/receipt`} icon={Printer} variant="secondary">
            พิมพ์สลิปรับเงิน
          </LinkButton>
        ) : null}
        {detail.reversed && detail.memberId && can(actor, "record.create") ? (
          <LinkButton href={`/app/members/new?member=${detail.memberId}`} icon={RefreshCw} variant="secondary">
            จำหน่ายรหัสใหม่ให้สมาชิกคนนี้
          </LinkButton>
        ) : null}
      </div>
      <SaleActions id={id} specs={specs} summary={`รหัส ${detail.codeText ?? ""} ของ ${who} ${detail.amount ? `${money(detail.amount)} บาท` : ""}`} />
      <HistoryList
        entries={detail.history.map((entry) => ({
          actorName: entry.actorName,
          action: entry.action as Action,
          at: entry.at,
          reason: entry.reason,
        }))}
        postWord="รับเงินแล้ว"
      />
      {detail.reversal ? <p>คำขอยกเลิก: {detail.reversal.reason}</p> : null}
    </>
  );
}
