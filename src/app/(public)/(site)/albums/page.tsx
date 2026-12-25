import { Calendar, RotateCcw, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlbumCard } from "../_components/Cards";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { reveal } from "../home-test/reveal";
import { getAlbumFilters, getAlbumsPage } from "../site-data";
import styles from "./albums.module.css";

export const metadata: Metadata = {
  title: "อัลบั้มกิจกรรม",
  description: "รวมภาพถ่ายและวิดีโอประทับใจในแต่ละกิจกรรมของมูลนิธิ เลือกชมตามปีและหมวดกิจกรรม",
};

type SearchQuery = {
  page?: string | string[];
  year?: string | string[];
  category?: string | string[];
};

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function parseYear(raw: string): number | undefined {
  if (!/^\d{4}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= 1900 && n <= 2500 ? n : undefined;
}

function buildHref(params: { year?: number; category?: string }): string {
  const query = new URLSearchParams();
  if (params.year) query.set("year", String(params.year));
  if (params.category) query.set("category", params.category);
  const qs = query.toString();
  return qs ? `/albums?${qs}` : "/albums";
}

export default async function AlbumsPage({ searchParams }: { searchParams?: Promise<SearchQuery> } = {}) {
  const params = (await searchParams) ?? {};
  const page = pageNumber(params.page);
  const year = parseYear(first(params.year).trim());
  const category = first(params.category).trim() || undefined;

  const [filters, albums] = await Promise.all([
    getAlbumFilters(),
    getAlbumsPage(page, { year, category }),
  ]);

  const pagerQuery: Record<string, string> = {};
  if (year) pagerQuery.year = String(year);
  if (category) pagerQuery.category = category;

  const headingParts = ["อัลบั้มกิจกรรม"];
  if (category) headingParts.push(category);
  if (year) headingParts.push(`พ.ศ. ${year + 543}`);

  return (
    <InnerPage
      animated
      title={headingParts.join(" · ")}
      lead="รวมภาพถ่ายและวิดีโอความประทับใจจากกิจกรรมและงานบุญของมูลนิธิ กดเข้าแต่ละอัลบั้มเพื่อชมภาพขนาดใหญ่เต็มจอ"
    >
      {filters.years.length > 0 || filters.categories.length > 0 ? (
        <nav className={styles.filterBar} aria-label="กรองอัลบั้มกิจกรรม" {...reveal("up")}>
          <div className={styles.filterGroups}>
            {filters.years.length > 0 ? (
              <div className={styles.filterGroup} role="group" aria-label="ปี พ.ศ.">
                <span className={styles.filterGroupLabel}>
                  <Calendar size={15} strokeWidth={2} aria-hidden="true" />
                  ปี พ.ศ.
                </span>
                <div className={styles.filterTrack}>
                  <Link href={buildHref({ category })} className={styles.filterLink} aria-current={!year ? "page" : undefined}>
                    ทุกปี
                  </Link>
                  {filters.years.map((y) => (
                    <Link
                      key={y}
                      href={buildHref({ year: y, category })}
                      className={styles.filterLink}
                      aria-current={year === y ? "page" : undefined}
                    >
                      พ.ศ. {y + 543}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {filters.years.length > 0 && filters.categories.length > 0 ? (
              <span className={styles.filterDivider} aria-hidden="true" />
            ) : null}

            {filters.categories.length > 0 ? (
              <div className={styles.filterGroup} role="group" aria-label="หมวดกิจกรรม">
                <span className={styles.filterGroupLabel}>
                  <Tag size={15} strokeWidth={2} aria-hidden="true" />
                  หมวดกิจกรรม
                </span>
                <div className={styles.filterTrack}>
                  <Link href={buildHref({ year })} className={styles.filterLink} aria-current={!category ? "page" : undefined}>
                    ทุกหมวด
                  </Link>
                  {filters.categories.map((cat) => (
                    <Link
                      key={cat}
                      href={buildHref({ year, category: cat })}
                      className={styles.filterLink}
                      aria-current={category === cat ? "page" : undefined}
                    >
                      {cat}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className={styles.filterMeta}>
            <span className={styles.filterCount}>{albums.total.toLocaleString("th-TH")} อัลบั้ม</span>
            {year || category ? (
              <Link href="/albums" className={styles.filterReset}>
                <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
                ล้างตัวกรอง
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}

      {albums.items.length === 0 ? (
        <div className={styles.emptyPanel} {...reveal("up")}>
          <p>
            {year || category
              ? "ยังไม่พบอัลบั้มกิจกรรมที่ตรงกับเงื่อนไขที่เลือก"
              : "ยังไม่มีอัลบั้มกิจกรรมที่เผยแพร่ในขณะนี้"}
          </p>
          {year || category ? (
            <Link href="/albums" className={styles.filterReset}>
              ดูอัลบั้มทั้งหมด
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className={styles.albumGrid}>
          {albums.items.map((album, index) => (
            <li key={album.slug} {...reveal("up", index % 3)} data-lift="child">
              <AlbumCard album={album} />
            </li>
          ))}
        </ul>
      )}

      <Pager basePath="/albums" page={albums.page} total={albums.total} pageSize={albums.pageSize} query={pagerQuery} />
    </InnerPage>
  );
}
