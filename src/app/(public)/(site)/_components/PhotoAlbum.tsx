"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "../sections.module.css";

const SLIDE_MS = 5000;
const FADE_MS = 600;

/** แสดงภาพเต็มทีละใบ ภาพย่ออยู่ซ้าย และเลื่อนตามลำดับเองทุก 5 วินาทีเมื่อมีมากกว่าหนึ่งภาพ */
export function PhotoAlbum({ ids }: { ids: string[] }) {
  const [index, setIndex] = useState(0);
  const [motionOk, setMotionOk] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hold, setHold] = useState(0);
  const currentThumb = useRef<HTMLButtonElement>(null);
  const frame = useRef({ index: 0, ids, motionOk: false });
  const current = Math.min(index, ids.length - 1);
  const id = ids[current] ?? "";
  const [outgoing, setOutgoing] = useState<string | null>(null);
  const playing = motionOk && !paused && ids.length > 1;
  frame.current = { index: current, ids, motionOk };

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const apply = () => setMotionOk(!query.matches);
    apply();
    query.addEventListener?.("change", apply);
    return () => query.removeEventListener?.("change", apply);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const snap = frame.current;
      const next = (snap.index + 1) % snap.ids.length;
      const from = snap.ids[snap.index];
      const target = snap.ids[next];
      if (snap.motionOk && from && target && from !== target) setOutgoing(from);
      setIndex(next);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [playing, hold]);

  useEffect(() => {
    if (!outgoing) return;
    const from = outgoing;
    const timer = window.setTimeout(() => setOutgoing((value) => (value === from ? null : value)), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [outgoing]);

  useEffect(() => {
    const node = currentThumb.current;
    if (!node || typeof node.scrollIntoView !== "function") return;
    try {
      node.scrollIntoView({ block: "nearest" });
    } catch {
      // jsdom ไม่มีเลย์เอาต์ การเลื่อนภาพย่อให้เห็นเป็นของหน้าจริงเท่านั้น
    }
  }, [current]);

  if (ids.length === 0) return null;
  function show(next: number) {
    const target = ids[next];
    if (motionOk && id && target && id !== target) setOutgoing(id);
    else setOutgoing(null);
    setIndex(next);
    setHold((value) => value + 1);
  }
  return (
    <figure className={styles.album}>
      <div className={ids.length > 1 ? `${styles.albumBody} ${styles.albumWithThumbs}` : styles.albumBody}>
        {ids.length > 1 ? (
          <div className={styles.thumbs} role="group" aria-label="ภาพในอัลบั้ม">
            {ids.map((thumbId, thumbIndex) => (
              <button
                key={thumbId}
                ref={thumbIndex === current ? currentThumb : undefined}
                type="button"
                className={thumbIndex === current ? styles.thumbOn : styles.thumb}
                aria-pressed={thumbIndex === current}
                onClick={() => show(thumbIndex)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ภาพย่อจากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
                <img src={`/media/${thumbId}`} alt="" />
                <span>ภาพ {thumbIndex + 1}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.albumStage}>
          {outgoing ? (
            // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง
            <img className={styles.fullPhoto} src={`/media/${outgoing}`} alt="" aria-hidden="true" />
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
          <img key={id} className={outgoing ? `${styles.fullPhoto} ${styles.fullPhotoIn}` : styles.fullPhoto} src={`/media/${id}`} alt={`ภาพที่ ${current + 1}`} />
        </div>
      </div>
      {ids.length > 1 ? (
        <div className={styles.albumNav}>
          <button type="button" className={`${styles.albumButton} ${styles.albumPrev}`} disabled={current === 0} onClick={() => show(current - 1)}>
            <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
            ก่อนหน้า
          </button>
          <p className={styles.albumCount}>
            {current + 1} จาก {ids.length}
          </p>
          <button type="button" className={`${styles.albumButton} ${styles.albumNext}`} disabled={current === ids.length - 1} onClick={() => show(current + 1)}>
            ถัดไป
            <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
          </button>
          {motionOk ? (
            <button type="button" className={`${styles.albumButton} ${styles.albumPause}`} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
              {paused ? <Play size={22} strokeWidth={2} aria-hidden="true" /> : <Pause size={22} strokeWidth={2} aria-hidden="true" />}
              {paused ? "เล่นต่อ" : "หยุดเลื่อน"}
            </button>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}
