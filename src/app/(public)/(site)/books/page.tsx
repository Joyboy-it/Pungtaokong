import type { Metadata } from "next";
import { BookCard } from "../_components/Cards";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { reveal } from "../home-test/reveal";
import { getBooksPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "วารสารและหนังสือ",
  description: "หนังสือประชาสัมพันธ์และวารสารของมูลนิธิ อ่านออนไลน์แบบพลิกหน้า",
};

export default async function BooksPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const books = await getBooksPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage animated title="วารสารและหนังสือ" lead="หนังสือประชาสัมพันธ์และวารสารของมูลนิธิ เปิดอ่านออนไลน์แบบพลิกหน้าได้ทันที">
      {books.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีหนังสือที่เผยแพร่ในขณะนี้</p>
      ) : (
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {books.items.map((book, index) => (
            <li key={book.slug} {...reveal("up", index % 3)} data-lift="child">
              <BookCard book={book} />
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/books" page={books.page} total={books.total} pageSize={books.pageSize} />
    </InnerPage>
  );
}
