"use client";

import {
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  Plus,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { ALBUM_ITEM_LIMIT, albumSelectableMediaIds, readStoredAlbumItems } from "@/modules/site-content/albums";
import type { AlbumItem } from "@/modules/site-content/albums";
import type { FieldSpec } from "@/modules/site-content/kinds";
import { parseYouTubeUrl } from "@/modules/site-content/youtube";
import { Button } from "@/ui/Button";
import styles from "./album-items-field.module.css";
import { prepareImageForUpload } from "./client-image";

const ACCEPT = "image/jpeg,image/png,image/webp";

function parseItems(raw: string): AlbumItem[] {
  if (!raw.trim()) return [];
  try {
    return readStoredAlbumItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

function makeItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function uploadMediaFile(file: File): Promise<{ ok: true; mediaId: string } | { ok: false; message: string }> {
  try {
    const ready = await prepareImageForUpload(file);
    const body = new FormData();
    body.append("file", ready);
    const response = await fetch("/app/site/media", { method: "POST", body });
    return (await response.json()) as { ok: true; mediaId: string } | { ok: false; message: string };
  } catch {
    return { ok: false, message: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" };
  }
}

export function AlbumItemsField({
  field,
  value,
  cover,
  onChange,
  disabled,
}: {
  field: FieldSpec;
  value: string;
  cover: string;
  onChange: (itemsJson: string, nextCover: string) => void;
  disabled: boolean;
}) {
  const items = parseItems(value);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoPosterInputRef = useRef<HTMLInputElement>(null);

  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingVideo, setAddingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoDuration, setVideoDuration] = useState("");
  const [videoCaption, setVideoCaption] = useState("");
  const [videoPosterId, setVideoPosterId] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [openAltIds, setOpenAltIds] = useState<Record<string, boolean>>({});

  function commit(nextItems: AlbumItem[], preferredCover = cover) {
    const selectable = albumSelectableMediaIds(nextItems);
    const nextCover = selectable.includes(preferredCover) ? preferredCover : (selectable[0] ?? "");
    onChange(JSON.stringify(nextItems), nextCover);
  }

  async function handleAddPhotos(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const remaining = ALBUM_ITEM_LIMIT - items.length;
    if (remaining <= 0) {
      setError(`อัลบั้มกิจกรรมมีได้ไม่เกิน ${ALBUM_ITEM_LIMIT} รายการ`);
      return;
    }
    const batch = files.slice(0, remaining);
    setError(files.length > remaining ? `เลือกได้อีกเพียง ${remaining} รายการ ระบบจะอัปโหลดเฉพาะส่วนที่ยังไม่เกิน` : null);

    const working = [...items];
    let nextCover = cover;
    for (let i = 0; i < batch.length; i += 1) {
      const file = batch[i]!;
      setUploadStatus(`กำลังย่อและอัปโหลดภาพที่ ${i + 1} จาก ${batch.length}...`);
      const result = await uploadMediaFile(file);
      if (result.ok) {
        working.push({
          id: makeItemId(),
          kind: "image",
          mediaId: result.mediaId,
          caption: "",
          alt: "",
          featured: false,
        });
        if (!nextCover) nextCover = result.mediaId;
        commit([...working], nextCover);
      } else {
        setError(`อัปโหลดไฟล์ ${file.name} ไม่สำเร็จ: ${result.message}`);
        break;
      }
    }
    setUploadStatus(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  async function handleUploadDraftPoster(file: File | undefined) {
    if (!file) return;
    setVideoError(null);
    setUploadStatus("กำลังอัปโหลดภาพปกวิดีโอ...");
    const result = await uploadMediaFile(file);
    setUploadStatus(null);
    if (videoPosterInputRef.current) videoPosterInputRef.current.value = "";
    if (result.ok) setVideoPosterId(result.mediaId);
    else setVideoError(result.message);
  }

  async function handleReplaceVideoPoster(index: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploadStatus("กำลังอัปโหลดภาพปกวิดีโอ...");
    const result = await uploadMediaFile(file);
    setUploadStatus(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const next = items.map((item, i) => (i === index && item.kind === "video" ? { ...item, posterMediaId: result.mediaId } : item));
    commit(next, cover || result.mediaId);
  }

  function handleAddVideo() {
    if (items.length >= ALBUM_ITEM_LIMIT) {
      setVideoError(`อัลบั้มกิจกรรมมีได้ไม่เกิน ${ALBUM_ITEM_LIMIT} รายการ`);
      return;
    }
    const parsed = parseYouTubeUrl(videoUrl);
    if (!parsed) {
      setVideoError("กรุณาวางลิงก์วิดีโอ YouTube ที่ขึ้นต้นด้วย https:// เช่น https://www.youtube.com/watch?v=... หรือ https://youtu.be/...");
      return;
    }
    const trimmedDuration = videoDuration.trim();
    if (trimmedDuration && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmedDuration)) {
      setVideoError("ความยาววิดีโอต้องอยู่ในรูป นาที:วินาที เช่น 02:30");
      return;
    }
    const next: AlbumItem[] = [
      ...items,
      {
        id: makeItemId(),
        kind: "video",
        youtubeId: parsed.id,
        youtubeUrl: parsed.watchUrl,
        posterMediaId: videoPosterId,
        caption: videoCaption.trim(),
        duration: trimmedDuration,
        featured: false,
      },
    ];
    commit(next, cover || videoPosterId || "");
    setVideoUrl("");
    setVideoDuration("");
    setVideoCaption("");
    setVideoPosterId(null);
    setVideoError(null);
    setAddingVideo(false);
  }

  function updateItem(index: number, updater: (item: AlbumItem) => AlbumItem) {
    commit(items.map((item, i) => (i === index ? updater(item) : item)));
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const current = next[index]!;
    next[index] = next[target]!;
    next[target] = current;
    commit(next);
  }

  function removeItem(index: number) {
    const next = items.filter((_, i) => i !== index);
    commit(next);
  }

  const busy = disabled || uploadStatus !== null;
  const remaining = ALBUM_ITEM_LIMIT - items.length;
  const inputId = `album-photos-${field.name}`;
  const validDraftVideo = videoUrl.trim() ? parseYouTubeUrl(videoUrl) : null;

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <span className={styles.label}>{field.label}</span>
          <p className={styles.note}>
            JPG, PNG, WebP (ย่อขนาดและบีบอัดอัตโนมัติ) หรือวิดีโอ YouTube
            {field.hint ? ` · ${field.hint}` : ""}
          </p>
        </div>
        <span className={styles.countPill}>
          {items.length} / {ALBUM_ITEM_LIMIT} รายการ
        </span>
      </div>

      <div className={styles.toolbar}>
        <input
          ref={photoInputRef}
          id={inputId}
          type="file"
          accept={ACCEPT}
          multiple
          className={styles.hiddenInput}
          disabled={busy || remaining <= 0}
          onChange={(event) => void handleAddPhotos(event.target.files)}
        />
        <Button
          variant="secondary"
          icon={ImagePlus}
          disabled={busy || remaining <= 0}
          onClick={() => photoInputRef.current?.click()}
        >
          เพิ่มภาพถ่าย (เลือกหลายไฟล์ได้)
        </Button>
        <Button
          variant="secondary"
          icon={Film}
          disabled={busy || remaining <= 0}
          onClick={() => {
            setAddingVideo((open) => !open);
            setVideoError(null);
          }}
        >
          {addingVideo ? "ซ่อนช่องเพิ่มวิดีโอ" : "เพิ่มวิดีโอ YouTube"}
        </Button>
      </div>

      {uploadStatus ? (
        <p role="status" className={styles.status}>
          {uploadStatus}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}

      {addingVideo ? (
        <div className={styles.videoBox}>
          <div className={styles.videoBoxHead}>
            <p className={styles.videoBoxTitle}>
              <Film size={16} strokeWidth={2.2} aria-hidden="true" />
              เพิ่มวิดีโอ YouTube เข้าอัลบั้ม
            </p>
            <button
              type="button"
              className={styles.videoCloseBtn}
              aria-label="ปิดกล่องเพิ่มวิดีโอ"
              title="ปิด"
              disabled={busy}
              onClick={() => {
                setAddingVideo(false);
                setVideoError(null);
              }}
            >
              <X size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.videoComposer}>
            <div className={styles.posterCol}>
              <input
                ref={videoPosterInputRef}
                type="file"
                accept={ACCEPT}
                hidden
                disabled={busy}
                onChange={(event) => void handleUploadDraftPoster(event.target.files?.[0])}
              />
              {videoPosterId ? (
                <div className={styles.posterTileFilled}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- ภาพปกวิดีโอจากเส้นทางที่ตรวจสิทธิ์ */}
                  <img src={`/app/site/media/${videoPosterId}`} alt="ตัวอย่างภาพปกวิดีโอ" className={styles.posterTileImg} />
                  <div className={styles.posterTileBar}>
                    <button
                      type="button"
                      className={styles.posterOverlayBtn}
                      disabled={busy}
                      onClick={() => videoPosterInputRef.current?.click()}
                    >
                      เปลี่ยนปก
                    </button>
                    <button
                      type="button"
                      className={`${styles.posterOverlayBtn} ${styles.posterOverlayRemove}`}
                      aria-label="เอาภาพปกออก"
                      title="เอาภาพปกออก"
                      disabled={busy}
                      onClick={() => setVideoPosterId(null)}
                    >
                      <ImageOff size={13} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={styles.posterDropTile}
                  disabled={busy}
                  onClick={() => videoPosterInputRef.current?.click()}
                >
                  <ImagePlus size={20} strokeWidth={1.9} aria-hidden="true" />
                  <span className={styles.posterDropLabel}>ภาพปกวิดีโอ</span>
                  <span className={styles.posterDropSub}>แนะนำ · 16:9</span>
                </button>
              )}
            </div>

            <div className={styles.videoFieldsCol}>
              <div className={styles.compactField}>
                <div className={styles.compactLabelRow}>
                  <label htmlFor={`${inputId}-yt-url`} className={styles.compactLabel}>
                    ลิงก์วิดีโอ YouTube <span className={styles.reqMark}>*</span>
                  </label>
                  {validDraftVideo ? (
                    <span className={styles.validBadge}>
                      <Check size={12} strokeWidth={2.6} aria-hidden="true" />
                      ลิงก์ถูกต้อง
                    </span>
                  ) : null}
                </div>
                <input
                  id={`${inputId}-yt-url`}
                  type="url"
                  className={styles.compactInput}
                  placeholder="https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
                  value={videoUrl}
                  disabled={busy}
                  autoComplete="off"
                  onChange={(event) => {
                    setVideoUrl(event.target.value);
                    if (videoError) setVideoError(null);
                  }}
                />
              </div>

              <div className={styles.videoSubRow}>
                <div className={styles.compactField}>
                  <label htmlFor={`${inputId}-yt-caption`} className={styles.compactLabel}>
                    คำบรรยายวิดีโอ
                  </label>
                  <input
                    id={`${inputId}-yt-caption`}
                    type="text"
                    className={styles.compactInput}
                    placeholder="เช่น บรรยากาศพิธีเปิดงาน (ไม่บังคับ)"
                    value={videoCaption}
                    disabled={busy}
                    autoComplete="off"
                    onChange={(event) => setVideoCaption(event.target.value)}
                  />
                </div>
                <div className={styles.compactField}>
                  <label htmlFor={`${inputId}-yt-duration`} className={styles.compactLabel}>
                    ความยาว
                  </label>
                  <input
                    id={`${inputId}-yt-duration`}
                    type="text"
                    className={`${styles.compactInput} ${styles.videoDurInput}`}
                    placeholder="02:30"
                    value={videoDuration}
                    disabled={busy}
                    autoComplete="off"
                    onChange={(event) => setVideoDuration(event.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          {videoError ? (
            <p role="alert" className={styles.videoInlineError}>
              {videoError}
            </p>
          ) : null}

          <div className={styles.videoFooter}>
            <button
              type="button"
              className={styles.pillBtn}
              disabled={busy}
              onClick={() => {
                setAddingVideo(false);
                setVideoError(null);
              }}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              className={`${styles.pillBtn} ${styles.videoSubmitBtn}`}
              disabled={busy}
              onClick={handleAddVideo}
            >
              <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
              เพิ่มวิดีโอเข้าอัลบั้ม
            </button>
          </div>
        </div>
      ) : null}

      {items.length > 0 ? (
        <ul className={styles.list}>
          {items.map((item, index) => {
            const mediaForCover = item.kind === "image" ? item.mediaId : item.posterMediaId;
            const isCover = Boolean(mediaForCover && mediaForCover === cover);
            const posterInputId = `${inputId}-poster-${item.id}`;
            const showAlt = item.kind === "image" && (Boolean(openAltIds[item.id]) || Boolean(item.alt));

            return (
              <li
                key={item.id}
                className={styles.itemRow}
                data-cover={isCover ? "true" : undefined}
                data-featured={item.featured ? "true" : undefined}
              >
                <div className={styles.thumbFrame}>
                  {mediaForCover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างจากเส้นทางหลังบ้าน
                    <img src={`/app/site/media/${mediaForCover}`} alt="" className={styles.thumbImg} />
                  ) : (
                    <span className={styles.thumbPlaceholder} aria-hidden="true">
                      <Film size={22} strokeWidth={1.8} />
                    </span>
                  )}
                  <span className={item.kind === "video" ? `${styles.kindBadge} ${styles.kindVideo}` : styles.kindBadge}>
                    {item.kind === "video" ? "วิดีโอ" : `#${index + 1}`}
                  </span>
                  {isCover ? <span className={styles.coverBadge}>ปก</span> : null}
                </div>

                <div className={styles.inputsCol}>
                  <div className={styles.captionLine}>
                    <input
                      id={`${inputId}-caption-${item.id}`}
                      type="text"
                      className={styles.compactInput}
                      value={item.caption}
                      placeholder={item.kind === "video" ? "คำบรรยายวิดีโอ (ไม่บังคับ)" : "คำบรรยายใต้ภาพ / เรื่องราวสั้น (ไม่บังคับ)"}
                      aria-label={`คำบรรยายใต้ภาพ ลำดับที่ ${index + 1}`}
                      disabled={busy}
                      autoComplete="off"
                      onChange={(event) =>
                        updateItem(index, (current) => ({ ...current, caption: event.target.value }))
                      }
                    />
                    {item.kind === "image" ? (
                      <button
                        type="button"
                        className={showAlt ? `${styles.miniToggle} ${styles.miniToggleOn}` : styles.miniToggle}
                        aria-expanded={showAlt}
                        title="คำอธิบายภาพสำหรับโปรแกรมอ่านหน้าจอ (alt)"
                        disabled={busy}
                        onClick={() =>
                          setOpenAltIds((prev) => ({ ...prev, [item.id]: !showAlt }))
                        }
                      >
                        <Type size={14} strokeWidth={2} aria-hidden="true" />
                        <span>alt</span>
                      </button>
                    ) : (
                      <input
                        id={`${inputId}-dur-${item.id}`}
                        type="text"
                        className={`${styles.compactInput} ${styles.durationInput}`}
                        value={item.duration}
                        placeholder="02:30"
                        aria-label={`ความยาววิดีโอ ลำดับที่ ${index + 1}`}
                        title="ความยาววิดีโอ (เช่น 02:30)"
                        disabled={busy}
                        autoComplete="off"
                        onChange={(event) =>
                          updateItem(index, (current) =>
                            current.kind === "video" ? { ...current, duration: event.target.value } : current,
                          )
                        }
                      />
                    )}
                  </div>

                  {showAlt && item.kind === "image" ? (
                    <input
                      id={`${inputId}-alt-${item.id}`}
                      type="text"
                      className={`${styles.compactInput} ${styles.altInput}`}
                      value={item.alt}
                      placeholder="คำอธิบายภาพสำหรับโปรแกรมอ่านหน้าจอ (alt)"
                      aria-label={`คำอธิบายภาพ (alt) ลำดับที่ ${index + 1}`}
                      disabled={busy}
                      autoComplete="off"
                      onChange={(event) =>
                        updateItem(index, (current) =>
                          current.kind === "image" ? { ...current, alt: event.target.value } : current,
                        )
                      }
                    />
                  ) : null}

                  {item.kind === "video" ? (
                    <p className={styles.videoMeta} title={item.youtubeUrl}>
                      YouTube: <code>{item.youtubeUrl}</code>
                    </p>
                  ) : null}
                </div>

                <div className={styles.actionStrip}>
                  {mediaForCover ? (
                    <button
                      type="button"
                      className={isCover ? `${styles.pillBtn} ${styles.pillCoverOn}` : styles.pillBtn}
                      disabled={busy || isCover}
                      aria-pressed={isCover}
                      aria-label={isCover ? `ภาพที่ ${index + 1} เป็นปกอัลบั้มอยู่แล้ว` : `ตั้งลำดับที่ ${index + 1} เป็นปกอัลบั้ม`}
                      title={isCover ? "ภาพปกอัลบั้ม" : "ตั้งเป็นปกอัลบั้ม"}
                      onClick={() => commit(items, mediaForCover)}
                    >
                      {isCover ? <Check size={15} strokeWidth={2.4} aria-hidden="true" /> : <ImageIcon size={15} strokeWidth={2} aria-hidden="true" />}
                      <span>{isCover ? "ปกอัลบั้ม" : "ตั้งเป็นปก"}</span>
                    </button>
                  ) : null}

                  {item.kind === "video" ? (
                    <>
                      <input
                        id={posterInputId}
                        type="file"
                        accept={ACCEPT}
                        className={styles.hiddenInput}
                        disabled={busy}
                        onChange={(event) => {
                          void handleReplaceVideoPoster(index, event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        className={styles.pillBtn}
                        disabled={busy}
                        title={item.posterMediaId ? "เปลี่ยนภาพปกวิดีโอ" : "เพิ่มภาพปกวิดีโอ"}
                        onClick={() => document.getElementById(posterInputId)?.click()}
                      >
                        <ImagePlus size={15} strokeWidth={2} aria-hidden="true" />
                        <span>{item.posterMediaId ? "เปลี่ยนปก" : "ใส่ปก"}</span>
                      </button>
                    </>
                  ) : null}

                  <button
                    type="button"
                    className={item.featured ? `${styles.pillBtn} ${styles.pillFeaturedOn}` : styles.pillBtn}
                    disabled={busy}
                    aria-pressed={item.featured}
                    aria-label={item.featured ? `ยกเลิกปักหมุดภาพเด่น ลำดับที่ ${index + 1}` : `ปักหมุดภาพเด่น ลำดับที่ ${index + 1}`}
                    title={item.featured ? "ปักหมุดภาพเด่นอยู่ (กดเพื่อยกเลิก)" : "ปักหมุดภาพเด่น"}
                    onClick={() => updateItem(index, (current) => ({ ...current, featured: !current.featured }))}
                  >
                    <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
                    <span>ภาพเด่น</span>
                  </button>

                  <div className={styles.orderGroup}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={busy || index === 0}
                      aria-label={`เลื่อนลำดับที่ ${index + 1} ขึ้น`}
                      title="เลื่อนขึ้น"
                      onClick={() => moveItem(index, -1)}
                    >
                      <ChevronUp size={17} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={busy || index === items.length - 1}
                      aria-label={`เลื่อนลำดับที่ ${index + 1} ลง`}
                      title="เลื่อนลง"
                      onClick={() => moveItem(index, 1)}
                    >
                      <ChevronDown size={17} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.deleteBtn}`}
                    disabled={busy}
                    aria-label={`นำลำดับที่ ${index + 1} ออก`}
                    title="นำออก"
                    onClick={() => removeItem(index)}
                  >
                    <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>ยังไม่มีภาพถ่ายหรือวิดีโอในอัลบั้ม กดปุ่ม “เพิ่มภาพถ่าย” หรือ “เพิ่มวิดีโอ YouTube” ด้านบน</p>
      )}
    </div>
  );
}
