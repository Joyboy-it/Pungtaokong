import styles from "../sections.module.css";

/** ดอกบัวลายเส้นสำหรับตกแต่ง ไม่มีความหมายเชิงเนื้อหา */
export function LotusMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 60" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M50 4 C59 19 59 38 50 52 C41 38 41 19 50 4Z" />
      <path d="M50 52 C35 46 21 34 19 15 C34 19 46 32 50 52Z" />
      <path d="M50 52 C65 46 79 34 81 15 C66 19 54 32 50 52Z" />
      <path d="M50 52 C32 55 12 49 3 34 C20 31 40 38 50 52Z" />
      <path d="M50 52 C68 55 88 49 97 34 C80 31 60 38 50 52Z" />
    </svg>
  );
}

/** เส้นทองสองข้างดอกบัว วางใต้หัวเรื่องหน้า */
export function Ornament() {
  return (
    <div className={styles.ornament} aria-hidden="true">
      <span />
      <LotusMark className={styles.ornamentLotus} />
      <span />
    </div>
  );
}

/** ดอกบัวจางที่มุมล่างของหน้า แสดงเฉพาะจอกว้าง */
export function LotusCorners() {
  return (
    <>
      <LotusMark className={`${styles.lotusCorner} ${styles.lotusLeft}`} />
      <LotusMark className={`${styles.lotusCorner} ${styles.lotusRight}`} />
    </>
  );
}
