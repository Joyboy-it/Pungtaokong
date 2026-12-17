import { ArrowRight, ChevronRight, Handshake, HeartHandshake, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type {
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import type { SiteConfig } from "../../config";
import { HERO, WAYS } from "../../content";
import { DONATE_HREF } from "../../site-nav";
import { BookCard, NewsCard, ProjectCard, TestimonialCard } from "../../_components/Cards";
import { CountUp } from "../../_components/CountUp";
import { FacebookFeed } from "../../_components/FacebookFeed";
import { HomeSponsorCard } from "../../_components/HomeSections";
import motion from "../../motion.module.css";
import sections from "../../sections.module.css";
import shell from "../../site.module.css";
import styles from "../home-test.module.css";
import { reveal } from "../reveal";

const COUNT = { projects: 3, news: 4, books: 3, testimonials: 3, sponsors: 5 } as const;
const WAY_ICONS = [HeartHandshake, Users, Handshake] as const;

function Title({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className={styles.title} {...reveal("up")}>
      {children}
    </h2>
  );
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <div className={styles.seeAll} {...reveal("up")}>
      <LinkButton href={href} variant="secondary" icon={ArrowRight}>
        {label}
      </LinkButton>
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
      <ul className={styles.stats}>
        {stats.map((s, index) => (
          <li key={s.label} {...reveal("up", index)}>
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
            <li key={p.slug} className={styles.cardItem} {...reveal("up", index)}>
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
          <div className={styles.newsMain} {...reveal("left")}>
            <h2 id="t-news" className={styles.title}>
              ข่าวและกิจกรรมล่าสุด
            </h2>
            <ul className={`${styles.grid} ${styles.cols2}`}>
              {news.items.slice(0, COUNT.news).map((n) => (
                <li key={n.slug} className={styles.cardItem}>
                  <NewsCard item={n} />
                </li>
              ))}
            </ul>
            <div className={styles.seeAllPlain}>
              <LinkButton href="/news" variant="secondary" icon={ArrowRight}>
                ดูข่าวทั้งหมด
              </LinkButton>
            </div>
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

export function TestBooks({ books }: { books: PublicPage<PublicBookCard> }) {
  if (books.items.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="t-books">
      <div className={styles.wrap}>
        <Title id="t-books">วารสารและหนังสือ</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {books.items.slice(0, COUNT.books).map((book, index) => (
            <li key={book.slug} className={styles.cardItem} {...reveal("up", index)}>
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
              <li key={w.title} {...reveal(index === 0 ? "left" : index === WAYS.length - 1 ? "right" : "up", index)}>
                <Link href={w.href} className={styles.wayCard}>
                  <span className={styles.wayIcon} aria-hidden="true">
                    <Icon size={32} strokeWidth={2} />
                  </span>
                  <h3>{w.title}</h3>
                  <p>{w.help}</p>
                  <span className={sections.more}>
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

export function TestTestimonials({ testimonials }: { testimonials: PublicPage<PublicTestimonial> }) {
  if (testimonials.items.length === 0) return null;
  const shown = testimonials.items.slice(0, COUNT.testimonials);
  return (
    <section className={`${styles.section} ${styles.tint}`} aria-labelledby="t-voices">
      <div className={styles.wrap}>
        <Title id="t-voices">เสียงจากผู้รับประโยชน์และผู้บริจาค</Title>
        <ul className={`${styles.grid} ${styles.cols3}`}>
          {shown.map((t, index) => (
            <li key={t.id} className={styles.cardItem} {...reveal("up", index)}>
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
          {sponsors.items.slice(0, COUNT.sponsors).map((item, index) => (
            <li key={`${item.id}-${index}`} className={styles.cardItem} {...reveal("up", index)}>
              <HomeSponsorCard item={item} />
            </li>
          ))}
        </ul>
        {sponsors.total > COUNT.sponsors ? <SeeAll href="/sponsors" label="ดูทั้งหมด" /> : null}
      </div>
    </section>
  );
}
