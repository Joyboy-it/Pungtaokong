import { Building2, ChevronDown, Eye, ShieldCheck, Target, UserCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AboutDirectoryIcon, AboutSetting } from "@/modules/site-content/about";
import { LotusMark } from "../../_components/Ornament";
import { MotionController } from "../../home-test/_components/MotionController";
import { enter, reveal, type RevealEffect } from "../../home-test/reveal";
import motion from "../../page-motion.module.css";
import { AboutDocuments } from "./AboutDocuments";
import styles from "../about.module.css";

const DIRECTORY_ICONS: Record<AboutDirectoryIcon, LucideIcon> = {
  users: Users,
  shield: ShieldCheck,
  userCheck: UserCheck,
  building: Building2,
};

/** รายชื่อที่ยาวกว่านี้จะขยายเต็มแถวและแบ่งเป็นหลายคอลัมน์ เพื่อไม่ให้หน้ายาวเกินไป */
const WIDE_LIST_MIN = 8;

/** ดอกบัวทองซ้อนกลีบพร้อมเส้นทองสองข้าง ใช้ใต้หัวเรื่องของหน้านี้ ไม่มีความหมายเชิงเนื้อหา */
function LotusOrnament() {
  return (
    <div className={styles.ornament} aria-hidden="true">
      <span className={styles.ornamentLine} />
      <svg className={styles.ornamentLotus} viewBox="0 0 120 68" focusable="false">
        <defs>
          <linearGradient id="about-lotus-outer" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9c964" />
            <stop offset="1" stopColor="#a8780f" />
          </linearGradient>
          <linearGradient id="about-lotus-inner" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6dc8e" />
            <stop offset="1" stopColor="#c8962a" />
          </linearGradient>
          <linearGradient id="about-lotus-center" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff1c2" />
            <stop offset="1" stopColor="#d7a93b" />
          </linearGradient>
        </defs>
        <g strokeLinejoin="round" strokeWidth="1.4" stroke="#8a5f0a">
          <path d="M60 56 C40 60 16 54 5 37 C26 33 48 41 60 56Z" fill="url(#about-lotus-outer)" />
          <path d="M60 56 C80 60 104 54 115 37 C94 33 72 41 60 56Z" fill="url(#about-lotus-outer)" />
          <path d="M60 56 C44 50 30 38 28 19 C44 23 56 36 60 56Z" fill="url(#about-lotus-inner)" />
          <path d="M60 56 C76 50 90 38 92 19 C76 23 64 36 60 56Z" fill="url(#about-lotus-inner)" />
          <path d="M60 5 C71 20 71 41 60 56 C49 41 49 20 60 5Z" fill="url(#about-lotus-center)" />
        </g>
        <path d="M60 14 C63 26 63 38 60 48" fill="none" stroke="#b98a1e" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
        <path d="M32 62 C46 67 74 67 88 62" fill="none" stroke="#b98a1e" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className={`${styles.ornamentLine} ${styles.ornamentLineEnd}`} />
    </div>
  );
}

function SectionPill({ number, title, headingId, animated }: { number: string; title: string; headingId: string; animated?: boolean }) {
  return (
    <div className={styles.pillRow} {...(animated ? reveal("up") : {})}>
      <h2 id={headingId} className={styles.pill}>
        <span className={styles.pillBadge} aria-hidden="true">
          <LotusMark className={styles.pillLotus} />
        </span>
        <span className={styles.pillNumber}>{number}</span>
        <span>{title}</span>
      </h2>
    </div>
  );
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/** มุมมองหลักของหน้า /about ใช้ร่วมกันระหว่างหน้าสาธารณะและหน้าตัวอย่างฉบับร่างของเจ้าหน้าที่ */
export function AboutView({
  about,
  mediaBase = "/media",
  animated = false,
}: {
  about: AboutSetting;
  mediaBase?: string;
  /** เปิดเอฟเฟกต์เปิดหน้าและเลื่อนถึงแล้วเล่นแบบหน้าแรก เฉพาะหน้าสาธารณะ (หน้าตัวอย่างของเจ้าหน้าที่ไม่ใช้) */
  animated?: boolean;
}) {
  const fx = (effect: RevealEffect, step = 0) => (animated ? reveal(effect, step) : {});
  const intro = (step = 0) => (animated ? enter(step) : {});
  const historyParagraphs = splitParagraphs(about.history);
  const hasHistory = Boolean(historyParagraphs.length > 0 || about.historyImageMediaId || about.timeline.length > 0);
  const hasVision = Boolean(about.vision || about.mission.length > 0);
  const hasBoard = Boolean(about.chairpersonName || about.committees.length > 0);
  const hasDirectory = about.directories.length > 0;
  const hasDocuments = about.documents.length > 0;

  const historyColumns =
    about.historyImageMediaId && about.timeline.length > 0
      ? "3"
      : about.historyImageMediaId
        ? "2-photo"
        : about.timeline.length > 0
          ? "2-timeline"
          : "1";

  return (
    <div className={animated ? `${styles.page} ${motion.motion}` : styles.page} data-motion={animated ? "js" : undefined} data-frame={animated ? "wide" : undefined}>
      {animated ? <MotionController /> : null}
      <header className={styles.hero}>
        <div className={styles.heroInner}>
          <h1 className={styles.heroTitle} {...intro()}>
            เกี่ยวกับเรา
          </h1>
          {about.heroSubtitle ? (
            <p className={styles.heroSubtitle} {...intro(1)}>
              {about.heroSubtitle}
            </p>
          ) : null}
          <LotusOrnament />
          {about.heroTagline ? (
            <p className={styles.heroTagline} {...intro(2)}>
              {about.heroTagline}
            </p>
          ) : null}
        </div>
      </header>

      <div className={styles.inner}>
        {hasHistory ? (
          <section id="history" className={styles.section} aria-labelledby="about-history-title">
            <SectionPill number="01" title="ประวัติความเป็นมา" headingId="about-history-title" animated={animated} />
            <div className={styles.panel}>
              <div className={styles.historyGrid} data-columns={historyColumns}>
                {historyParagraphs.length > 0 || about.historyImageMediaId ? (
                  <div className={styles.historyStory}>
                    {about.historyImageMediaId ? (
                      <div className={styles.historyPhotoFrame} {...fx("left")}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทางสื่อที่ตรวจสิทธิ์เอง */}
                        <img
                          src={`${mediaBase}/${about.historyImageMediaId}`}
                          alt={about.historyImageAlt || "ภาพประวัติความเป็นมาของมูลนิธิ"}
                          className={styles.historyPhoto}
                        />
                      </div>
                    ) : null}
                    {historyParagraphs.length > 0 ? (
                      <div className={styles.historyCopy}>
                        {historyParagraphs.map((paragraph, index) => (
                          <p key={index} {...fx("up", Math.min(index, 2))}>
                            {paragraph}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {about.timeline.length > 0 ? (
                  <div className={styles.timelinePanel} {...fx("right")}>
                    <h3 className={styles.timelineHeading}>ไทม์ไลน์เหตุการณ์สำคัญ</h3>
                    <ol className={styles.timeline} aria-label="ไทม์ไลน์ประวัติความเป็นมา">
                      {about.timeline.map((item, index) => (
                        <li key={`${item.year}-${index}`} className={styles.timelineItem} {...fx("left", index % 3)}>
                          <span className={styles.timelineYear}>{item.year}</span>
                          <p className={styles.timelineDesc}>{item.description}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {hasVision ? (
          <section id="vision" className={styles.section} aria-labelledby="about-vision-title">
            <SectionPill number="02" title="วิสัยทัศน์และพันธกิจ" headingId="about-vision-title" animated={animated} />
            <div className={styles.visionWrap}>
              {about.vision ? (
                <article className={`${styles.visionCard} ${styles.visionCardFirst}`} {...fx("left")}>
                  <span className={styles.goldCircle} aria-hidden="true">
                    <Eye size={28} strokeWidth={2} />
                  </span>
                  <div className={styles.visionBody}>
                    <h3 className={styles.cardHeading}>วิสัยทัศน์</h3>
                    <p className={styles.visionQuote}>“{about.vision}”</p>
                  </div>
                </article>
              ) : null}
              {about.mission.length > 0 ? (
                <article className={`${styles.visionCard} ${!about.vision ? styles.visionCardFirst : ""}`} {...fx("right")}>
                  <span className={styles.goldCircle} aria-hidden="true">
                    <Target size={28} strokeWidth={2} />
                  </span>
                  <div className={styles.visionBody}>
                    <h3 className={styles.cardHeading}>พันธกิจ</h3>
                    <ul className={styles.missionList}>
                      {about.mission.map((item, index) => (
                        <li key={`${item}-${index}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </article>
              ) : null}
            </div>
          </section>
        ) : null}

        {hasBoard ? (
          <section id="board" className={styles.section} aria-labelledby="about-board-title">
            <SectionPill number="03" title="คณะกรรมการ" headingId="about-board-title" animated={animated} />
            <div className={styles.panel}>
              {about.chairpersonName ? (
                <div className={styles.chairperson} {...fx("up")}>
                  <span className={styles.goldCircle} aria-hidden="true">
                    <Users size={28} strokeWidth={2} />
                  </span>
                  <div className={styles.chairpersonBody}>
                    <h3 className={styles.chairpersonLabel}>{about.chairpersonRole || "ประธานกรรมการ"}</h3>
                    <p className={styles.chairpersonText}>{about.chairpersonName}</p>
                  </div>
                </div>
              ) : null}

              {about.committees.length > 0 ? (
                <>
                  <h3 className={styles.subHeading}>รายชื่อคณะกรรมการชุดต่าง ๆ</h3>
                  <div className={styles.committeeGrid}>
                    {about.committees.map((group, index) => (
                      <details
                        key={`${group.title}-${index}`}
                        className={styles.accordion}
                        data-wide={group.members.length > WIDE_LIST_MIN ? "true" : undefined}
                        open
                        {...fx("up", index % 3)}
                      >
                        <summary className={styles.accordionSummary}>
                          <span className={styles.accordionTitle}>
                            {index + 1}. {group.title}
                          </span>
                          <span className={styles.accordionMeta}>
                            <span className={styles.countChip}>{group.members.length} รายชื่อ</span>
                            <ChevronDown size={20} strokeWidth={2.25} className={styles.chevron} aria-hidden="true" />
                          </span>
                        </summary>
                        {group.members.length > 0 ? (
                          <ul className={styles.memberList}>
                            {group.members.map((member, mIndex) => (
                              <li key={`${member.name}-${mIndex}`} className={styles.memberItem}>
                                <span className={styles.memberName}>{member.name}</span>
                                {member.role ? <span className={styles.memberRole}>{member.role}</span> : null}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className={styles.emptyNote}>ยังไม่มีรายชื่อในชุดนี้</p>
                        )}
                      </details>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </section>
        ) : null}

        {hasDirectory ? (
          <section id="directory" className={styles.section} aria-labelledby="about-directory-title">
            <SectionPill number="04" title="ทำเนียบ" headingId="about-directory-title" animated={animated} />
            <div className={styles.panel}>
              <div className={styles.directoryGrid}>
                {about.directories.map((group, index) => {
                  const Icon = DIRECTORY_ICONS[group.icon] ?? Users;
                  return (
                    <article
                      key={`${group.title}-${index}`}
                      className={styles.directoryCard}
                      data-wide={group.members.length > WIDE_LIST_MIN ? "true" : undefined}
                      {...fx("up", index % 3)}
                    >
                      <span className={styles.goldCircle} aria-hidden="true">
                        <Icon size={26} strokeWidth={2} />
                      </span>
                      <h3 className={styles.directoryTitle}>{group.title}</h3>
                      {group.summary ? <p className={styles.directorySummary}>{group.summary}</p> : null}
                      {group.members.length > 0 ? (
                        <details className={styles.directoryDetails} open>
                          <summary className={styles.directoryToggle}>
                            <span>รายชื่อ ({group.members.length} คน)</span>
                            <ChevronDown size={18} strokeWidth={2.25} className={styles.chevron} aria-hidden="true" />
                          </summary>
                          <ul className={styles.directoryMembers}>
                            {group.members.map((member, mIndex) => (
                              <li key={`${member.name}-${mIndex}`} className={styles.memberItem}>
                                <span className={styles.memberName}>{member.name}</span>
                                {member.role ? <span className={styles.memberRole}>{member.role}</span> : null}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}

        {hasDocuments ? (
          <section id="license" className={styles.section} aria-labelledby="about-license-title">
            <SectionPill number="05" title="ใบอนุญาตและการจดทะเบียน" headingId="about-license-title" animated={animated} />
            <div className={styles.panel}>
              <AboutDocuments documents={about.documents} mediaBase={mediaBase} />
            </div>
          </section>
        ) : null}
      </div>

      <LotusMark className={`${styles.lotusCorner} ${styles.lotusLeft}`} />
      <LotusMark className={`${styles.lotusCorner} ${styles.lotusRight}`} />
    </div>
  );
}
