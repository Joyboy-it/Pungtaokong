import type { Metadata } from "next";
import { AnnouncementCard } from "../_components/Cards";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { getAnnouncementsPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "บอร์ดประกาศ",
  description: "ประกาศจากองค์กรภายนอกที่ผ่านการตรวจโดยมูลนิธิ",
};

export default async function BoardPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const board = await getAnnouncementsPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage title="บอร์ดประกาศ" lead="ประกาศจากองค์กรภายนอก ผ่านการตรวจโดยมูลนิธิก่อนขึ้นเว็บ" backHref="/">
      {board.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีประกาศในขณะนี้</p>
      ) : (
        <ul className={styles.plainList}>
          {board.items.map((a) => (
            <li key={a.id}>
              <AnnouncementCard item={a} />
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/board" page={board.page} total={board.total} pageSize={board.pageSize} />
    </InnerPage>
  );
}