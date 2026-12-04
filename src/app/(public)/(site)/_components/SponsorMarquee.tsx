import type { CSSProperties, ReactNode } from "react";
import type { PublicSponsor } from "@/modules/site-content";
import marquee from "../marquee.module.css";
import motion from "../motion.module.css";
import sections from "../sections.module.css";

/** น้อยกว่านี้แสดงเป็นแถวนิ่งตรงกลาง ไม่เลื่อน (ไม่สร้างรายการสมมติมาเติม) */
const MIN_TO_MOVE = 5;
/** ชุดหนึ่งมีการ์ดอย่างน้อยเท่านี้ ให้เต็มจอกว้างโดยไม่มีช่องว่าง ซ้ำเฉพาะผู้สนับสนุนจริงที่มี */
const MIN_PER_SET = 12;

type Props = { sponsors: PublicSponsor[]; footer?: ReactNode };

function Card({ item, repeated, sibling }: { item: PublicSponsor; repeated: boolean; sibling: boolean }) {
  // ชื่ออยู่ใต้ภาพเป็นข้อความที่มองเห็น จึงไม่ใส่ชื่อซ้ำใน alt และไม่ใส่ชื่อซ้ำในช่องภาพเมื่อยังไม่มีโลโก้
  const picture = item.logoMediaId ? (
    // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า
    <img src={`/media/${item.logoMediaId}`} alt="" loading="lazy" decoding="async" className={marquee.logo} />
  ) : (
    <span className={`${marquee.logo} ${marquee.blank}`} aria-hidden="true" />
  );
  const caption = <span className={marquee.caption}>{item.name}</span>;
  // การ์ดที่ซ้ำเพื่อให้เลื่อนไร้รอยต่อต้องไม่ถูกอ่านซ้ำและไม่รับโฟกัสคีย์บอร์ด
  const hidden = repeated ? ({ "aria-hidden": true, inert: true } as const) : {};
  return (
    <li className={`${marquee.item} ${sibling ? marquee.dup : ""}`} {...hidden}>
      <div className={marquee.card}>
        {item.linkUrl ? (
          <a href={item.linkUrl} rel="noopener noreferrer nofollow" className={marquee.link}>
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
    </li>
  );
}

/**
 * แถบโลโก้ผู้สนับสนุนแถวเดียว (ADR 0014): เลื่อนขวาไปซ้ายด้วย CSS ล้วน หยุดเมื่อเมาส์ชี้ แตะค้าง หรือโฟกัสอยู่ในแถบ
 * ผู้ที่ปิดการเคลื่อนไหวเห็นโลโก้ทั้งหมดนิ่ง ๆ ข้อมูลทั้งหมดมาจากผู้สนับสนุนที่เผยแพร่แล้วของหลังบ้าน
 */
export function SponsorMarquee({ sponsors, footer }: Props) {
  const moving = sponsors.length >= MIN_TO_MOVE;
  const perSet = moving ? Math.ceil(MIN_PER_SET / sponsors.length) * sponsors.length : sponsors.length;
  const set = Array.from({ length: perSet }, (_, i) => sponsors[i % sponsors.length]);

  return (
    <div className={marquee.root}>
      <div className={sections.wrap}>
        <h2 id="sponsors" className={`${marquee.head} ${motion.reveal}`}>
          ผู้สนับสนุนหลัก
        </h2>
      </div>
      {moving ? (
        <div className={`${marquee.viewport} ${marquee.live}`}>
          <div className={marquee.track} data-marquee="" style={{ "--count": perSet } as CSSProperties}>
            <ul className={marquee.set}>
              {set.map((item, i) => (
                <Card key={i} item={item} repeated={i >= sponsors.length} sibling={i >= sponsors.length} />
              ))}
            </ul>
            <ul className={marquee.copy} aria-hidden="true" inert>
              {set.map((item, i) => (
                <Card key={i} item={item} repeated={false} sibling={false} />
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className={marquee.viewport}>
          <ul className={marquee.set}>
            {set.map((item, i) => (
              <Card key={i} item={item} repeated={false} sibling={false} />
            ))}
          </ul>
        </div>
      )}
      {footer ? <div className={sections.wrap}>{footer}</div> : null}
    </div>
  );
}
