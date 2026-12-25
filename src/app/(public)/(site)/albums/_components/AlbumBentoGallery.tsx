"use client";

import { ChevronDown, Film, Images, LayoutGrid, Maximize2, Play, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import type { AlbumImageItem, AlbumItem, AlbumVideoItem } from "@/modules/site-content";
import { MediaLightbox } from "../../_components/MediaLightbox";
import type { LightboxItem } from "../../_components/MediaLightbox";
import styles from "../albums.module.css";

type MediaFilter = "all" | "image" | "video";

export const ALBUM_GALLERY_BATCH = 24;

function toLightboxItems(items: AlbumItem[]): LightboxItem[] {
  return items.map((item, idx) =>
    item.kind === "image"
      ? {
          id: item.id,
          kind: "image",
          src: `/media/${item.mediaId}`,
          thumbSrc: `/media/${item.mediaId}?w=600`,
          downloadHref: `/media/${item.mediaId}?download=1`,
          alt: item.alt || item.caption || `ภาพกิจกรรมที่ ${idx + 1}`,
          caption: item.caption || undefined,
        }
      : {
          id: item.id,
          kind: "video",
          youtubeId: item.youtubeId,
          watchUrl: item.youtubeUrl,
          posterSrc: item.posterMediaId ? `/media/${item.posterMediaId}?w=600` : null,
          caption: item.caption || undefined,
          duration: item.duration || undefined,
        },
  );
}

/**
 * แสดงวิดีโอ YouTube และภาพถ่ายในอัลบั้ม แยกกลุ่มวิดีโอไว้ด้านบนและภาพถ่ายแบบ Masonry ไว้ด้านล่าง
 * แตะรายการใดก็ได้เพื่อเปิด MediaLightbox เต็มจอ
 */
export function AlbumBentoGallery({
  title,
  items,
  youtubeAllowed,
}: {
  title: string;
  items: AlbumItem[];
  youtubeAllowed: boolean;
}) {
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [visiblePhotoCount, setVisiblePhotoCount] = useState(ALBUM_GALLERY_BATCH);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const videos = useMemo(
    () => items.filter((item): item is AlbumVideoItem => item.kind === "video"),
    [items],
  );
  const photos = useMemo(
    () => items.filter((item): item is AlbumImageItem => item.kind === "image"),
    [items],
  );

  const showVideos = videos.length > 0 && filter !== "image";
  const showPhotos = photos.length > 0 && filter !== "video";
  const showGroupHeadings = videos.length > 0 && photos.length > 0 && filter === "all";

  const visible = useMemo<AlbumItem[]>(() => {
    if (filter === "video") return videos;
    if (filter === "image") return photos;
    return [...videos, ...photos];
  }, [filter, photos, videos]);

  const renderedPhotos = useMemo(
    () => (showPhotos ? photos.slice(0, visiblePhotoCount) : []),
    [photos, showPhotos, visiblePhotoCount],
  );
  const remainingPhotos = showPhotos ? Math.max(0, photos.length - renderedPhotos.length) : 0;
  const lightboxItems = useMemo(() => toLightboxItems(visible), [visible]);
  const hasExplicitFeaturedPhoto = useMemo(() => photos.some((item) => item.featured), [photos]);
  const photoIndexOffset = showVideos ? videos.length : 0;

  function selectFilter(next: MediaFilter) {
    setFilter(next);
    setVisiblePhotoCount(ALBUM_GALLERY_BATCH);
    setActiveIndex(null);
  }

  if (items.length === 0) {
    return (
      <div className={styles.emptyPanel}>
        <p>ยังไม่มีภาพถ่ายหรือวิดีโอในอัลบั้มนี้</p>
      </div>
    );
  }

  return (
    <section className={styles.gallerySection} aria-label="ภาพถ่ายและวิดีโอในอัลบั้ม">
      <div className={styles.galleryBar}>
        {photos.length > 0 && videos.length > 0 ? (
          <div className={styles.mediaTabs} role="group" aria-label="กรองประเภทสื่อในอัลบั้ม">
            <button
              type="button"
              className={styles.mediaTab}
              aria-pressed={filter === "all"}
              onClick={() => selectFilter("all")}
            >
              <LayoutGrid size={18} strokeWidth={2} aria-hidden="true" />
              ทั้งหมด ({items.length})
            </button>
            <button
              type="button"
              className={styles.mediaTab}
              aria-pressed={filter === "video"}
              onClick={() => selectFilter("video")}
            >
              <Film size={18} strokeWidth={2} aria-hidden="true" />
              วิดีโอ ({videos.length})
            </button>
            <button
              type="button"
              className={styles.mediaTab}
              aria-pressed={filter === "image"}
              onClick={() => selectFilter("image")}
            >
              <Images size={18} strokeWidth={2} aria-hidden="true" />
              ภาพถ่าย ({photos.length})
            </button>
          </div>
        ) : null}
        <p className={styles.galleryHint}>แตะที่ภาพหรือวิดีโอเพื่อเปิดดูขนาดใหญ่เต็มจอ</p>
      </div>

      {showVideos ? (
        <div className={styles.mediaGroup} aria-label="กลุ่มวิดีโอกิจกรรม">
          {showGroupHeadings ? (
            <div className={styles.groupHeader}>
              <h2 className={styles.groupHeading}>
                <Film size={19} strokeWidth={2.2} aria-hidden="true" />
                วิดีโอกิจกรรม
              </h2>
              <span className={styles.groupCount}>{videos.length} วิดีโอ</span>
            </div>
          ) : null}

          <div
            className={
              videos.length === 1
                ? `${styles.videoGrid} ${styles.videoGridSingle}`
                : videos.length === 2
                  ? `${styles.videoGrid} ${styles.videoGridDouble}`
                  : styles.videoGrid
            }
          >
            {videos.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={
                  item.featured
                    ? `${styles.videoTile} ${styles.tileFeatured}`
                    : styles.videoTile
                }
                aria-label={`เปิดดูวิดีโอ${item.caption ? `: ${item.caption}` : ` ลำดับที่ ${idx + 1}`}`}
                onClick={() => setActiveIndex(idx)}
              >
                {item.posterMediaId ? (
                  // eslint-disable-next-line @next/next/no-img-element -- ภาพปกวิดีโอ 600px จากเส้นทาง /media ที่ตรวจสิทธิ์เอง
                  <img
                    src={`/media/${item.posterMediaId}?w=600`}
                    alt={item.caption || `ภาพปกวิดีโอกิจกรรมที่ ${idx + 1}`}
                    loading={idx < 3 ? "eager" : "lazy"}
                    decoding="async"
                    className={styles.videoTileImg}
                  />
                ) : (
                  <span className={styles.tileVideoFallback} aria-hidden="true">
                    <Film size={44} strokeWidth={1.6} />
                  </span>
                )}

                <span className={styles.tileTopBadges} aria-hidden="true">
                  <span className={styles.badgeVideo}>
                    <Film size={14} strokeWidth={2.2} />
                    วิดีโอ{item.duration ? ` · ${item.duration}` : ""}
                  </span>
                  <span className={styles.badgeOpen}>
                    <Maximize2 size={14} strokeWidth={2} />
                    เปิดดูวิดีโอ
                  </span>
                </span>

                <span className={styles.videoPlayCenter} aria-hidden="true">
                  <span className={styles.videoPlayCircle}>
                    <Play size={28} strokeWidth={2} fill="currentColor" />
                  </span>
                </span>

                {item.caption ? (
                  <span className={styles.tileCaptionBar}>
                    <span className={styles.tileCaption}>{item.caption}</span>
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showPhotos ? (
        <div className={styles.mediaGroup} aria-label="กลุ่มภาพถ่ายกิจกรรม">
          {showGroupHeadings ? (
            <div className={styles.groupHeader}>
              <h2 className={styles.groupHeading}>
                <Images size={19} strokeWidth={2.2} aria-hidden="true" />
                ภาพถ่ายกิจกรรม
              </h2>
              <span className={styles.groupCount}>{photos.length} ภาพ</span>
            </div>
          ) : null}

          <div className={styles.bentoGrid}>
            {renderedPhotos.map((item, idx) => {
              const isFeatured = item.featured || (!hasExplicitFeaturedPhoto && idx === 0 && photos.length >= 3);
              const tileClass = isFeatured
                ? `${styles.bentoTile} ${styles.tileFeatured}`
                : `${styles.bentoTile} ${styles.tilePhoto}`;

              return (
                <button
                  key={item.id}
                  type="button"
                  className={tileClass}
                  aria-label={`ขยายดูภาพ${item.caption ? `: ${item.caption}` : ` ลำดับที่ ${idx + 1}`}`}
                  onClick={() => setActiveIndex(photoIndexOffset + idx)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- ภาพย่อ 600px จากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
                  <img
                    src={`/media/${item.mediaId}?w=600`}
                    alt={item.alt || item.caption || `ภาพกิจกรรมที่ ${idx + 1}`}
                    loading={idx < 4 ? "eager" : "lazy"}
                    decoding="async"
                    className={styles.tileImg}
                  />

                  <span className={styles.tileTopBadges} aria-hidden="true">
                    {isFeatured ? (
                      <span className={styles.badgeFeatured}>
                        <Sparkles size={14} strokeWidth={2.2} />
                        ภาพเด่น
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className={styles.badgeOpen}>
                      <Maximize2 size={14} strokeWidth={2} />
                      ดูเต็มจอ
                    </span>
                  </span>

                  {item.caption ? (
                    <span className={styles.tileCaptionBar}>
                      <span className={styles.tileCaption}>{item.caption}</span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {remainingPhotos > 0 ? (
            <div className={styles.loadMoreBar}>
              <p className={styles.loadMoreMeta}>
                แสดงแล้ว {renderedPhotos.length} จาก {photos.length} รายการ
              </p>
              <div className={styles.loadMoreActions}>
                <button
                  type="button"
                  className={styles.loadMoreBtn}
                  onClick={() => setVisiblePhotoCount((prev) => prev + ALBUM_GALLERY_BATCH)}
                >
                  <ChevronDown size={18} strokeWidth={2.2} aria-hidden="true" />
                  แสดงเพิ่มอีก {Math.min(ALBUM_GALLERY_BATCH, remainingPhotos)} รายการ
                </button>
                {remainingPhotos > ALBUM_GALLERY_BATCH ? (
                  <button
                    type="button"
                    className={styles.loadMoreAllBtn}
                    onClick={() => setVisiblePhotoCount(photos.length)}
                  >
                    แสดงทั้งหมด ({photos.length})
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {activeIndex !== null ? (
        <MediaLightbox
          items={lightboxItems}
          index={activeIndex}
          title={title}
          youtubeAllowed={youtubeAllowed}
          onIndexChange={(next) => setActiveIndex(next)}
          onClose={() => setActiveIndex(null)}
        />
      ) : null}
    </section>
  );
}
