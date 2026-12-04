import { ExternalLink } from "lucide-react";
import { mapOpenUrl } from "@/modules/site-content/map";
import sections from "../sections.module.css";
import { EmbedChoice } from "./EmbedChoice";

/** แผนที่ Google ใส่ iframe เฉพาะเมื่อได้รับอนุญาต ลิงก์เปิดแท็บใหม่อยู่เสมอ */
export function MapEmbed({
  mapUrl,
  allowed,
  facebook,
  frameClassName,
  className,
  linkClassName,
  allowFullScreen = false,
}: {
  mapUrl: string;
  allowed: boolean;
  facebook: boolean;
  frameClassName: string;
  className?: string;
  linkClassName?: string;
  allowFullScreen?: boolean;
}) {
  const openUrl = mapOpenUrl(mapUrl);
  if (!openUrl) return null;
  return (
    <div className={className}>
      {allowed ? (
        <iframe
          title="แผนที่มูลนิธิ"
          src={mapUrl}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen={allowFullScreen}
          className={frameClassName}
        />
      ) : (
        <>
          <p>แผนที่ยังไม่โหลด</p>
          <EmbedChoice facebook={facebook} icon="map" label="แสดงแผนที่" maps />
        </>
      )}
      <a href={openUrl} target="_blank" rel="noopener noreferrer" className={linkClassName ?? sections.more}>
        เปิดใน Google Maps (เปิดแท็บใหม่)
        <ExternalLink size={24} strokeWidth={2} aria-hidden="true" />
      </a>
    </div>
  );
}
