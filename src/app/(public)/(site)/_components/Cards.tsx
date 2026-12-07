import { ChevronRight, Heart } from "lucide-react";
import Link from "next/link";
import { formatDate } from "@/i18n";
import type {
  PublicBookCard,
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
  // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดของ next/image
  const image = <img src={`/media/${id}`} alt={alt} loading="lazy" decoding="async" className={className ?? styles.cardImage} />;
  // ภาพปกการ์ดอยู่ในกรอบที่ตัดขอบ เพื่อให้ซูมตอน hover ได้โดยไม่ล้นการ์ด
  return className ? image : <span className={styles.imageFrame} data-frame="">{image}</span>;
}

export function ProjectCard({ project }: { project: PublicProject }) {
  return (
    <Link href={`/projects/${project.slug}`} className={styles.projectCard}>
      {project.coverMediaId ? <MediaImage id={project.coverMediaId} /> : null}
      <h3>{project.title}</h3>
      <p>{project.summary}</p>
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ width: `${project.progress}%` }} data-progress="" />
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

export function BookCard({ book }: { book: PublicBookCard }) {
  return (
    <Link href={`/books/${book.slug}`} className={styles.projectCard}>
      <MediaImage id={book.coverMediaId} alt={`ปกหนังสือ ${book.title}`} className={styles.bookCover} />
      <time dateTime={book.date}>{thaiDate(book.date)}</time>
      <h3>{book.title}</h3>
      <span className={styles.more}>
        อ่านแบบพลิกหน้า ({book.pageCount} หน้า)
        <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
      </span>
    </Link>
  );
}

export function TestimonialCard({ item }: { item: PublicTestimonial }) {
  return (
    <figure className={styles.quote}>
      <div className={styles.quoteMark} aria-hidden="true">
        <span />
        <Heart className={styles.quoteHeart} size={18} strokeWidth={2} fill="currentColor" aria-hidden="true" />
        <span />
      </div>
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