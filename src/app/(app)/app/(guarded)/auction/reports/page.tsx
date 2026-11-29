import { CalendarRange, Layers } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { money, thaiDay } from "../../format";
import styles from "../auction.module.css";

type Query = { season?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function AuctionReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!can(actor, "report.view")) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>รายงานการขาย</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายงานการขาย หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const season = first((await searchParams).season);
  const report = await withTransaction((tx) => auction.reports.summary(tx, actor, season ? { season } : {}));
  const groupedByDay = report.season !== null;

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>รายงานการขาย</h1>
      <p>นับเฉพาะยอดขายที่บันทึกแล้วและยังไม่ถูกยกเลิก ยอดขายยกมาไม่รวมในรายงานนี้</p>
      <div className={styles.toolbar}>
        <LinkButton href="/app/auction/reports" icon={Layers} variant={groupedByDay ? "secondary" : "primary"}>
          ทุกซีซัน
        </LinkButton>
        {report.seasons.map((item) => (
          <LinkButton key={item.key} href={`/app/auction/reports?season=${item.key}`} icon={CalendarRange} variant={report.season === item.key ? "primary" : "secondary"}>
            {item.label}
          </LinkButton>
        ))}
      </div>

      <h2>{groupedByDay ? "ยอดขายรายวัน" : "ยอดขายตามซีซัน"}</h2>
      {report.groups.length === 0 ? (
        <p className={styles.empty}>ยังไม่มียอดขายที่บันทึกแล้วในช่วงนี้</p>
      ) : (
        <div className={styles.list}>
          {report.groups.map((group) => (
            <Card key={group.key}>
              <h3>{groupedByDay ? thaiDay(group.key) : group.label}</h3>
              <dl className={styles.summary}>
                <div className={styles.summaryRow}>
                  <dt>จำนวนใบ</dt>
                  <dd>{group.count}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>ยอดขาย</dt>
                  <dd>{money(group.sales)} บาท</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>รับแล้ว</dt>
                  <dd>{money(group.paid)} บาท</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>คงเหลือ</dt>
                  <dd>{money(group.outstanding)} บาท</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>เฉลี่ยต่อใบ</dt>
                  <dd>{money(group.average)} บาท</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}

      <h2>สถานะการชำระ</h2>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>เงินสด</dt>
            <dd>{report.statuses.cash} ใบ</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผ่อนชำระ</dt>
            <dd>{report.statuses.installment} ใบ</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ชำระครบแล้ว</dt>
            <dd>{report.statuses.settled} ใบ</dd>
          </div>
        </dl>
      </Card>

      <h2>สินค้าขายดี</h2>
      {report.topProducts.length === 0 ? (
        <p className={styles.empty}>ยังไม่มีสินค้าในยอดขายที่บันทึกแล้ว</p>
      ) : (
        <ol>
          {report.topProducts.map((row) => (
            <li key={row.name}>
              {row.name} · {row.quantity} ชิ้น · {money(row.revenue)} บาท
            </li>
          ))}
        </ol>
      )}

      <h2>ผู้ประมูลยอดสูง</h2>
      {report.topBidders.length === 0 ? (
        <p className={styles.empty}>ยังไม่มีผู้ประมูลในยอดขายที่บันทึกแล้ว</p>
      ) : (
        <ol>
          {report.topBidders.map((row) => (
            <li key={row.name}>
              {row.name} · {row.count} ใบ · {money(row.total)} บาท
            </li>
          ))}
        </ol>
      )}

      <h2>กำไรประมาณการ</h2>
      <Card>
        <p>เทียบจากต้นทุนที่บันทึกไว้ตอนขาย ไม่ใช่รายการในสมุดรายวัน แก้ต้นทุนในทะเบียนทีหลังไม่เปลี่ยนตัวเลขนี้</p>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>ยอดขาย</dt>
            <dd>{money(report.profit.revenue)} บาท</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ต้นทุน</dt>
            <dd>{money(report.profit.cost)} บาท</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>กำไร</dt>
            <dd>{money(report.profit.profit)} บาท</dd>
          </div>
        </dl>
      </Card>
    </>
  );
}
