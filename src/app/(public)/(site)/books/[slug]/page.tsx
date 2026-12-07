import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { thaiDate } from "../../_components/Cards";
import { FlipBook } from "../../_components/FlipBook";
import { InnerPage } from "../../_components/InnerPage";
import { getBook } from "../../site-data";
import styles from "../../sections.module.css";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const book = await getBook((await params).slug);
  return book ? { title: book.title } : {};
}

export default async function BookDetailPage({ params }: Props) {
  const book = await getBook((await params).slug);
  if (!book) notFound();
  return (
    <InnerPage title={book.title} backHref="/books" wide>
      <time dateTime={book.date} className={styles.helper}>
        {thaiDate(book.date)}
      </time>
      <FlipBook
        title={book.title}
        pageMediaIds={book.pageMediaIds}
        thumbMediaIds={book.thumbMediaIds}
        pageWidth={book.pageWidth}
        pageHeight={book.pageHeight}
      />
    </InnerPage>
  );
}
