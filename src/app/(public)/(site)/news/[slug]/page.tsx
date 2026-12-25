import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InnerPage } from "../../_components/InnerPage";
import { thaiDate } from "../../_components/Cards";
import { PhotoAlbum } from "../../_components/PhotoAlbum";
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
      <PhotoAlbum title={item.title} ids={(item.galleryMediaIds ?? []).length > 0 ? item.galleryMediaIds : item.coverMediaId ? [item.coverMediaId] : []} />
      <div className={styles.prose}>
        {item.body.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
    </InnerPage>
  );
}