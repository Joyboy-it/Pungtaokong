import { ArrowRight, ChevronRight, HeartHandshake, Megaphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { bangkokDayOf } from "@/modules/site-content/kinds";
import { LinkButton } from "@/ui/LinkButton";
import type {
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import type { SiteConfig } from "../config";
import { HERO, WAYS } from "../content";
import { DONATE_HREF } from "../site-nav";
import motion from "../motion.module.css";
import sections from "../sections.module.css";
import shell from "../site.module.css";
import { CountUp } from "./CountUp";
import { FacebookFeed } from "./FacebookFeed";
import { BookCard, NewsCard, ProjectCard, TestimonialCard } from "./Cards";

/** จำนวนการ์ดบนหน้าแรกต่อส่วน พอดีกับแถวของตาราง ที่เหลือดูได้ที่หน้ารายการเต็ม */
const HOME_COUNT = { projects: 3, news: 4, testimonials: 3, books: 3 } as const;

/** ตารางการ์ดที่ไหลไปตามหน้า ไม่มีแถบเลื่อนของตัวเอง */
function CardGrid({ className, children }: { className: string; children: React.ReactNode }) {
  return <ul className={`${sections.grid} ${className}`}>{children}</ul>;
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <div className={sections.seeAll}>
      <LinkButton href={href} variant="secondary" icon={ArrowRight}>
        {label}
      </LinkButton>
    </div>
  );
}

export function NoticeBar({ notice, now = new Date() }: { notice: SiteConfig["notice"]; now?: Date }) {
  if (!notice || notice.text === "") return null;
  // วันสุดท้ายนับถึงสิ้นวันตามเวลาไทย ตรวจตอนเรนเดอร์ จึงไม่ค้างตามแคชของข้อมูล
  if (notice.showUntil && bangkokDayOf(now) > notice.showUntil) return null;
  return (
    <div className={`${sections.notice} ${motion.noticeIn}`}>
      <div className={sections.noticeInner}>
        <Megaphone size={24} strokeWidth={2} aria-hidden="true" />
        <p>{notice.text}</p>
        {notice.linkLabel ? <Link href={notice.href}>{notice.linkLabel}</Link> : null}
      </div>
    </div>
  );
}

export function Hero({ hero }: { hero: SiteConfig["hero"] }) {
  const hasImage = hero.imageSrc !== "";
  return (
    <div className={sections.heroBand}>
      <section className={`${sections.wrap} ${sections.hero} ${hasImage ? "" : sections.heroPlain}`} aria-labelledby="hero-heading">
        <div className={sections.heroText}>
          <h1 id="hero-heading" className={`${motion.heroIn} ${motion.d1}`}>
            {hero.heading}
          </h1>
          <p className={`${motion.heroIn} ${motion.d2}`}>{hero.lead}</p>
          <div className={`${sections.heroButtons} ${motion.heroIn} ${motion.d3}`}>
            <Link href={DONATE_HREF} className={`${shell.donate} ${sections.heroDonate} ${motion.donateGlow}`}>
              <HeartHandshake size={36} strokeWidth={2} aria-hidden="true" />
              <span>{hero.primaryLabel}</span>
            </Link>
          </div>
        </div>
        {hasImage ? (
          <div className={`${motion.heroFrame} ${sections.heroFramed}`}>
            {hero.uploaded ? (
              // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า
              <img src={hero.imageSrc} alt={hero.imageAlt} className={sections.heroImage} decoding="async" />
            ) : (
              <Image
                src={hero.imageSrc}
                alt={hero.imageAlt}
                width={HERO.imageWidth}
                height={HERO.imageHeight}
                className={sections.heroImage}
                priority
              />
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function Stats({ stats }: { stats: SiteConfig["stats"] }) {
  if (stats.length === 0) return null;
  return (
    <section className={sections.band} aria-label="ตัวเลขผลงาน">
      <ul className={`${sections.wrap} ${sections.stats}`}>
        {stats.map((s) => (
          <li key={s.label}>
            <span className={sections.statValue}>
              <CountUp value={s.value} /> {s.unit ? <span className={sections.statUnit}>{s.unit}</span> : null}
            </span>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** เฉพาะส่วนที่มีเนื้อหา: ว่างแล้วไม่แสดงหัวข้อ (ไม่มีส่วนว่างบนหน้าสาธารณะ) */
export function FeaturedProjects({ projects }: { projects: PublicPage<PublicProject> }) {
  if (projects.items.length === 0) return null;
  return (
    <section className={sections.wrap} aria-labelledby="featured-projects">
      <h2 id="featured-projects" className={`${motion.reveal} ${sections.sectionTitle}`}>โครงการเด่น</h2>
      <div className={motion.reveal}>
        <CardGrid className={sections.cols3}>
          {projects.items.slice(0, HOME_COUNT.projects).map((p) => (
            <li key={p.slug} className={motion.lift}>
              <ProjectCard project={p} />
            </li>
          ))}
        </CardGrid>
        <SeeAll href="/projects" label="ดูโครงการทั้งหมด" />
      </div>
    </section>
  );
}

export function NewsAndFacebook({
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
    <div className={`${sections.wrap} ${hasNews && facebook ? sections.newsBoard : ""}`}>
      {hasNews ? (
        <section aria-labelledby="latest-news" className={sections.railSection}>
          <h2 id="latest-news" className={`${motion.reveal} ${sections.sectionTitle}`}>ข่าวและกิจกรรมล่าสุด</h2>
          <div className={motion.reveal}>
            <CardGrid className={sections.cols2}>
              {news.items.slice(0, HOME_COUNT.news).map((n) => (
                <li key={n.slug} className={motion.lift}>
                  <NewsCard item={n} />
                </li>
              ))}
            </CardGrid>
            <SeeAll href="/news" label="ดูข่าวทั้งหมด" />
          </div>
        </section>
      ) : null}

      {facebook ? (
        <FacebookFeed allowed={facebookAllowed} heading={facebook.heading} maps={mapsAllowed} pageUrl={facebook.pageUrl} />
      ) : null}
    </div>
  );
}
export function HomeBooks({ books }: { books: PublicPage<PublicBookCard> }) {
  if (books.items.length === 0) return null;
  return (
    <section className={sections.wrap} aria-labelledby="home-books">
      <h2 id="home-books" className={`${motion.reveal} ${sections.sectionTitle}`}>วารสารและหนังสือ</h2>
      <div className={motion.reveal}>
        <CardGrid className={sections.cols3}>
          {books.items.slice(0, HOME_COUNT.books).map((book) => (
            <li key={book.slug} className={motion.lift}>
              <BookCard book={book} />
            </li>
          ))}
        </CardGrid>
        <SeeAll href="/books" label="ดูวารสารและหนังสือทั้งหมด" />
      </div>
    </section>
  );
}

export function Ways() {
  return (
    <section className={sections.band} aria-labelledby="ways">
      <div className={sections.wrap}>
        <h2 id="ways" className={`${motion.reveal} ${sections.sectionTitle}`}>วิธีมีส่วนร่วม</h2>
        <div className={sections.cards}>
          {WAYS.map((w) => (
            <Link key={w.title} href={w.href} className={sections.projectCard}>
              <h3>{w.title}</h3>
              <p>{w.help}</p>
              <span className={sections.more}>
                {w.cta}
                <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Testimonials({ testimonials }: { testimonials: PublicPage<PublicTestimonial> }) {
  if (testimonials.items.length === 0) return null;
  const shown = testimonials.items.slice(0, HOME_COUNT.testimonials);
  return (
    <section className={sections.wrap} aria-labelledby="voices">
      <h2 id="voices" className={`${motion.reveal} ${sections.sectionTitle}`}>เสียงจากผู้รับประโยชน์และผู้บริจาค</h2>
      <div className={motion.reveal}>
        <CardGrid className={sections.cols3}>
          {shown.map((t) => (
            <li key={t.id} className={motion.lift}>
              <TestimonialCard item={t} />
            </li>
          ))}
        </CardGrid>
        {testimonials.total > shown.length ? <SeeAll href="/stories" label="ดูทั้งหมด" /> : null}
      </div>
    </section>
  );
}

const SPONSOR_VISIBLE = { phone: 10, mid: 24, desk: 50 } as const;

export function HomeSponsorCard({ item }: { item: PublicSponsor }) {
  const picture = item.logoMediaId ? (
    // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า
    <img src={`/media/${item.logoMediaId}`} alt="" loading="lazy" decoding="async" className={sections.sponsorPhoto} />
  ) : (
    <span className={`${sections.sponsorPhoto} ${sections.sponsorBlank}`} aria-hidden="true" />
  );
  const caption = <span className={sections.sponsorCaption}>{item.name}</span>;
  return (
    <div className={sections.sponsorFrame} data-frame="">
      {item.linkUrl ? (
        <a href={item.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className={sections.sponsorHit}>
          {picture}
          {caption}
        </a>
      ) : (
        <>
          {picture}
          {caption}
        </>
      )}
    </div>
  );
}

export function Sponsors({ sponsors }: { sponsors: PublicPage<PublicSponsor> }) {
  if (sponsors.items.length === 0) return null;
  return (
    <section className={sections.band} aria-labelledby="sponsors">
      <div className={sections.wrap}>
        <h2 id="sponsors" className={`${motion.reveal} ${sections.sectionTitle}`}>ผู้สนับสนุนหลัก</h2>
        <div className={motion.reveal}>
          <ul className={`${sections.grid} ${sections.homeSponsors}`}>
            {sponsors.items.map((item, index) => (
              <li
                key={`${item.id}-${index}`}
                className={[
                  motion.lift,
                  index >= SPONSOR_VISIBLE.phone ? sections.hidePhone : "",
                  index >= SPONSOR_VISIBLE.mid ? sections.hideMid : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <HomeSponsorCard item={item} />
              </li>
            ))}
          </ul>
          {sponsors.total > SPONSOR_VISIBLE.phone ? (
            <div className={sections.seePhone}>
              <SeeAll href="/sponsors" label="ดูทั้งหมด" />
            </div>
          ) : null}
          {sponsors.total > SPONSOR_VISIBLE.mid ? (
            <div className={sections.seeMid}>
              <SeeAll href="/sponsors" label="ดูทั้งหมด" />
            </div>
          ) : null}
          {sponsors.total > SPONSOR_VISIBLE.desk ? (
            <div className={sections.seeDesk}>
              <SeeAll href="/sponsors" label="ดูทั้งหมด" />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
