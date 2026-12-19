import { LayoutGrid, Sparkles, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { ProductCard } from "../_components/Cards";
import { reveal } from "../home-test/reveal";
import { getProductCategories, getProductsPage } from "../site-data";
import styles from "./products.module.css";

export const metadata: Metadata = {
  title: "สินค้า",
  description: "สินค้าและของที่ระลึกของมูลนิธิ เลือกชมรายละเอียดและสั่งซื้อผ่าน LINE OA",
};

type SearchQuery = {
  page?: string | string[];
  filter?: string | string[];
  category?: string | string[];
};

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function ProductsPage({ searchParams }: { searchParams?: Promise<SearchQuery> } = {}) {
  const params = (await searchParams) ?? {};
  const page = pageNumber(params.page);
  const newOnly = first(params.filter) === "new";
  const requestedCategory = newOnly ? "" : first(params.category).trim();

  const [categories, products] = await Promise.all([
    getProductCategories(),
    getProductsPage(page, { newOnly, category: requestedCategory || undefined }),
  ]);

  const activeCategory = requestedCategory && categories.includes(requestedCategory) ? requestedCategory : requestedCategory;
  const pagerQuery: Record<string, string> = newOnly
    ? { filter: "new" }
    : activeCategory
      ? { category: activeCategory }
      : {};

  const heading = newOnly ? "สินค้าใหม่" : activeCategory ? `สินค้า · ${activeCategory}` : "สินค้า";
  const lead = newOnly
    ? "รายการสินค้ามาใหม่ล่าสุดของมูลนิธิ กดดูรายละเอียดเพื่อสั่งซื้อผ่าน LINE OA"
    : "เลือกชมสินค้าและของที่ระลึกของมูลนิธิ กดดูรายละเอียดเพื่อสั่งซื้อผ่าน LINE OA";

  return (
    <InnerPage animated title={heading} lead={lead}>
      <nav className={styles.filterNav} aria-label="กรองรายการสินค้า" {...reveal("up")}>
        <Link href="/products" className={styles.filterLink} aria-current={!newOnly && !activeCategory ? "page" : undefined}>
          <LayoutGrid size={18} strokeWidth={2} aria-hidden="true" />
          ทั้งหมด
        </Link>
        <Link href="/products?filter=new" className={styles.filterLink} aria-current={newOnly ? "page" : undefined}>
          <Sparkles size={18} strokeWidth={2} aria-hidden="true" />
          สินค้าใหม่
        </Link>
        {categories.map((category) => (
          <Link
            key={category}
            href={`/products?category=${encodeURIComponent(category)}`}
            className={styles.filterLink}
            aria-current={!newOnly && activeCategory === category ? "page" : undefined}
          >
            <Tag size={16} strokeWidth={2} aria-hidden="true" />
            {category}
          </Link>
        ))}
      </nav>

      {products.items.length === 0 ? (
        <div className={styles.emptyPanel} {...reveal("up")}>
          <p>
            {newOnly
              ? "ยังไม่มีสินค้าใหม่ที่เผยแพร่ในขณะนี้"
              : activeCategory
                ? `ยังไม่มีสินค้าในหมวดหมู่ “${activeCategory}”`
                : "ยังไม่มีสินค้าที่เผยแพร่ในขณะนี้"}
          </p>
          {newOnly || activeCategory ? (
            <Link href="/products" className={styles.filterLink}>
              ดูสินค้าทั้งหมด
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className={styles.grid}>
          {products.items.map((product, index) => (
            <li key={product.slug} {...reveal("up", index % 4)} data-lift="child">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}

      <Pager
        basePath="/products"
        page={products.page}
        total={products.total}
        pageSize={products.pageSize}
        query={pagerQuery}
      />
    </InnerPage>
  );
}
