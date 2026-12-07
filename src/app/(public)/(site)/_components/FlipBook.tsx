"use client";

import "page-flip/src/Style/stPageFlip.css";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { memo, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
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
    // เก็บองค์ประกอบไว้เลย เพราะ currentTarget ของ React ถูกเคลียร์หลังจบ handler ถ้าไปถอดตัวฟังตอนปล่อยเมาส์จะถอดไม่สำเร็จ ภาพจึงเลื่อนตามเมาส์ค้าง
    const viewport = event.currentTarget;
    const start = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
    viewport.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => {
      setOffset({ x: start.ox + pointer.clientX - start.x, y: start.oy + pointer.clientY - start.y });
    };
    const end = () => {
      viewport.removeEventListener("pointermove", move);
      viewport.removeEventListener("pointerup", end);
      viewport.removeEventListener("pointercancel", end);
    };
    viewport.addEventListener("pointermove", move);
    viewport.addEventListener("pointerup", end);
    viewport.addEventListener("pointercancel", end);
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
  focus: () => void;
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
  const centreRef = useRef<(() => void) | null>(null);

  useImperativeHandle(ref, () => ({
    flipNext: () => flipRef.current?.flipNext(),
    flipPrev: () => flipRef.current?.flipPrev(),
    turnToPage: (page: number) => flipRef.current?.turnToPage(page),
    update: () => {
      flipRef.current?.update();
      centreRef.current?.();
    },
    focus: () => stageRef.current?.focus(),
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
    let current = 0;
    let orientation: FlipOrientation = "landscape";
    let observer: ResizeObserver | null = null;
    let frame = 0;

    /** page-flip วางหน้าปกไว้ครึ่งขวาของเล่ม (และปกหลังที่อยู่เดี่ยวไว้ครึ่งซ้าย) อีกครึ่งว่าง จึงเลื่อนเล่มให้ปกอยู่กลางเหมือนหนังสือที่ปิดอยู่ */
      function centre() {
        // page-flip วาดหน้าซ้ายของปกที่กำลังพลิกที่ left:0 ไม่รวมระยะขอบของหนังสือ CSS จึงต้องรู้ค่านี้เพื่อชดเชย
        const left = (flip as unknown as { getRender(): { getRect(): { left: number } } } | null)?.getRender().getRect().left;
        if (left !== undefined) block.style.setProperty("--book-left", `${left}px`);
        let shift = 0;
      if (orientation === "landscape") {
        const front = current === 0;
        const back = total % 2 === 0 && current === total - 1;
        if (front || back) {
          const width = views[current]?.el.getBoundingClientRect().width ?? 0;
          shift = Math.round(width / 2) * (front ? -1 : 1);
        }
      }
      block.style.transform = shift ? `translateX(${shift}px)` : "";
    }
    centreRef.current = centre;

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
          current = next;
          orientation = flip?.getOrientation() ?? "landscape";
          centre();
          onPage(next, orientation);
          sync(next);
        });
        flip.on("changeOrientation", (event) => {
          current = flip?.getCurrentPageIndex() ?? 0;
          orientation = event.data as FlipOrientation;
          centre();
          onPage(current, orientation);
        });
        current = flip.getCurrentPageIndex();
        orientation = flip.getOrientation();
        centre();
        onPage(current, orientation);
        sync(0);
        // จัดกึ่งกลางอีกครั้งเมื่อเลย์เอาต์นิ่ง แล้วค่อยเปิดอนิเมชัน (ไม่ให้เลื่อนตอนโหลดครั้งแรก)
        frame = window.requestAnimationFrame(() => {
          centre();
          frame = window.requestAnimationFrame(() => {
            if (!reducedMotion) block.style.transition = "transform 350ms ease";
          });
        });
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(centre);
          observer.observe(stage);
        }
      })
      .catch(() => {
        if (!cancelled) onFail();
      });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      centreRef.current = null;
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

const WIDE_QUERY = "(min-width: 1100px)";

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia?.(WIDE_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const isWide = () => window.matchMedia?.(WIDE_QUERY).matches ?? true;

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
  // โหมดอ่านเต็มจอ: ใช้ Fullscreen API ถ้ามี ไม่มี (เช่น iPhone) ใช้การคลุมเต็มหน้าต่างด้วย CSS แทน
  const [immersive, setImmersive] = useState(false);
  // ผู้ชมยังไม่เลือก (null) ใช้ค่าตามความกว้างจอ: จอแคบกว่า 1100px พื้นที่เล่มตึง จึงเริ่มต้นซ่อนแถบภาพย่อ
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true);
  const [sidebarChoice, setSidebarChoice] = useState<boolean | null>(null);
  // ในโหมดอ่านเต็มจอเริ่มต้นปิดเสมอ และการสลับในโหมดนี้ไม่ไปทับค่าที่ผู้ชมเลือกไว้ก่อนเข้าโหมด
  const [immersiveSidebar, setImmersiveSidebar] = useState(false);
  const sidebarOpen = immersive ? immersiveSidebar : (sidebarChoice ?? wide);
  const [zoomed, setZoomed] = useState(false);
  const sidebarId = useId();
  const nativeFullscreenRef = useRef(false);
  const thumbsRef = useRef<HTMLOListElement>(null);
  const toggleButtonRef = useRef<HTMLButtonElement>(null);
  const wasImmersiveRef = useRef(false);
  const onPage = useCallback((next: number, nextOrientation: FlipOrientation) => {
    setIndex(next);
    setOrientation(nextOrientation);
  }, []);
  const onFail = useCallback(() => setLoadFailed(true), []);

  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement === rootRef.current) {
        nativeFullscreenRef.current = true;
        setImmersive(true);
      } else if (nativeFullscreenRef.current) {
        nativeFullscreenRef.current = false;
        setImmersive(false);
      }
      window.setTimeout(() => controlsRef.current?.update(), 100);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // โหมดสำรอง: ล็อกการเลื่อนหน้าเว็บและออกด้วย Esc (ถ้ากำลังขยายภาพอยู่ ให้ Esc ปิดการขยายก่อน)
  useEffect(() => {
    if (!immersive || nativeFullscreenRef.current) return;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !zoomed) setImmersive(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [immersive, zoomed]);

  // ขนาดพื้นที่เล่มเปลี่ยนเมื่อสลับแถบข้างหรือโหมดอ่านเต็มจอ ให้ page-flip คำนวณใหม่หลังเลย์เอาต์เสร็จ
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => controlsRef.current?.update());
    return () => window.cancelAnimationFrame(frame);
  }, [sidebarOpen, immersive]);

  // เข้าโหมดอ่านแล้วโฟกัสที่เล่ม ออกแล้วคืนโฟกัสให้ปุ่มเต็มจอ
  useEffect(() => {
    if (immersive === wasImmersiveRef.current) return;
    wasImmersiveRef.current = immersive;
    if (immersive) controlsRef.current?.focus();
    else toggleButtonRef.current?.focus();
  }, [immersive]);

  const goTo = useCallback((page: number) => {
    controlsRef.current?.turnToPage(page);
    setIndex(page);
    // มือถือ: แถบภาพย่อเป็นแผงทับ ปิดเมื่อเลือกหน้าแล้ว
    if (window.matchMedia?.("(max-width: 767px)").matches) {
      setSidebarChoice(false);
      setImmersiveSidebar(false);
    }
  }, []);

  async function toggleImmersive() {
    if (immersive) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      else setImmersive(false);
      return;
    }
    // โหมดอ่านให้เล่มใหญ่ที่สุด แถบภาพย่อเริ่มต้นปิด (เปิดเองได้)
    setImmersiveSidebar(false);
    const root = rootRef.current;
    if (document.fullscreenEnabled && root?.requestFullscreen) {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        // เบราว์เซอร์ปฏิเสธ ใช้โหมดสำรองแทน
      }
    }
    setImmersive(true);
  }

  const [first, last] = visibleRange(index, total, orientation);
  const counter = first === last ? `หน้า ${first + 1} จาก ${total}` : `หน้า ${first + 1}–${last + 1} จาก ${total}`;

  // เลื่อนรายการภาพย่อเองเฉพาะในกรอบของมัน (scrollIntoView อาจเลื่อนทั้งหน้าเว็บ)
  useEffect(() => {
    const list = thumbsRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = list?.parentElement;
    if (!list || !current || !box) return;
    const top = current.offsetTop;
    const bottom = top + current.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = Math.max(0, top - 8);
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 8;
  }, [first, sidebarOpen]);

  return (
    <section ref={rootRef} className={styles.reader} data-immersive={immersive ? "" : undefined} aria-label={`อ่านหนังสือ ${title}`}>
      {loadFailed ? (
        <div role="alert" className={styles.failed}>
          <p>เปิดหนังสือแบบพลิกหน้าไม่สำเร็จ กรุณาลองโหลดหน้านี้ใหม่</p>
          <button type="button" className={styles.button} onClick={() => window.location.reload()}>
            โหลดหน้านี้ใหม่
          </button>
        </div>
      ) : null}
      <div className={styles.immersiveBar} hidden={!immersive}>
        <p className={styles.immersiveTitle}>{title}</p>
        <button type="button" className={`${styles.button} ${styles.tool}`} onClick={() => void toggleImmersive()}>
          <Minimize2 size={24} strokeWidth={2} aria-hidden="true" />
          ออกจากเต็มจอ
        </button>
      </div>
      <div className={styles.layout}>
        <aside id={sidebarId} className={styles.sidebar} hidden={!sidebarOpen}>
          <div className={styles.sidebarInner}>
            <nav className={styles.thumbs} aria-label="เลือกหน้าที่ต้องการอ่าน">
              <ol ref={thumbsRef}>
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
                      <img src={pageUrl(id)} alt="" loading="lazy" decoding="async" width={96} height={Math.round((96 * pageHeight) / pageWidth)} />
                      <span>{i + 1}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          </div>
        </aside>
        <div className={styles.main}>
          {zoomed ? null : (
            <div className={styles.toolBar}>
              <button type="button" className={`${styles.button} ${styles.tool}`} onClick={() => setZoomed(true)}>
                <ZoomIn size={24} strokeWidth={2} aria-hidden="true" />
                ขยายภาพ
              </button>
              <button ref={toggleButtonRef} type="button" className={`${styles.button} ${styles.tool}`} hidden={immersive} onClick={() => void toggleImmersive()}>
                <Maximize2 size={24} strokeWidth={2} aria-hidden="true" />
                เต็มจอ
              </button>
            </div>
          )}
          <div className={styles.stageWrap}>
            {/* แท็บที่ขอบซ้ายกลางเล่ม: ซ่อน/แสดงแถบภาพย่อ (ไม่เอาไว้ในแถบปุ่มด้านล่าง) */}
            {zoomed ? null : (
              <button
                type="button"
                className={styles.sidebarHandle}
                data-open={sidebarOpen ? "" : undefined}
                aria-label={sidebarOpen ? "ซ่อนภาพย่อ" : "แสดงภาพย่อ"}
                title={sidebarOpen ? "ซ่อนภาพย่อ" : "แสดงภาพย่อ"}
                aria-expanded={sidebarOpen}
                aria-controls={sidebarId}
                onClick={() => (immersive ? setImmersiveSidebar(!sidebarOpen) : setSidebarChoice(!sidebarOpen))}
              >
                {sidebarOpen ? <ChevronLeft size={20} strokeWidth={2.5} aria-hidden="true" /> : <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />}
              </button>
            )}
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
          <div className={styles.progress} aria-hidden="true">
            <span style={{ width: `${total > 0 ? ((last + 1) / total) * 100 : 0}%` }} />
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
          </div>
        </div>
      </div>
    </section>
  );
}
