import type { Metadata } from "next";
import { SponsorCard } from "../_components/Cards";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { getSponsorsPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "ผู้สนับสนุนหลัก",
  description: "องค์กรและผู้สนับสนุนหลักของมูลนิธิ",
};

export default async function SponsorsPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const sponsors = await getSponsorsPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage title="ผู้สนับสนุนหลัก" lead="ขอบคุณองค์กรและผู้สนับสนุนที่ร่วมงานกับมูลนิธิ" backHref="/">
      {sponsors.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีผู้สนับสนุนที่แสดงในขณะนี้</p>
      ) : (
        <ul className={styles.sponsors}>
          {sponsors.items.map((s) => (
            <li key={s.id}>
              <SponsorCard item={s} />
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/sponsors" page={sponsors.page} total={sponsors.total} pageSize={sponsors.pageSize} />
    </InnerPage>
  );
}