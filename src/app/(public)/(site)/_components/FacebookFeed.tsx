"use client";

import { ExternalLink } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { FACEBOOK_PLUGIN_HEIGHT, FACEBOOK_PLUGIN_WIDTH, facebookPluginSrc, parseFacebookPageUrl } from "@/modules/site-content/facebook";
import motion from "../motion.module.css";
import sections from "../sections.module.css";
import { EmbedChoice } from "./EmbedChoice";

/**
 * ไทม์ไลน์เพจ Facebook บนหน้าแรก ใส่ iframe เฉพาะเมื่อผู้เยี่ยมชมอนุญาตแล้ว
 * ขนาดของปลั๊กอินวัดจากกรอบจริง เพื่อให้เต็มคอลัมน์และเสมอกับข่าวข้าง ๆ
 * ลิงก์ไปเพจอยู่ตลอด เผื่อ iframe ถูกบล็อกหรือโหลดไม่ขึ้น
 */
export function FacebookFeed({
  heading,
  pageUrl,
  allowed,
  maps,
}: {
  heading: string;
  pageUrl: string;
  allowed: boolean;
  maps: boolean;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ width: FACEBOOK_PLUGIN_WIDTH, height: FACEBOOK_PLUGIN_HEIGHT });
  const href = parseFacebookPageUrl(pageUrl);
  const src = facebookPluginSrc(pageUrl, size);

  useLayoutEffect(() => {
    // ตอนเปิดหน้าครั้งแรกยังไม่ยินยอม จึงยังไม่มีกรอบ ต้องวัดใหม่เมื่อ iframe ถูกใส่หลังยินยอม
    if (!allowed) return;
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const box = frame.getBoundingClientRect();
      // กรอบที่ยังไม่ถูกจัดวาง (เช่นตอนเทสต์) คงขนาดเริ่มต้นไว้
      if (box.width < 180 || box.height < 70) return;
      const next = { width: Math.round(box.width), height: Math.round(box.height) };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [allowed]);

  // ลิงก์ที่ไม่ผ่านการตรวจ (ไม่ควรเกิด เพราะตรวจตอนบันทึกแล้ว) ไม่แสดงส่วนนี้เลย ไม่ใส่ลงใน iframe หรือลิงก์
  if (!src || !href) return null;
  return (
    <aside aria-labelledby="facebook-feed" className={sections.facebook}>
      <h2 id="facebook-feed" className={motion.reveal}>
        {heading}
      </h2>
      {allowed ? (
        <iframe
          ref={frameRef}
          title={`ไทม์ไลน์ Facebook: ${heading}`}
          src={src}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className={sections.facebookFrame}
        />
      ) : (
        <>
          <p>ฟีด Facebook ยังไม่โหลด</p>
          <EmbedChoice facebook icon="facebook" label="แสดงฟีด Facebook" maps={maps} />
        </>
      )}
      <a href={href} target="_blank" rel="noopener noreferrer" className={sections.more}>
        เปิดเพจบน Facebook (เปิดแท็บใหม่)
        <ExternalLink size={24} strokeWidth={2} aria-hidden="true" />
      </a>
    </aside>
  );
}
