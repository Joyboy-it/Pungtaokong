"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  PlayCircle,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { youtubeEmbedSrc } from "@/modules/site-content/youtube";
import { EmbedChoice } from "./EmbedChoice";
import styles from "./media-lightbox.module.css";

export type LightboxImageItem = {
  id: string;
  kind: "image";
  src: string;
  thumbSrc?: string;
  downloadHref?: string;
  alt: string;
  caption?: string;
};

export type LightboxVideoItem = {
  id: string;
  kind: "video";
  youtubeId: string;
  watchUrl: string;
  posterSrc?: string | null;
  caption?: string;
  duration?: string;
};

export type LightboxItem = LightboxImageItem | LightboxVideoItem;

/**
 * กล่องดูภาพและวิดีโอเต็มจอพื้นมืดอบอุ่น ใช้ร่วมกันทั้งหน้าอัลบั้มกิจกรรม (/albums/[slug])
 * และอัลบั้มภาพของโครงการ ข่าว และสินค้า (PhotoAlbum)
 */
export function MediaLightbox({
  items,
  index,
  title,
  youtubeAllowed = false,
  onIndexChange,
  onClose,
}: {
  items: LightboxItem[];
  index: number;
  title?: string;
  youtubeAllowed?: boolean;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [zoomedItemId, setZoomedItemId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [localYoutubeAllowed, setLocalYoutubeAllowed] = useState(false);

  const current = Math.min(Math.max(0, index), Math.max(0, items.length - 1));
  const item = items[current];
  const zoomed = Boolean(item && zoomedItemId === item.id);
  const canYoutube = youtubeAllowed || localYoutubeAllowed;

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    function onFullscreenChange() {
      setFullscreen(document.fullscreenElement === dialogRef.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    const node = activeThumbRef.current;
    if (!node || typeof node.scrollIntoView !== "function") return;
    try {
      node.scrollIntoView({ block: "nearest", inline: "center" });
    } catch {
      // jsdom ไม่มีเลย์เอาต์
    }
  }, [current]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (zoomed) {
          setZoomedItemId(null);
          return;
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
          return;
        }
        onClose();
      } else if (event.key === "ArrowLeft" && current > 0) {
        event.preventDefault();
        onIndexChange(current - 1);
      } else if (event.key === "ArrowRight" && current < items.length - 1) {
        event.preventDefault();
        onIndexChange(current + 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, items.length, onClose, onIndexChange, zoomed]);

  if (!item) return null;

  async function toggleFullscreen() {
    const target = dialogRef.current;
    if (!target) return;
    if (fullscreen) {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => undefined);
      }
      setFullscreen(false);
      return;
    }
    if (typeof target.requestFullscreen === "function") {
      try {
        await target.requestFullscreen();
        setFullscreen(true);
        return;
      } catch {
        // กรณีเบราว์เซอร์ไม่รองรับ Fullscreen API ให้ใช้โหมดเต็มหน้าต่างด้วย CSS แทน
      }
    }
    setFullscreen(true);
  }

  const content = (
    <div
      className={styles.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={fullscreen ? `${styles.dialog} ${styles.dialogFullscreen}` : styles.dialog}
      >
        <header className={styles.toolbar}>
          <div className={styles.headingGroup}>
            <h2 id={titleId} className={styles.title}>
              {title || (item.kind === "video" ? "วิดีโอกิจกรรม" : "ดูภาพขนาดใหญ่")}
            </h2>
            <p className={styles.counter} aria-live="polite">
              {current + 1} จาก {items.length}
            </p>
          </div>

          <div className={styles.actions}>
            {item.kind === "image" ? (
              <button
                type="button"
                className={styles.toolButton}
                aria-pressed={zoomed}
                onClick={() => setZoomedItemId((prev) => (prev === item.id ? null : item.id))}
              >
                {zoomed ? <ZoomOut size={18} strokeWidth={2} aria-hidden="true" /> : <ZoomIn size={18} strokeWidth={2} aria-hidden="true" />}
                <span>{zoomed ? "ย่อภาพ" : "ขยายภาพ"}</span>
              </button>
            ) : null}

            {item.kind === "image" && item.downloadHref ? (
              <a href={item.downloadHref} download className={styles.toolButton}>
                <Download size={18} strokeWidth={2} aria-hidden="true" />
                <span>ดาวน์โหลดภาพ</span>
              </a>
            ) : null}

            <button
              type="button"
              className={styles.toolButton}
              aria-pressed={fullscreen}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? (
                <Minimize2 size={18} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Maximize2 size={18} strokeWidth={2} aria-hidden="true" />
              )}
              <span>{fullscreen ? "ออกจากเต็มจอ" : "เต็มจอ"}</span>
            </button>

            <button ref={closeRef} type="button" className={`${styles.toolButton} ${styles.closeButton}`} onClick={onClose}>
              <X size={18} strokeWidth={2} aria-hidden="true" />
              <span>ปิด</span>
            </button>
          </div>
        </header>

        <div className={styles.stageWrap}>
          {items.length > 1 ? (
            <button
              type="button"
              className={`${styles.navButton} ${styles.navPrev}`}
              aria-label="ก่อนหน้า"
              disabled={current === 0}
              onClick={() => onIndexChange(current - 1)}
            >
              <ChevronLeft size={26} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}

          <div className={zoomed ? `${styles.stage} ${styles.stageZoomed}` : styles.stage}>
            {item.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง
              <img
                key={item.id}
                src={item.src}
                alt={item.alt}
                className={zoomed ? `${styles.photo} ${styles.photoZoomed}` : styles.photo}
              />
            ) : canYoutube ? (
              <div className={styles.videoFrameWrap}>
                <iframe
                  key={item.youtubeId}
                  src={youtubeEmbedSrc(item.youtubeId)}
                  title={item.caption || title || "วิดีโอกิจกรรมจาก YouTube"}
                  className={styles.videoFrame}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <div className={styles.videoGate}>
                {item.posterSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element -- ภาพปกวิดีโอจากเส้นทาง /media ที่ตรวจสิทธิ์เอง
                  <img src={item.posterSrc} alt="" aria-hidden="true" className={styles.videoGatePoster} />
                ) : null}
                <div className={styles.videoGatePanel}>
                  <PlayCircle size={48} strokeWidth={1.75} aria-hidden="true" className={styles.videoGateIcon} />
                  <p className={styles.videoGateHeading}>
                    วิดีโอจาก YouTube{item.duration ? ` · ${item.duration}` : ""}
                  </p>
                  <p className={styles.videoGateText}>
                    เพื่อความเป็นส่วนตัวของท่าน เว็บไซต์ยังไม่เชื่อมต่อกับ YouTube จนกว่าท่านจะกดอนุญาตให้แสดงวิดีโอ
                  </p>
                  <div className={styles.videoGateActions}>
                    <EmbedChoice
                      youtube
                      icon="youtube"
                      variant="primary"
                      label="เปิดดูวิดีโอ YouTube"
                      className={styles.videoAllowBtn}
                      onDone={() => setLocalYoutubeAllowed(true)}
                    />
                    <a
                      href={item.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.toolButton}
                    >
                      <ExternalLink size={18} strokeWidth={2} aria-hidden="true" />
                      <span>เปิดดูบน YouTube (เปิดแท็บใหม่)</span>
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>

          {items.length > 1 ? (
            <button
              type="button"
              className={`${styles.navButton} ${styles.navNext}`}
              aria-label="ถัดไป"
              disabled={current === items.length - 1}
              onClick={() => onIndexChange(current + 1)}
            >
              <ChevronRight size={26} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <footer className={styles.footer}>
          {item.caption ? <p className={styles.caption}>{item.caption}</p> : null}

          {items.length > 1 ? (
            <div className={styles.filmstrip} role="group" aria-label="แถบเลือกรายการในอัลบั้ม">
              {items.map((entry, entryIndex) => {
                const active = entryIndex === current;
                return (
                  <button
                    key={entry.id}
                    ref={active ? activeThumbRef : undefined}
                    type="button"
                    className={active ? `${styles.stripItem} ${styles.stripItemOn}` : styles.stripItem}
                    aria-pressed={active}
                    aria-label={
                      entry.kind === "video"
                        ? `วิดีโอลำดับที่ ${entryIndex + 1}${entry.caption ? `: ${entry.caption}` : ""}`
                        : `ภาพลำดับที่ ${entryIndex + 1}${entry.caption ? `: ${entry.caption}` : ""}`
                    }
                    onClick={() => onIndexChange(entryIndex)}
                  >
                    {entry.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- ภาพย่อจากเส้นทาง /media
                      <img src={entry.thumbSrc ?? entry.src} alt="" loading="lazy" decoding="async" className={styles.stripImage} />
                    ) : entry.posterSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element -- ภาพปกวิดีโอจากเส้นทาง /media
                      <img src={entry.posterSrc} alt="" loading="lazy" decoding="async" className={styles.stripImage} />
                    ) : (
                      <span className={styles.stripVideoBlank} aria-hidden="true">
                        <PlayCircle size={22} strokeWidth={2} />
                      </span>
                    )}
                    {entry.kind === "video" ? <span className={styles.stripVideoTag}>วิดีโอ</span> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </footer>
      </div>
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}
