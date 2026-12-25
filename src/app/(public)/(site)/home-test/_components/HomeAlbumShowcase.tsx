"use client";

import { ArrowRight, Calendar, Film, Images, Pause, Play, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "@/i18n";
import type { PublicAlbumCard } from "@/modules/site-content";
import albumStyles from "../home-albums.module.css";
import { reveal } from "../reveal";

const thaiDate = (iso: string) => formatDate("th", new Date(iso));

const SPREAD_INTERVAL_MS = 8000;
const PANEL_INTERVAL_MS = 9000;
const CROSSFADE_CLEANUP_MS = 1450;

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

function buildPool(album: PublicAlbumCard): string[] {
  const ids = new Set<string>();
  if (album.coverMediaId) ids.add(album.coverMediaId);
  for (const id of album.previewMediaIds ?? []) {
    if (id) ids.add(id);
  }
  return Array.from(ids);
}

/**
 * แสดงภาพแบบ Crossfade 2 ชั้น: ค้างภาพเดิมไว้ด้านล่าง (z-index: 0) แล้วค่อยๆ เฟดภาพใหม่ทับด้านบน (1.25 วินาที)
 * เมื่อภาพใหม่โหลดพร้อมแล้วเท่านั้น จึงไม่มีจังหวะกระพริบหรือจอดำคั่น
 */
function CrossfadeImage({
  src,
  className,
  delayMs = 0,
}: {
  src: string;
  className: string;
  delayMs?: number;
}) {
  const [state, setState] = useState<{ current: string; previous: string | null; visible: boolean }>({
    current: src,
    previous: null,
    visible: true,
  });
  const imgRef = useRef<HTMLImageElement>(null);

  // ซิงก์เมื่อ prop src เปลี่ยน: เก็บภาพเก่าไว้เป็นชั้นล่างและเตรียมเฟดภาพใหม่ทับ
  if (state.current !== src) {
    setState({ current: src, previous: state.current, visible: false });
  }

  function revealCurrent() {
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setState((prev) => (prev.current === src && !prev.visible ? { ...prev, visible: true } : prev));
      });
    });
  }

  useEffect(() => {
    if (state.visible) return;
    const node = imgRef.current;
    if (node && node.complete && node.naturalWidth > 0) {
      const id = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setState((prev) => (prev.current === src ? { ...prev, visible: true } : prev));
        });
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [src, state.visible]);

  useEffect(() => {
    if (!state.previous || !state.visible) return;
    const timer = window.setTimeout(() => {
      setState((prev) => (prev.current === src && prev.visible ? { ...prev, previous: null } : prev));
    }, CROSSFADE_CLEANUP_MS + delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, src, state.previous, state.visible]);

  const fadeStyle = delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined;

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- ภาพอัลบั้มจากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
      <img
        ref={imgRef}
        key={state.current}
        src={state.current}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={revealCurrent}
        onError={revealCurrent}
        style={fadeStyle}
        className={`${className} ${albumStyles.crossfadeTop}`}
        data-visible={state.visible ? "true" : "false"}
      />
      {state.previous ? (
        // eslint-disable-next-line @next/next/no-img-element -- ภาพเดิมค้างรองพื้นระหว่างค่อยๆ เฟด
        <img
          key={`prev-${state.previous}`}
          src={state.previous}
          alt=""
          aria-hidden="true"
          decoding="async"
          className={`${className} ${albumStyles.crossfadeBase}`}
        />
      ) : null}
    </>
  );
}

function AlbumCountBadges({ album }: { album: PublicAlbumCard }) {
  if (album.photoCount === 0 && album.videoCount === 0) return null;
  return (
    <div className={albumStyles.countGroup}>
      {album.photoCount > 0 ? (
        <span className={albumStyles.glassChip}>
          <Images size={15} strokeWidth={2} aria-hidden="true" />
          {album.photoCount} ภาพ
        </span>
      ) : null}
      {album.videoCount > 0 ? (
        <span className={`${albumStyles.glassChip} ${albumStyles.glassChipVideo}`}>
          <Film size={15} strokeWidth={2} aria-hidden="true" />
          {album.videoCount} วิดีโอ
        </span>
      ) : null}
    </div>
  );
}

function SpreadAlbumShowcase({ album }: { album: PublicAlbumCard }) {
  const pool = useMemo(() => buildPool(album), [album]);
  const reducedMotion = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  const canRotate = pool.length > 1;
  const isAutoPlaying = canRotate && !paused && !hovered && !reducedMotion;

  useEffect(() => {
    if (!isAutoPlaying) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setActiveIdx((prev) => (prev + 1) % pool.length);
    }, SPREAD_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, pool.length]);

  const safeActive = pool.length > 0 ? activeIdx % pool.length : 0;

  // โหลดภาพถัดไปล่วงหน้าในพื้นหลังเพื่อให้จังหวะสลับภาพลื่นทันทีไม่สะดุด
  useEffect(() => {
    if (pool.length <= 1 || typeof window === "undefined") return;
    const nextHero = pool[(safeActive + 1) % pool.length];
    const nextMosaic = pool[(safeActive + 4) % pool.length];
    if (nextHero) {
      const preloadHero = new window.Image();
      preloadHero.src = `/media/${nextHero}`;
    }
    if (nextMosaic) {
      const preloadThumb = new window.Image();
      preloadThumb.src = `/media/${nextMosaic}?w=600`;
    }
  }, [pool, safeActive]);

  const heroMediaId = pool[safeActive] ?? null;
  const mosaicCount = Math.min(3, Math.max(0, pool.length - 1));
  const mosaicItems = Array.from({ length: mosaicCount }, (_, offset) => {
    const poolIdx = (safeActive + offset + 1) % pool.length;
    return { mediaId: pool[poolIdx]!, poolIdx };
  });

  const totalMedia = album.photoCount + album.videoCount;
  const remaining = Math.max(0, totalMedia - (heroMediaId ? 1 : 0) - mosaicItems.length);

  return (
    <ul className={albumStyles.showcaseList}>
      <li className={albumStyles.showcaseItem} {...reveal("up")}>
        <article
          className={
            mosaicItems.length > 0
              ? `${albumStyles.spreadCard} ${albumStyles.spreadCardWithMosaic}`
              : albumStyles.spreadCard
          }
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setHovered(false);
            }
          }}
        >
          <div className={albumStyles.spreadHero}>
            <Link href={`/albums/${album.slug}`} className={albumStyles.spreadHeroLink}>
              {heroMediaId ? (
                <CrossfadeImage src={`/media/${heroMediaId}`} className={albumStyles.heroImg} />
              ) : (
                <span className={albumStyles.heroFallback} aria-hidden="true">
                  <Images size={56} strokeWidth={1.4} />
                </span>
              )}
              <span className={albumStyles.scrim} aria-hidden="true" />
              <div className={albumStyles.content}>
                <div className={albumStyles.metaRow}>
                  <span className={albumStyles.metaDate}>
                    <Calendar size={16} strokeWidth={2} aria-hidden="true" />
                    <time dateTime={album.date}>{thaiDate(album.date)}</time>
                  </span>
                  {album.category ? <span className={albumStyles.categoryTag}>{album.category}</span> : null}
                </div>
                <h3 className={`${albumStyles.albumTitle} ${albumStyles.albumTitleLead}`}>{album.title}</h3>
                {album.summary ? <p className={albumStyles.albumSummary}>{album.summary}</p> : null}
                <span className={albumStyles.ctaPill}>
                  เปิดชมอัลบั้มเต็ม
                  <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </span>
              </div>
            </Link>

            <div className={albumStyles.topBar}>
              <AlbumCountBadges album={album} />
              {canRotate ? (
                <div className={albumStyles.rotateControls}>
                  <button
                    type="button"
                    className={albumStyles.rotateBtn}
                    aria-label="สลับภาพถัดไป"
                    title="สลับตำแหน่งภาพ"
                    onClick={() => setActiveIdx((prev) => (prev + 1) % pool.length)}
                  >
                    <RefreshCw size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>สลับภาพ</span>
                  </button>
                  <button
                    type="button"
                    className={albumStyles.rotateIconBtn}
                    aria-pressed={paused}
                    aria-label={paused ? "เล่นการสลับภาพอัตโนมัติ" : "หยุดการสลับภาพอัตโนมัติ"}
                    title={paused ? "เล่นอัตโนมัติ" : "หยุดสลับอัตโนมัติ"}
                    onClick={() => setPaused((prev) => !prev)}
                  >
                    {paused ? <Play size={14} strokeWidth={2.2} aria-hidden="true" /> : <Pause size={14} strokeWidth={2.2} aria-hidden="true" />}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {mosaicItems.length > 0 ? (
            <div className={albumStyles.spreadMosaic}>
              {mosaicItems.map(({ mediaId, poolIdx }, i) => {
                const isFirstWide = mosaicItems.length === 3 && i === 0;
                const isLast = i === mosaicItems.length - 1;
                const cellClass = isFirstWide
                  ? `${albumStyles.mosaicCell} ${albumStyles.mosaicCellWide}`
                  : albumStyles.mosaicCell;
                const staggerMs = (i + 1) * 110;

                if (isLast && remaining > 0) {
                  return (
                    <Link
                      key={`more-${i}`}
                      href={`/albums/${album.slug}`}
                      className={`${cellClass} ${albumStyles.mosaicCellInteractive}`}
                      aria-label={`ดูภาพเพิ่มเติมอีก ${remaining} ภาพในอัลบั้ม ${album.title}`}
                    >
                      <CrossfadeImage src={`/media/${mediaId}?w=600`} className={albumStyles.mosaicImg} delayMs={staggerMs} />
                      <span className={albumStyles.mosaicMore}>
                        <span className={albumStyles.mosaicMoreNum}>+{remaining}</span>
                        <span className={albumStyles.mosaicMoreLabel}>ภาพเพิ่มเติม</span>
                      </span>
                    </Link>
                  );
                }

                return (
                  <button
                    key={`slot-${i}`}
                    type="button"
                    className={`${cellClass} ${albumStyles.mosaicCellInteractive}`}
                    aria-label={`สลับภาพตัวอย่างที่ ${i + 1} ขึ้นแสดงเป็นภาพหลัก`}
                    title="คลิกเพื่อสลับขึ้นเป็นภาพหลัก"
                    onClick={() => setActiveIdx(poolIdx)}
                  >
                    <CrossfadeImage src={`/media/${mediaId}?w=600`} className={albumStyles.mosaicImg} delayMs={staggerMs} />
                    <span className={albumStyles.mosaicSwapHint} aria-hidden="true">
                      <RefreshCw size={12} strokeWidth={2.4} />
                      สลับภาพหลัก
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </article>
      </li>
    </ul>
  );
}

function PanelAlbumCard({
  album,
  isLead,
  index,
  itemClass,
}: {
  album: PublicAlbumCard;
  isLead: boolean;
  index: number;
  itemClass: string;
}) {
  const pool = useMemo(() => buildPool(album), [album]);
  const reducedMotion = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);
  const [hovered, setHovered] = useState(false);

  const canRotate = pool.length > 1;
  const isAutoPlaying = canRotate && !hovered && !reducedMotion;

  useEffect(() => {
    if (!isAutoPlaying) return;
    let intervalId: number | undefined;
    const delayId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        if (document.visibilityState === "hidden") return;
        setActiveIdx((prev) => (prev + 1) % pool.length);
      }, PANEL_INTERVAL_MS);
    }, index * 2400);
    return () => {
      window.clearTimeout(delayId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [index, isAutoPlaying, pool.length]);

  const safeActive = pool.length > 0 ? activeIdx % pool.length : 0;

  useEffect(() => {
    if (pool.length <= 1 || typeof window === "undefined") return;
    const nextHero = pool[(safeActive + 1) % pool.length];
    if (nextHero) {
      const preload = new window.Image();
      preload.src = `/media/${nextHero}`;
    }
  }, [pool, safeActive]);

  const heroMediaId = pool[safeActive] ?? null;
  const miniThumbs = isLead ? pool.slice(0, 4) : [];

  return (
    <li
      className={itemClass}
      {...reveal("up", index)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setHovered(false);
        }
      }}
    >
      <article className={albumStyles.panelCardWrap}>
        <Link href={`/albums/${album.slug}`} className={albumStyles.panelCard}>
          {heroMediaId ? (
            <CrossfadeImage src={`/media/${heroMediaId}`} className={albumStyles.heroImg} />
          ) : (
            <span className={albumStyles.heroFallback} aria-hidden="true">
              <Images size={48} strokeWidth={1.5} />
            </span>
          )}
          <span className={albumStyles.scrim} aria-hidden="true" />
          <div className={albumStyles.content}>
            <div className={albumStyles.metaRow}>
              <span className={albumStyles.metaDate}>
                <Calendar size={15} strokeWidth={2} aria-hidden="true" />
                <time dateTime={album.date}>{thaiDate(album.date)}</time>
              </span>
              {album.category ? <span className={albumStyles.categoryTag}>{album.category}</span> : null}
            </div>
            <h3 className={isLead ? `${albumStyles.albumTitle} ${albumStyles.albumTitleLead}` : albumStyles.albumTitle}>
              {album.title}
            </h3>
            {isLead && album.summary ? <p className={albumStyles.albumSummary}>{album.summary}</p> : null}
            <span className={albumStyles.ctaPill}>
              เปิดชมอัลบั้ม
              <ArrowRight size={17} strokeWidth={2.2} aria-hidden="true" />
            </span>
          </div>
        </Link>

        <div className={albumStyles.topBar}>
          <AlbumCountBadges album={album} />
          {miniThumbs.length > 1 ? (
            <div className={albumStyles.miniStrip} role="group" aria-label={`เลือกภาพตัวอย่างของอัลบั้ม ${album.title}`}>
              {miniThumbs.map((mediaId, thumbIdx) => {
                const isCurrent = thumbIdx === safeActive;
                return (
                  <button
                    key={mediaId}
                    type="button"
                    className={isCurrent ? `${albumStyles.miniThumbBtn} ${albumStyles.miniThumbBtnOn}` : albumStyles.miniThumbBtn}
                    aria-pressed={isCurrent}
                    aria-label={`แสดงภาพตัวอย่างที่ ${thumbIdx + 1}`}
                    onClick={() => setActiveIdx(thumbIdx)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างย่อจากเส้นทาง /media */}
                    <img src={`/media/${mediaId}?w=600`} alt="" loading="lazy" decoding="async" className={albumStyles.miniThumb} />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </article>
    </li>
  );
}

export function HomeAlbumShowcase({ albums }: { albums: PublicAlbumCard[] }) {
  if (albums.length === 0) return null;
  if (albums.length === 1) {
    return <SpreadAlbumShowcase album={albums[0]!} />;
  }

  const listClass =
    albums.length === 2
      ? `${albumStyles.showcaseList} ${albumStyles.showcaseDuo}`
      : `${albumStyles.showcaseList} ${albumStyles.showcaseBento}`;

  return (
    <ul className={listClass}>
      {albums.map((album, index) => {
        const isLead = index === 0;
        const itemClass =
          albums.length === 3
            ? isLead
              ? `${albumStyles.showcaseItem} ${albumStyles.bentoLead}`
              : `${albumStyles.showcaseItem} ${albumStyles.bentoSub}`
            : albumStyles.showcaseItem;
        return <PanelAlbumCard key={album.slug} album={album} isLead={isLead} index={index} itemClass={itemClass} />;
      })}
    </ul>
  );
}
