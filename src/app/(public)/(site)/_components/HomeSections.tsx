import { ChevronRight, HeartHandshake, Images, Megaphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LinkButton } from "@/ui/LinkButton";
import type {
  PublicAnnouncement,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import type { SiteConfig } from "../config";
import { HERO, WAYS } from "../content";
import { DONATE_HREF } from "../site-nav";
import sections from "../sections.module.css";
import shell from "../site.module.css";
import { AllCard, AnnouncementCard, NewsCard, ProjectCard, SponsorCard, TestimonialCard } from "./Cards";
import { Rail } from "./Rail";

export function NoticeBar({ notice }: { notice: SiteConfig["notice"] }) {
  if (!notice || notice.text === "") return null;
  return (
    <div className={sections.notice}>
      <div className={sections.noticeInner}>
        <Megaphone size={24} strokeWidth={2} aria-hidden="true" />
        <p>{notice.text}</p>
        {notice.linkLabel ? <Link href={DONATE_HREF}>{notice.linkLabel}</Link> : null}
      </div>
    </div>
  );
}

export function Hero({ hero }: { hero: SiteConfig["hero"] }) {
  const hasImage = hero.imageSrc !== "";
  return (
    <section className={`${sections.wrap} ${sections.hero} ${hasImage ? "" : sections.heroPlain}`} aria-labelledby="hero-heading">
      <div className={sections.heroText}>
        <h1 id="hero-heading">{hero.heading}</h1>
        <p>{hero.lead}</p>
        <div className={sections.heroButtons}>
          <Link href={DONATE_HREF} className={shell.donate}>
            <HeartHandshake size={28} strokeWidth={2} aria-hidden="true" />
            <span>บริจาคเลย</span>
          </Link>
          <LinkButton href="/projects" variant="secondary" icon={Images}>
            ดูผลงานของเรา
          </LinkButton>
        </div>
      </div>
      {hasImage && hero.uploaded ? (
        // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า
        <img src={hero.imageSrc} alt={hero.imageAlt} className={sections.heroImage} decoding="async" />
      ) : null}
      {hasImage && !hero.uploaded ? (
        <Image
          src={hero.imageSrc}
          alt={hero.imageAlt}
          width={HERO.imageWidth}
          height={HERO.imageHeight}
          className={sections.heroImage}
          priority
        />
      ) : null}
    </section>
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
              {s.value} {s.unit ? <span className={sections.statUnit}>{s.unit}</span> : null}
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
      <h2 id="featured-projects">โครงการเด่น</h2>
      <Rail label="โครงการเด่น">
        {projects.items.map((p) => (
          <li key={p.slug}>
            <ProjectCard project={p} />
          </li>
        ))}
        <li>
          <AllCard href="/projects" label="ดูโครงการทั้งหมด" />
        </li>
      </Rail>
    </section>
  );
}

export function NewsAndBoard({ news, announcements }: { news: PublicPage<PublicNews>; announcements: PublicPage<PublicAnnouncement> }) {
  const hasNews = news.items.length > 0;
  const hasBoard = announcements.items.length > 0;
  if (!hasNews && !hasBoard) return null;
  return (
    <div className={`${sections.wrap} ${hasNews && hasBoard ? sections.newsBoard : ""}`}>
      {hasNews ? (
        <section aria-labelledby="latest-news" className={sections.railSection}>
          <h2 id="latest-news">ข่าวและกิจกรรมล่าสุด</h2>
          <Rail label="ข่าวและกิจกรรมล่าสุด">
            {news.items.map((n) => (
              <li key={n.slug}>
                <NewsCard item={n} />
              </li>
            ))}
            <li>
              <AllCard href="/news" label="ดูข่าวทั้งหมด" />
            </li>
          </Rail>
        </section>
      ) : null}

      {hasBoard ? (
        <aside aria-labelledby="board" className={sections.board}>
          <h2 id="board">บอร์ดประกาศ</h2>
          <p className={sections.helper}>ประกาศจากองค์กรภายนอก ผ่านการตรวจโดยมูลนิธิก่อนขึ้นเว็บ</p>
          <Rail label="บอร์ดประกาศ" orientation="vertical">
            {announcements.items.map((a) => (
              <li key={a.id}>
                <AnnouncementCard item={a} />
              </li>
            ))}
            {announcements.total > announcements.items.length ? (
              <li>
                <Link href="/board" className={sections.more}>
                  ดูประกาศทั้งหมด
                  <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
                </Link>
              </li>
            ) : null}
          </Rail>
        </aside>
      ) : null}
    </div>
  );
}

export function Ways() {
  return (
    <section className={sections.band} aria-labelledby="ways">
      <div className={sections.wrap}>
        <h2 id="ways">วิธีมีส่วนร่วม</h2>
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
  return (
    <section className={sections.wrap} aria-labelledby="voices">
      <h2 id="voices">เสียงจากผู้รับประโยชน์และผู้บริจาค</h2>
      <Rail label="เสียงจากผู้รับประโยชน์และผู้บริจาค">
        {testimonials.items.map((t) => (
          <li key={t.id}>
            <TestimonialCard item={t} />
          </li>
        ))}
        {testimonials.total > testimonials.items.length ? (
          <li>
            <AllCard href="/stories" label="ดูทั้งหมด" />
          </li>
        ) : null}
      </Rail>
    </section>
  );
}

export function Sponsors({ sponsors }: { sponsors: PublicPage<PublicSponsor> }) {
  if (sponsors.items.length === 0) return null;
  return (
    <section className={sections.band} aria-labelledby="sponsors">
      <div className={sections.wrap}>
        <h2 id="sponsors">ผู้สนับสนุนหลัก</h2>
        <Rail label="ผู้สนับสนุนหลัก">
          {sponsors.items.map((s) => (
            <li key={s.id}>
              <SponsorCard item={s} />
            </li>
          ))}
          {sponsors.total > sponsors.items.length ? (
            <li>
              <AllCard href="/sponsors" label="ดูทั้งหมด" />
            </li>
          ) : null}
        </Rail>
      </div>
    </section>
  );
}
