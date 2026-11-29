import { CalendarDays, CalendarRange, MessageCircle, Pencil, Printer, UserRound, Wallet } from "lucide-react";
import { withTransaction } from "@/lib/db";
import type { Action } from "@/modules/approval";
import { donation } from "@/modules/donations";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { HistoryList } from "../../../HistoryList";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { PAYMENT_METHOD_LABEL } from "../../labels";
import { auctionActionSpecs } from "../../specs";
import styles from "../../auction.module.css";
import detail_ from "../donation-detail.module.css";
import { DonationActions } from "../DonationActions";

export default async function DonationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const detail = await orNotFound(() => withTransaction((tx) => donation.get(tx, actor, id)));
  const own = detail.makerId === actor.id;
  const posted = detail.status === "posted";
  const specs = auctionActionSpecs({
    noun: "การบริจาค",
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
        backHref="/app/auction/donations"
        title={`ขอบคุณ ${detail.donorName} ที่ร่วมทำบุญ`}
        description="ขอให้มีความสุข ความเจริญ และสุขภาพแข็งแรง"
        action={<StatusBadge status={detail.status} round={detail.round} postedWord="รับเงินแล้ว" />}
      />
      {detail.reversed ? <Banner tone="warning">รายการนี้ถูกยกเลิกแล้ว ไม่นับเป็นเงินบริจาค</Banner> : null}
      <Card>
        <div className={detail_.hero}>
          <p className={detail_.heroLabel}>จำนวนเงินบริจาค</p>
          <p className={detail_.heroAmount}>{detail.amount ? `${money(detail.amount)} บาท` : "ยังไม่ระบุ"}</p>
          {detail.docNumber ? <p className={detail_.heroDoc}>เลขที่ {detail.docNumber}</p> : null}
        </div>
        <dl className={detail_.facts}>
          <div className={detail_.fact}>
            <dt>
              <UserRound size={22} aria-hidden="true" />
              ผู้บริจาค
            </dt>
            <dd>{detail.donorName}</dd>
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
          {detail.seasonLabel ? (
            <div className={detail_.fact}>
              <dt>
                <CalendarRange size={22} aria-hidden="true" />
                ซีซัน
              </dt>
              <dd>{detail.seasonLabel}</dd>
            </div>
          ) : null}
          {detail.note ? (
            <div className={`${detail_.fact} ${detail_.wide}`}>
              <dt>
                <MessageCircle size={22} aria-hidden="true" />
                หมายเหตุ
              </dt>
              <dd>{detail.note}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
      {detail.status === "pending_review" && own ? (
        <Banner tone="warning">รายการนี้ส่งตรวจสอบแล้ว แก้ตรงๆ ไม่ได้ กดดึงกลับมาแก้ไขด้านล่าง แล้วรายการจะกลับเป็นร่าง</Banner>
      ) : null}
      <div className={styles.actions}>
        {detail.status === "draft" && !posted && ((own && can(actor, "record.create")) || can(actor, "treasury.manage")) ? (
          <LinkButton href={`/app/auction/donations/${id}/edit`} icon={Pencil}>
            แก้ไขร่าง
          </LinkButton>
        ) : null}
        {posted && !detail.reversed && detail.docNumber ? (
          <LinkButton href={`/app/auction/donations/${id}/receipt`} icon={Printer} variant="secondary">
            พิมพ์ใบรับเงิน
          </LinkButton>
        ) : null}
      </div>
      <DonationActions id={id} specs={specs} summary={`จาก ${detail.donorName} ${detail.amount ? `${money(detail.amount)} บาท` : ""}`} />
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
