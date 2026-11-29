import type { Metadata } from "next";
import { TestimonialCard } from "../_components/Cards";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { getTestimonialsPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "เสียงจากผู้รับประโยชน์และผู้บริจาค",
  description: "ข้อความจากผู้รับประโยชน์และผู้บริจาคที่ให้ความยินยอมเผยแพร่",
};

export default async function StoriesPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const stories = await getTestimonialsPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage title="เสียงจากผู้รับประโยชน์และผู้บริจาค" lead="ข้อความที่เจ้าของคำพูดให้ความยินยอมเผยแพร่แล้ว" backHref="/">
      {stories.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีข้อความที่เผยแพร่ในขณะนี้</p>
      ) : (
        <ul className={styles.cards}>
          {stories.items.map((t) => (
            <li key={t.id}>
              <TestimonialCard item={t} />
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/stories" page={stories.page} total={stories.total} pageSize={stories.pageSize} />
    </InnerPage>
  );
}