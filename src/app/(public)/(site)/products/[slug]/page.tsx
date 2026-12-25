import { CheckCircle2, MessageCircle, PackageX, Phone, Sparkles, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { siteUrl } from "@/app/site-url";
import { buildLineOrderLink, formatThbPrice } from "@/modules/site-content";
import { InnerPage } from "../../_components/InnerPage";
import { PhotoAlbum } from "../../_components/PhotoAlbum";
import { getConfig, getProduct } from "../../site-data";
import styles from "../products.module.css";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return {};
  const description = product.summary || `${product.title} ราคา ${formatThbPrice(product.price)} บาท`;
  return { title: product.title, description };
}

export default async function ProductDetailPage({ params }: Props) {
  const { slug } = await params;
  const [product, config] = await Promise.all([getProduct(slug), getConfig()]);
  if (!product) notFound();

  const mediaIds = (product.galleryMediaIds ?? []).length > 0
    ? product.galleryMediaIds
    : product.coverMediaId
      ? [product.coverMediaId]
      : [];
  const inStock = product.availability === "in_stock";
  const productUrl = `${siteUrl()}/products/${product.slug}`;
  const lineLink = buildLineOrderLink(
    config.contact.lineOa,
    { title: product.title, sku: product.sku, price: product.price, url: productUrl },
    inStock ? "order" : "inquiry",
  );

  return (
    <InnerPage title={product.title} lead={product.summary || undefined} backHref="/products" frame="wide">
      <div className={styles.detailLayout}>
        {mediaIds.length > 0 ? (
          <div className={styles.detailMedia}>
            <PhotoAlbum title={product.title} ids={mediaIds} />
          </div>
        ) : null}

        <div className={styles.detailInfo}>
          <section className={styles.detailPanel} aria-label="ข้อมูลสินค้าและช่องทางสั่งซื้อ">
            <div className={styles.badgeRow}>
              {inStock ? (
                <span className={styles.badgeInStock}>
                  <CheckCircle2 size={16} strokeWidth={2.2} aria-hidden="true" />
                  พร้อมจำหน่าย
                </span>
              ) : (
                <span className={styles.badgeOutOfStock}>
                  <PackageX size={16} strokeWidth={2.2} aria-hidden="true" />
                  สินค้าหมดชั่วคราว
                </span>
              )}
              {product.isNew ? (
                <span className={styles.badgeNew}>
                  <Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />
                  สินค้าใหม่
                </span>
              ) : null}
              {product.category ? (
                <span className={styles.badgeCategory}>
                  <Tag size={15} strokeWidth={2} aria-hidden="true" />
                  {product.category}
                </span>
              ) : null}
            </div>

            {product.sku ? <p className={styles.sku}>รหัสสินค้า: {product.sku}</p> : null}

            <div className={styles.priceBlock}>
              <span className={styles.priceLabel}>ราคา</span>
              <p className={styles.priceValue}>
                {formatThbPrice(product.price)} <span className={styles.priceUnit}>บาท</span>
              </p>
            </div>

            <div className={styles.orderBox}>
              {lineLink ? (
                <>
                  <a
                    href={lineLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={inStock ? styles.lineOrderBtn : styles.lineSecondaryBtn}
                  >
                    <MessageCircle size={22} strokeWidth={2} aria-hidden="true" />
                    <span>{inStock ? "สั่งซื้อผ่าน LINE" : "สอบถามสินค้าผ่าน LINE"}</span>
                  </a>
                  <p className={styles.orderNote}>
                    {lineLink.isDirectMessage
                      ? "กดปุ่มเพื่อเปิดแชท LINE OA ของมูลนิธิ พร้อมเติมชื่อและรหัสสินค้าให้อัตโนมัติ"
                      : "กดปุ่มเพื่อเปิด LINE OA ของมูลนิธิ และแจ้งชื่อหรือรหัสสินค้าที่ต้องการ"}
                  </p>
                </>
              ) : (
                <>
                  <Link href="/contact" className={styles.lineSecondaryBtn}>
                    <Phone size={20} strokeWidth={2} aria-hidden="true" />
                    <span>ติดต่อสอบถามและสั่งซื้อ</span>
                  </Link>
                  <p className={styles.orderNote}>สอบถามรายละเอียดและช่องทางการสั่งซื้อได้ที่หน้าติดต่อมูลนิธิ</p>
                </>
              )}

              {config.contact.phone ? (
                <p className={styles.altContact}>
                  <Phone size={18} strokeWidth={2} aria-hidden="true" />
                  <span>สอบถามเพิ่มเติม โทร {config.contact.phone}</span>
                </p>
              ) : null}
            </div>

            {product.body.length > 0 ? (
              <div className={styles.description}>
                <h2>รายละเอียดสินค้า</h2>
                {product.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </InnerPage>
  );
}
