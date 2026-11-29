import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InnerPage } from "../../_components/InnerPage";
import { MediaImage, thaiDate } from "../../_components/Cards";
import { getNews } from "../../site-data";
import styles from "../../sections.module.css";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await getNews((await params).slug);
  return item ? { title: item.title, description: item.summary } : {};
}

export default async function NewsDetailPage({ params }: Props) {
  const item = await getNews((await params).slug);
  if (!item) notFound();
  return (
    <InnerPage title={item.title} backHref="/news">
      <time dateTime={item.date} className={styles.helper}>
        {thaiDate(item.date)}
      </time>
      {item.coverMediaId ? <MediaImage id={item.coverMediaId} /> : null}
      <div className={styles.prose}>
        {item.body.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
    </InnerPage>
  );
}