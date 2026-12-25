import { Cookie } from "lucide-react";
import Link from "next/link";
import { PRIVACY_HREF } from "../site-nav";
import styles from "../site.module.css";
import { EmbedChoice } from "./EmbedChoice";

function describeProviders({ facebook, maps, youtube }: { facebook: boolean; maps: boolean; youtube: boolean }): string {
  const names: string[] = [];
  if (facebook) names.push("ฟีด Facebook");
  if (maps) names.push("แผนที่ Google");
  if (youtube) names.push("วิดีโอ YouTube");
  if (names.length === 0) return "บริการภายนอก";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} และ${names[1]}`;
  return `${names.slice(0, -1).join(" ")} และ${names[names.length - 1]}`;
}

/** ถามครั้งเดียวเมื่อยังไม่เคยเลือก และยังมีการฝังอย่างน้อยหนึ่งอย่าง เป็นการ์ดลอย ไม่ล็อกหน้าจอ */
export function ConsentNotice({
  facebook,
  maps,
  youtube = false,
}: {
  facebook: boolean;
  maps: boolean;
  youtube?: boolean;
}) {
  const embedded = describeProviders({ facebook, maps, youtube });
  return (
    <section aria-label="การใช้คุกกี้" className={styles.consent}>
      <div className={styles.consentContent}>
        <div className={styles.consentHead}>
          <div className={styles.consentIcon} aria-hidden="true">
            <Cookie size={28} strokeWidth={2} />
          </div>
          <p className={styles.consentTitle}>เว็บไซต์นี้ใช้คุกกี้</p>
        </div>
        <p className={styles.consentText}>
          เราใช้คุกกี้ที่จำเป็นเพื่อให้เว็บไซต์ทำงานได้ และแสดงเนื้อหาจาก{embedded} ซึ่งผู้ให้บริการอาจเก็บข้อมูลการเข้าใช้งานของท่าน
          เราไม่ใช้คุกกี้เพื่อการโฆษณาหรือวิเคราะห์การเข้าชม ดูรายละเอียดที่{" "}
          <Link href={PRIVACY_HREF}>นโยบายข้อมูลส่วนบุคคล</Link>
        </p>
      </div>
      <div className={styles.consentActions}>
        <EmbedChoice
          className={styles.consentAccept}
          facebook={facebook}
          icon="accept"
          label="ยอมรับทั้งหมด"
          maps={maps}
          youtube={youtube}
        />
        <EmbedChoice
          className={styles.consentReject}
          facebook={false}
          icon="necessary"
          label="ใช้เฉพาะที่จำเป็น"
          maps={false}
          youtube={false}
        />
      </div>
    </section>
  );
}
