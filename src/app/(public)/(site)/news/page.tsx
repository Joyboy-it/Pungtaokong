import type { Metadata } from "next";
import Link from "next/link";
import { InnerPage } from "../_components/InnerPage";
import { thaiDate } from "../_components/Cards";
import { Pager, pageNumber } from "../_components/Pager";
import { getNewsPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "ข่าวสารและบทความ",
  description: "ข่าวประชาสัมพันธ์ กิจกรรมล่าสุด และเรื่องเล่าจากมูลนิธิ",
};

export default async function NewsPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const news = await getNewsPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage title="ข่าวสารและบทความ" lead="ข่าวประชาสัมพันธ์และกิจกรรมล่าสุดของมูลนิธิ">
      {news.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีข่าวที่เผยแพร่ในขณะนี้</p>
      ) : (
        <ul className={`${styles.plainList} ${styles.newsList}`}>
          {news.items.map((n) => (
            <li key={n.slug} className={styles.newsItem}>
              <time dateTime={n.date}>{thaiDate(n.date)}</time>
              <Link href={`/news/${n.slug}`} className={styles.itemTitle}>
                {n.title}
              </Link>
              <p>{n.summary}</p>
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/news" page={news.page} total={news.total} pageSize={news.pageSize} />
    </InnerPage>
  );
}