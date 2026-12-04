"use client";

import "page-flip/src/Style/stPageFlip.css";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { FlipOrientation, PageFlip } from "page-flip";
import styles from "../flipbook.module.css";

// อ่านหนังสือแบบพลิกหน้า (ADR 0015) หน้าทั้งหมดเป็นกรอบเปล่าที่คงสัดส่วนไว้ก่อน แล้วโหลดภาพเฉพาะหน้าที่อยู่ใกล้หน้าปัจจุบัน
// องค์ประกอบของแต่ละหน้าสร้างด้วย DOM โดยตรงเพราะ page-flip ย้ายองค์ประกอบเหล่านี้ไปไว้ในโครงของตัวเอง React จึงไม่เป็นเจ้าของ

type Props = {
  title: string;
  pageMediaIds: string[];
  thumbMediaIds: string[];
  pageWidth: number;
  pageHeight: number;
};

/** โหลดล่วงหน้าตั้งแต่ก่อนหน้าปัจจุบัน 2 หน้า ถึงหลังหน้าปัจจุบัน 3 หน้า (หน้าคู่ซ้าย-ขวาและหน้าที่กำลังพลิกมา) */
const PRELOAD_BEFORE = 2;
const PRELOAD_AFTER = 3;
/** หน้าที่ห่างเกินนี้ถูกปล่อยภาพทิ้งเพื่อไม่ให้หน้าจำนวนมากกินหน่วยความจำ */
const KEEP_DISTANCE = 8;
/** กว้างต่ำสุดของหนึ่งหน้า: ผืนที่แคบกว่า 2 เท่าของค่านี้ (768px) แสดงทีละหน้า */
const MIN_PAGE_WIDTH = 384;

type PageView = {
  el: HTMLDivElement;
  img: HTMLImageElement;
  status: HTMLDivElement;
  preloader: HTMLImageElement | null;
  phase: "idle" | "loading" | "full" | "error";
};

function makePage(index: number, total: number): PageView {
  const el = document.createElement("div");
  el.className = styles.page ?? "";
  el.dataset.page = String(index + 1);
  const img = document.createElement("img");
  img.alt = `หน้า ${index + 1} จาก ${total}`;
  img.draggable = false;
  img.decoding = "async";
  img.className = styles.pageImage ?? "";
  img.hidden = true;
  const status = document.createElement("div");
  status.className = styles.pageStatus ?? "";
  status.setAttribute("role", "status");
  el.append(img, status);
  return { el, img, status, preloader: null, phase: "idle" };
}

function showLoading(view: PageView) {
  view.status.replaceChildren();
  view.status.dataset.state = "loading";
  const text = document.createElement("span");
  text.textContent = "กำลังโหลดหน้านี้";
  view.status.append(text);
}

function showReady(view: PageView) {
  view.status.replaceChildren();
  view.status.dataset.state = "ready";
}

const pageUrl = (id: string) => `/media/${id}`;

/** ระดับการขยายของภาพหน้า เริ่มที่ 2 เท่าเพื่อให้เห็นรายละเอียดกว่าในเล่ม */
const ZOOMS = [1, 1.5, 2, 3] as const;

function PageZoom({
  title,
  pages,
  onClose,
}: {
  title: string;
  pages: { number: number; id: string }[];
  onClose: () => void;
}) {
  const [scale, setScale] = useState<number>(2);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function zoomBy(step: number) {
    setScale((current) => {
      const index = ZOOMS.findIndex((level) => level === current);
      const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (index === -1 ? 0 : index) + step))];
      return next ?? current;
    });
    setOffset({ x: 0, y: 0 });
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (scale <= 1 || event.button !== 0) return;
    const start = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => {
      setOffset({ x: start.ox + pointer.clientX - start.x, y: start.oy + pointer.clientY - start.y });
    };
    const end = () => {
      event.currentTarget.removeEventListener("pointermove", move);
      event.currentTarget.removeEventListener("pointerup", end);
    };
    event.currentTarget.addEventListener("pointermove", move);
    event.currentTarget.addEventListener("pointerup", end);
  }

  return (
    <div className={styles.zoom} role="dialog" aria-label={`ขยายภาพ ${title}`}>
      <div className={scale > 1 ? styles.zoomViewport : styles.zoomViewportStill} onPointerDown={onPointerDown}>
        <div className={styles.zoomSheet} style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
          {pages.map((page) => (
            // eslint-disable-next-line @next/next/no-img-element -- ภาพหน้าเต็มจากเส้นทาง /media ที่ตรวจสิทธิ์เอง กำหนดความสูงตามระดับขยายเพื่อใช้พิกเซลของไฟล์จริง
            <img key={page.id} src={pageUrl(page.id)} alt={`หน้า ${page.number} ขยาย ${Math.round(scale * 100)} เปอร์เซ็นต์`} draggable={false} style={{ height: `${scale * 100}%` }} />
          ))}
        </div>
      </div>
      <div className={styles.zoomBar}>
        <button type="button" className={styles.button} onClick={() => zoomBy(-1)} disabled={scale <= ZOOMS[0]}>
          <ZoomOut size={24} strokeWidth={2} aria-hidden="true" />
          ย่อภาพ
        </button>
        <p className={styles.counter} aria-live="polite">
          ขยาย {Math.round(scale * 100)}%
        </p>
        <button type="button" className={styles.button} onClick={() => zoomBy(1)} disabled={scale >= ZOOMS[ZOOMS.length - 1]}>
          <ZoomIn size={24} strokeWidth={2} aria-hidden="true" />
          ขยายเพิ่ม
        </button>
        <button ref={closeRef} type="button" className={styles.button} onClick={onClose}>
          <X size={24} strokeWidth={2} aria-hidden="true" />
          ปิดการขยาย
        </button>
      </div>
    </div>
  );
}

type BookControls = {
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (page: number) => void;
  update: () => void;
};

type StageProps = {
  ref?: React.Ref<BookControls>;
  title: string;
  pageMediaIds: string[];
  thumbMediaIds: string[];
  pageWidth: number;
  pageHeight: number;
  onPage: (index: number, orientation: FlipOrientation) => void;
  onFail: () => void;
};

// แยกออกจากส่วนที่เปลี่ยนตามหน้าปัจจุบัน: page-flip ย้ายโหนดในกรอบนี้เอง ถ้า React มาจัดกรอบนี้ซ้ำจะแทรกโหนดพลาด (insertBefore)
const BookStage = memo(function BookStage({ ref, title, pageMediaIds, thumbMediaIds, pageWidth, pageHeight, onPage, onFail }: StageProps) {
  const total = pageMediaIds.length;
  const stageRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<PageFlip | null>(null);

  useImperativeHandle(ref, () => ({
    flipNext: () => flipRef.current?.flipNext(),
    flipPrev: () => flipRef.current?.flipPrev(),
    turnToPage: (page: number) => flipRef.current?.turnToPage(page),
    update: () => flipRef.current?.update(),
  }));

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || total === 0) return;
    let cancelled = false;
    let flip: PageFlip | null = null;
    const block = document.createElement("div");
    block.style.width = "100%";
    block.style.height = "100%";
    const views = Array.from({ length: total }, (_, i) => makePage(i, total));
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    function unload(i: number) {
      const view = views[i];
      if (!view) return;
      if (view.preloader) {
        view.preloader.onload = null;
        view.preloader.onerror = null;
        view.preloader.src = "";
        view.preloader = null;
      }
      view.img.removeAttribute("src");
      view.img.hidden = true;
      view.phase = "idle";
      view.status.replaceChildren();
      delete view.status.dataset.state;
    }

    function load(i: number) {
      const view = views[i];
      const full = pageMediaIds[i];
      const thumb = thumbMediaIds[i];
      if (!view || !full || view.phase === "loading" || view.phase === "full") return;
      view.phase = "loading";
      showLoading(view);
      if (thumb) {
        view.img.onload = () => {
          if (view.phase === "loading") {
            view.img.hidden = false;
            showReady(view);
          }
        };
        view.img.src = pageUrl(thumb);
      }
      const preloader = new Image();
      view.preloader = preloader;
      preloader.onload = () => {
        view.preloader = null;
        view.phase = "full";
        view.img.onload = null;
        view.img.src = pageUrl(full);
        view.img.hidden = false;
        showReady(view);
      };
      preloader.onerror = () => {
        view.preloader = null;
        view.phase = "error";
        view.status.replaceChildren();
        view.status.dataset.state = "error";
        const text = document.createElement("span");
        text.textContent = `โหลดหน้า ${i + 1} ไม่สำเร็จ`;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "ลองโหลดหน้านี้อีกครั้ง";
        retry.className = styles.pageRetry ?? "";
        retry.addEventListener("click", (event) => {
          event.stopPropagation();
          view.phase = "idle";
          load(i);
        });
        view.status.append(text, retry);
      };
      preloader.src = pageUrl(full);
    }

    function sync(center: number) {
      const from = Math.max(0, center - PRELOAD_BEFORE);
      const to = Math.min(total - 1, center + PRELOAD_AFTER);
      for (let i = from; i <= to; i += 1) load(i);
      views.forEach((view, i) => {
        if (view.phase !== "idle" && Math.abs(i - center) > KEEP_DISTANCE) unload(i);
      });
    }

    import("page-flip")
      .then((module) => {
        if (cancelled) return;
        const ratio = pageWidth / pageHeight;
        flip = new module.PageFlip(block, {
          width: pageWidth,
          height: pageHeight,
          size: "stretch",
          minWidth: MIN_PAGE_WIDTH,
          maxWidth: 1000,
          minHeight: 200,
          maxHeight: Math.round(2000 / ratio),
          showCover: true,
          usePortrait: true,
          drawShadow: !reducedMotion,
          maxShadowOpacity: 0.5,
          flippingTime: reducedMotion ? 1 : 700,
          mobileScrollSupport: true,
          showPageCorners: !reducedMotion,
        });
        stage.appendChild(block);
        flip.loadFromHTML(views.map((view) => view.el));
        flipRef.current = flip;
        flip.on("flip", (event) => {
          const next = Number(event.data);
          onPage(next, flip?.getOrientation() ?? "landscape");
          sync(next);
        });
        flip.on("changeOrientation", (event) => onPage(flip?.getCurrentPageIndex() ?? 0, event.data as FlipOrientation));
        onPage(flip.getCurrentPageIndex(), flip.getOrientation());
        sync(0);
      })
      .catch(() => {
        if (!cancelled) onFail();
      });

    return () => {
      cancelled = true;
      views.forEach((_, i) => unload(i));
      flipRef.current = null;
      flip?.destroy();
      block.remove();
    };
  }, [onFail, onPage, pageHeight, pageMediaIds, pageWidth, thumbMediaIds, total]);

  function onKeyDown(event: React.KeyboardEvent) {
    const flip = flipRef.current;
    if (!flip) return;
    if (event.key === "ArrowRight") flip.flipNext();
    else if (event.key === "ArrowLeft") flip.flipPrev();
    else if (event.key === "Home") flip.turnToPage(0);
    else if (event.key === "End") flip.turnToPage(total - 1);
    else return;
    event.preventDefault();
  }

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      tabIndex={0}
      role="group"
      aria-roledescription="หนังสือพลิกหน้า"
      aria-label={`${title} ใช้ปุ่มลูกศรซ้ายขวาเพื่อพลิกหน้า`}
      onKeyDown={onKeyDown}
    />
  );
});

function visibleRange(index: number, total: number, orientation: FlipOrientation): [number, number] {
  if (orientation === "portrait" || index <= 0 || index >= total - 1) return [index, index];
  return [index, index + 1];
}

export function FlipBook({ title, pageMediaIds, thumbMediaIds, pageWidth, pageHeight }: Props) {
  const total = pageMediaIds.length;
  const rootRef = useRef<HTMLElement>(null);
  const controlsRef = useRef<BookControls>(null);
  const [index, setIndex] = useState(0);
  const [orientation, setOrientation] = useState<FlipOrientation>("landscape");
  const [loadFailed, setLoadFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const onPage = useCallback((next: number, nextOrientation: FlipOrientation) => {
    setIndex(next);
    setOrientation(nextOrientation);
  }, []);
  const onFail = useCallback(() => setLoadFailed(true), []);

  useEffect(() => {
    const onChange = () => {
      setFullscreen(document.fullscreenElement === rootRef.current);
      window.setTimeout(() => controlsRef.current?.update(), 100);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const goTo = useCallback((page: number) => {
    controlsRef.current?.turnToPage(page);
    setIndex(page);
  }, []);

  async function toggleFullscreen() {
    if (!document.fullscreenEnabled && !document.fullscreenElement) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await rootRef.current?.requestFullscreen();
  }

  const [first, last] = visibleRange(index, total, orientation);
  const counter = first === last ? `หน้า ${first + 1} จาก ${total}` : `หน้า ${first + 1}–${last + 1} จาก ${total}`;

  return (
    <section ref={rootRef} className={styles.reader} aria-label={`อ่านหนังสือ ${title}`}>
      {loadFailed ? (
        <div role="alert" className={styles.failed}>
          <p>เปิดหนังสือแบบพลิกหน้าไม่สำเร็จ กรุณาลองโหลดหน้านี้ใหม่</p>
          <button type="button" className={styles.button} onClick={() => window.location.reload()}>
            โหลดหน้านี้ใหม่
          </button>
        </div>
      ) : null}
      <div className={styles.stageWrap}>
        <BookStage
          ref={controlsRef}
          title={title}
          pageMediaIds={pageMediaIds}
          thumbMediaIds={thumbMediaIds}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
          onPage={onPage}
          onFail={onFail}
        />
        {zoomed ? (
          <PageZoom
            key={pageMediaIds.slice(first, last + 1).join(",")}
            title={title}
            pages={pageMediaIds.slice(first, last + 1).map((id, offset) => ({ id, number: first + offset + 1 }))}
            onClose={() => setZoomed(false)}
          />
        ) : null}
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={() => controlsRef.current?.flipPrev()} disabled={first <= 0}>
          <ChevronLeft size={24} strokeWidth={2} aria-hidden="true" />
          หน้าก่อนหน้า
        </button>
        <p className={styles.counter} aria-live="polite">
          {counter}
        </p>
        <button type="button" className={styles.button} onClick={() => controlsRef.current?.flipNext()} disabled={last >= total - 1}>
          หน้าถัดไป
          <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className={styles.button} onClick={() => void toggleFullscreen()}>
          <span hidden={fullscreen}>
            <Maximize2 size={24} strokeWidth={2} aria-hidden="true" />
          </span>
          <span hidden={!fullscreen}>
            <Minimize2 size={24} strokeWidth={2} aria-hidden="true" />
          </span>
          {fullscreen ? "ออกจากเต็มจอ" : "เต็มจอ"}
        </button>
        <button type="button" className={styles.button} onClick={() => setZoomed(true)}>
          <ZoomIn size={24} strokeWidth={2} aria-hidden="true" />
          ขยายภาพ
        </button>
      </div>
      <nav className={styles.thumbs} aria-label="เลือกหน้าที่ต้องการอ่าน">
        <ol>
          {thumbMediaIds.map((id, i) => (
            <li key={id}>
              <button
                type="button"
                className={styles.thumb}
                aria-label={`ไปยังหน้า ${i + 1}`}
                aria-current={i >= first && i <= last ? "page" : undefined}
                onClick={() => goTo(i)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ภาพย่อจากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
                <img src={pageUrl(id)} alt="" loading="lazy" decoding="async" width={80} height={Math.round((80 * pageHeight) / pageWidth)} />
                <span>{i + 1}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
