"use client";

import { useEffect, useRef } from "react";
import motion from "../motion.module.css";

const NUMBER = /^(\D*)(\d[\d,]*(?:\.\d+)?)(\D*)$/;
const DURATION_MS = 1200;

/** ข้อความของตัวเลขเมื่อนับถึงสัดส่วน progress (0-1) ค่าที่ไม่ใช่ตัวเลขคืนเดิม คงจุลภาคคั่นหลักและทศนิยมตามต้นฉบับ */
export function countText(value: string, progress: number): string {
  const match = NUMBER.exec(value);
  if (!match) return value;
  const [, prefix = "", digits = "", suffix = ""] = match;
  const decimals = digits.includes(".") ? (digits.split(".")[1]?.length ?? 0) : 0;
  const target = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(target)) return value;
  const current = target * Math.min(Math.max(progress, 0), 1);
  const text = digits.includes(",")
    ? current.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : current.toFixed(decimals);
  return `${prefix}${text}${suffix}`;
}

/**
 * ตัวเลขนับขึ้นจาก 0 ครั้งเดียวเมื่อเลื่อนมาถึง HTML จากเซิร์ฟเวอร์เป็นค่าสุดท้ายเสมอ
 * โปรแกรมอ่านหน้าจออ่านค่าสุดท้ายทันที (ส่วนที่นับเป็น aria-hidden) ผู้ใช้ reduced-motion และเบราว์เซอร์ที่ไม่มี IntersectionObserver เห็นค่าสุดท้าย
 */
export function CountUp({ value }: { value: string }) {
  const visual = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = visual.current;
    if (!el || !NUMBER.test(value)) return;
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    el.textContent = countText(value, 0);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min((now - start) / DURATION_MS, 1);
          el.textContent = countText(value, 1 - Math.pow(1 - t, 3));
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.textContent = value;
    };
  }, [value]);

  return (
    <>
      <span className={motion.srOnly}>{value}</span>
      <span ref={visual} aria-hidden="true">
        {value}
      </span>
    </>
  );
}
