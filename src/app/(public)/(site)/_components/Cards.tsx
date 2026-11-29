import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatDate } from "@/i18n";
import type {
  PublicAnnouncement,
  PublicNews,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import styles from "../sections.module.css";

export const thaiDate = (iso: string) => formatDate("th", new Date(iso));

const STATE_LABEL = { ongoing: "กำลังดำเนินการ", done: "เสร็จสิ้นแล้ว" } as const;

/** ภาพที่อัปโหลดผ่านหลังบ้าน เปิดผ่าน /media/[id] (เฉพาะภาพของเนื้อหาที่เผยแพร่แล้ว) alt ว่างเมื่อภาพเป็นแค่ประกอบหัวข้อข้างเคียง */
export function MediaImage({ id, alt = "", className }: { id: string; alt?: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดของ next/image
    <img src={`/media/${id}`} alt={alt} loading="lazy" decoding="async" className={className ?? styles.cardImage} />
  );
}

export function ProjectCard({ project }: { project: PublicProject }) {
  return (
    <Link href={`/projects/${project.slug}`} className={styles.projectCard}>
      {project.coverMediaId ? <MediaImage id={project.coverMediaId} /> : null}
      <h3>{project.title}</h3>
      <p>{project.summary}</p>
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ width: `${project.progress}%` }} />
      </div>
      <p className={styles.progressText}>
        ความคืบหน้า {project.progress}% · {STATE_LABEL[project.state]}
      </p>
      <span className={styles.more}>
        ดูรายละเอียด
        <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
      </span>
    </Link>
  );
}

export function NewsCard({ item }: { item: PublicNews }) {
  return (
    <article className={styles.projectCard}>
      {item.coverMediaId ? <MediaImage id={item.coverMediaId} /> : null}
      <time dateTime={item.date}>{thaiDate(item.date)}</time>
      <h3>
        <Link href={`/news/${item.slug}`} className={styles.itemTitle}>
          {item.title}
        </Link>
      </h3>
      <p>{item.summary}</p>
    </article>
  );
}

export function AnnouncementCard({ item }: { item: PublicAnnouncement }) {
  return (
    <article className={styles.boardItem}>
      <span className={styles.tag}>{item.category}</span>
      <h3 className={styles.boardTitle}>{item.title}</h3>
      {item.imageMediaId ? <MediaImage id={item.imageMediaId} /> : null}
      <p className={styles.boardText}>{item.details}</p>
      {item.contact ? <p className={styles.boardText}>ติดต่อ: {item.contact}</p> : null}
      <time dateTime={item.date}>{thaiDate(item.date)}</time>
    </article>
  );
}

export function TestimonialCard({ item }: { item: PublicTestimonial }) {
  return (
    <figure className={styles.quote}>
      <blockquote>{item.quote}</blockquote>
      <figcaption>{item.who}</figcaption>
    </figure>
  );
}

export function SponsorCard({ item }: { item: PublicSponsor }) {
  const face = item.logoMediaId ? <MediaImage id={item.logoMediaId} alt={item.name} className={styles.logo} /> : <span>{item.name}</span>;
  return (
    <div className={styles.sponsorCard}>
      <span className={styles.tag}>ผู้สนับสนุน</span>
      {item.linkUrl ? (
        <a href={item.linkUrl} rel="noopener noreferrer nofollow" className={styles.sponsorLink}>
          {face}
        </a>
      ) : (
        face
      )}
    </div>
  );
}

/** ใบสุดท้ายของแถวเลื่อน พาไปหน้ารายการเต็ม */
export function AllCard({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={`${styles.projectCard} ${styles.allCard}`}>
      <span className={styles.more}>
        {label}
        <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
      </span>
    </Link>
  );
}
