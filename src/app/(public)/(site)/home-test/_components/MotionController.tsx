"use client";

import { useEffect } from "react";

/**
 * เอฟเฟกต์เลื่อนถึงแล้วเล่นของหน้าทดสอบ HTML จากเซิร์ฟเวอร์เห็นเนื้อหาครบเสมอ
 * หลัง hydrate ซ่อนเฉพาะองค์ประกอบ [data-reveal] ที่อยู่ใต้จอ แล้วแสดงครั้งเดียวเมื่อเลื่อนถึง
 * ที่อยู่ในจอแล้วไม่ซ่อน (ไม่กะพริบ) ผู้ใช้ reduced-motion หรือเบราว์เซอร์ที่ไม่มี IntersectionObserver ไม่ถูกซ่อนอะไร
 */
export function MotionController() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const hidden = [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(
      (el) => el.getBoundingClientRect().top >= window.innerHeight,
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.state = "shown";
          observer.unobserve(entry.target);
        }
      },
      // ขอบบนขยายขึ้นไปไกลมาก: ตัวที่ถูกเลื่อนข้ามไปเหนือจออย่างรวดเร็ว (ลิงก์ในหน้า, ปุ่ม End) ยังนับว่าอยู่ในพื้นที่ จึงถูกแสดงด้วย
      { threshold: 0.12, rootMargin: "100000px 0px -6% 0px" },
    );
    for (const el of hidden) {
      el.dataset.state = "hidden";
      observer.observe(el);
    }
    return () => {
      observer.disconnect();
      for (const el of hidden) delete el.dataset.state;
    };
  }, []);

  return null;
}
