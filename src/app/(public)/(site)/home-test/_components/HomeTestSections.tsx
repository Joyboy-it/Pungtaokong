import { ArrowRight, ChevronRight, Handshake, HeartHandshake, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type {
  PublicAlbumCard,
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProduct,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import type { SiteConfig } from "../../config";
import { HERO, WAYS } from "../../content";
import { DONATE_HREF } from "../../site-nav";
import { BookCard, NewsCard, ProductCard, ProjectCard, TestimonialCard } from "../../_components/Cards";
import { CountUp } from "../../_components/CountUp";
import { FacebookFeed } from "../../_components/FacebookFeed";
import { HomeSponsorCard } from "../../_components/HomeSections";
import motion from "../../motion.module.css";
import sections from "../../sections.module.css";
import shell from "../../site.module.css";
import styles from "../home-test.module.css";
import { reveal } from "../reveal";
import { HomeAlbumShowcase } from "./HomeAlbumShowcase";

const COUNT = { projects: 3, news: 4, albums: 3, books: 3, products: 4, testimonials: 3 } as const;
const WAY_ICONS = [HeartHandshake, Users, Handshake] as const;

function Title({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className={styles.title} {...reveal("up")}>
      {children}
    </h2>
  );
}

function SeeAll({ href, label, plain = false }: { href: string; label: string; plain?: boolean }) {
  return (
    <div className={plain ? styles.seeAllPlain : styles.seeAll} {...reveal("up")}>
      <Link href={href} className={styles.seeAllLink}>
        <span>{label}</span>
        <span className={styles.seeAllIcon} aria-hidden="true">
          <ArrowRight size={17} strokeWidth={2.3} />
        </span>
      </Link>
    </div>
  );
}

export function TestHero({ hero }: { hero: SiteConfig["hero"] }) {
  const hasImage = hero.imageSrc !== "";
  return (
    <div className={styles.heroBand}>
      <section className={`${styles.wrap} ${styles.hero} ${hasImage ? "" : styles.heroPlain}`} aria-labelledby="hero-heading">
        <div className={styles.heroText}>
          <h1 id="hero-heading" className={`${styles.heroIn} ${styles.d1}`}>
            {hero.heading}
          </h1>
          <p className={`${styles.heroIn} ${styles.d2}`}>{hero.lead}</p>
          <div className={`${styles.heroIn} ${styles.d3}`}>
            <Link href={DONATE_HREF} className={`${shell.donate} ${styles.heroDonate} ${motion.donateGlow}`}>
              <HeartHandshake size={32} strokeWidth={2} aria-hidden="true" />
              <span>{hero.primaryLabel}</span>
            </Link>
          </div>
        </div>
        {hasImage ? (
          <div className={styles.heroPhoto}>
            <div className={styles.heroFrame}>
              {hero.uploaded ? (
                // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า
                <img src={hero.imageSrc} alt={hero.imageAlt} className={styles.heroImage} decoding="async" />
              ) : (
                <Image
                  src={hero.imageSrc}
                  alt={hero.imageAlt}
                  width={HERO.imageWidth}
                  height={HERO.imageHeight}
                  className={styles.heroImage}
                  priority
                />
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function TestStats({ stats }: { stats: SiteConfig["stats"] }) {
  if (stats.length === 0) return null;
  return (
    <section className={`${styles.wrap} ${styles.statsWrap}`} aria-label="ตัวเลขผลงาน">
      <ul className={styles.stats} {...reveal("up")}>
        {stats.map((s, index) => (
          <li key={s.label} className={styles.statItem} {...reveal("up", index)}>
            <span className={styles.statValue}>
              <CountUp value={s.value} /> {s.unit ? <span className={styles.statUnit}>{s.unit}</span> : null}
            </span>
            <span className={styles.statLabel}>{s.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TestProjects({ projects }: { projects: PublicPage<PublicProject> }) {
  if (projects.items.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="t-projects">
      <div className={styles.wrap}>
        <Title id="t-projects">โครงการเด่น</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {projects.items.slice(0, COUNT.projects).map((p, index) => (
            <li key={p.slug} className={`${styles.cardItem} ${styles.showcaseItem}`} {...reveal("up", index)}>
              <ProjectCard project={p} />
            </li>
          ))}
        </ul>
        <SeeAll href="/projects" label="ดูโครงการทั้งหมด" />
      </div>
    </section>
  );
}

export function TestNews({
  news,
  facebook,
  facebookAllowed,
  mapsAllowed,
}: {
  news: PublicPage<PublicNews>;
  facebook: SiteConfig["facebook"];
  facebookAllowed: boolean;
  mapsAllowed: boolean;
}) {
  const hasNews = news.items.length > 0;
  if (!hasNews && !facebook) return null;
  return (
    <section className={styles.section} aria-labelledby={hasNews ? "t-news" : "facebook-feed"}>
      <div className={`${styles.wrap} ${hasNews && facebook ? styles.newsBoard : ""}`}>
        {hasNews ? (
          <div className={styles.newsMain}>
            <Title id="t-news">ข่าวและกิจกรรมล่าสุด</Title>
            <ul className={`${styles.grid} ${styles.cols2}`}>
              {news.items.slice(0, COUNT.news).map((n, index) => (
                <li key={n.slug} className={`${styles.cardItem} ${styles.showcaseItem}`} {...reveal("up", index)}>
                  <NewsCard item={n} />
                </li>
              ))}
            </ul>
            <SeeAll href="/news" label="ดูข่าวทั้งหมด" plain />
          </div>
        ) : null}
        {facebook ? (
          <div className={styles.fbWrap} {...reveal("right")}>
            <FacebookFeed allowed={facebookAllowed} heading={facebook.heading} maps={mapsAllowed} pageUrl={facebook.pageUrl} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * โชว์เคสอัลบั้มกิจกรรมบนหน้าแรกแบบ Editorial Photo Showcase พร้อมสลับตำแหน่งภาพอัตโนมัติและคลิกสลับได้
 */
export function TestAlbums({ albums }: { albums: PublicPage<PublicAlbumCard> }) {
  if (albums.items.length === 0) return null;
  const shown = albums.items.slice(0, COUNT.albums);

  return (
    <section className={styles.section} aria-labelledby="t-albums">
      <div className={styles.wrap}>
        <Title id="t-albums">อัลบั้มกิจกรรมล่าสุด</Title>
        <HomeAlbumShowcase albums={shown} />
        <SeeAll href="/albums" label="ดูอัลบั้มทั้งหมด" />
      </div>
    </section>
  );
}

export function TestBooks({ books }: { books: PublicPage<PublicBookCard> }) {
  if (books.items.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="t-books">
      <div className={styles.wrap}>
        <Title id="t-books">วารสารและหนังสือ</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {books.items.slice(0, COUNT.books).map((book, index) => (
            <li key={book.slug} className={`${styles.cardItem} ${styles.showcaseItem} ${styles.bookItem}`} {...reveal("up", index)}>
              <BookCard book={book} />
            </li>
          ))}
        </ul>
        <SeeAll href="/books" label="ดูวารสารและหนังสือทั้งหมด" />
      </div>
    </section>
  );
}

export function TestWays() {
  return (
    <section className={`${styles.section} ${styles.dark}`} aria-labelledby="t-ways">
      <div className={styles.wrap}>
        <Title id="t-ways">วิธีมีส่วนร่วม</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {WAYS.map((w, index) => {
            const Icon = WAY_ICONS[index % WAY_ICONS.length] ?? HeartHandshake;
            return (
              <li
                key={w.title}
                className={styles.wayItem}
                {...reveal(index === 0 ? "left" : index === WAYS.length - 1 ? "right" : "up", index)}
              >
                <Link href={w.href} className={styles.wayCard}>
                  <span className={styles.wayIcon} aria-hidden="true">
                    <Icon size={32} strokeWidth={2} />
                  </span>
                  <h3>{w.title}</h3>
                  <p>{w.help}</p>
                  <span className={sections.more} data-more="">
                    {w.cta}
                    <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function TestNewProducts({ products }: { products: PublicPage<PublicProduct> }) {
  if (products.items.length === 0) return null;
  return (
    <section className={`${styles.section} ${styles.productSection}`} aria-labelledby="t-new-products">
      <div className={styles.wrap}>
        <Title id="t-new-products">สินค้าใหม่</Title>
        <ul className={`${styles.grid} ${styles.cols4}`}>
          {products.items.slice(0, COUNT.products).map((product, index) => (
            <li key={product.slug} className={`${styles.cardItem} ${styles.productItem}`} {...reveal("up", index)}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
        <SeeAll href="/products?filter=new" label="ดูสินค้าใหม่ทั้งหมด" />
      </div>
    </section>
  );
}

export function TestTestimonials({ testimonials }: { testimonials: PublicPage<PublicTestimonial> }) {
  if (testimonials.items.length === 0) return null;
  const shown = testimonials.items.slice(0, COUNT.testimonials);
  return (
    <section className={`${styles.section} ${styles.tint}`} aria-labelledby="t-voices">
      <div className={styles.wrap}>
        <Title id="t-voices">เสียงจากผู้รับประโยชน์และผู้บริจาค</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {shown.map((t, index) => (
            <li key={t.id} className={`${styles.cardItem} ${styles.quoteItem}`} {...reveal("up", index)}>
              <TestimonialCard item={t} />
            </li>
          ))}
        </ul>
        {testimonials.total > shown.length ? <SeeAll href="/stories" label="ดูทั้งหมด" /> : null}
      </div>
    </section>
  );
}

export function TestSponsors({ sponsors }: { sponsors: PublicPage<PublicSponsor> }) {
  if (sponsors.items.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="t-sponsors">
      <div className={styles.wrap}>
        <Title id="t-sponsors">ผู้สนับสนุนหลัก</Title>
        <ul className={`${styles.grid} ${styles.sponsors}`}>
          {sponsors.items.map((item, index) => (
            <li key={`${item.id}-${index}`} className={`${styles.cardItem} ${styles.sponsorItem}`} {...reveal("up", index % 5)}>
              <HomeSponsorCard item={item} />
            </li>
          ))}
        </ul>
        {sponsors.total > sponsors.items.length ? <SeeAll href="/sponsors" label="ดูทั้งหมด" /> : null}
      </div>
    </section>
  );
}
