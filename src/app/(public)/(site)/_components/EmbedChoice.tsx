"use client";

import { Check, Eye, MapPin, Play, ShieldOff, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/ui/Button";
import { setEmbedConsentAction } from "../consent-action";

const ICONS = {
  accept: Check,
  necessary: ShieldOff,
  facebook: Eye,
  map: MapPin,
  youtube: Play,
} satisfies Record<string, LucideIcon>;

/** บันทึกตัวเลือกการฝังแล้วโหลดหน้าใหม่จากเซิร์ฟเวอร์ เพื่อให้ iframe ถูกใส่หรือถูกตัดจาก HTML */
export function EmbedChoice({
  facebook,
  maps,
  youtube,
  label,
  icon,
  variant = "secondary",
  className,
  onDone,
}: {
  facebook?: boolean;
  maps?: boolean;
  youtube?: boolean;
  label: string;
  icon: keyof typeof ICONS;
  variant?: "primary" | "secondary";
  className?: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant={variant}
      className={className}
      icon={ICONS[icon]}
      pending={pending}
      onClick={async () => {
        setPending(true);
        const result = await setEmbedConsentAction({ facebook, maps, youtube });
        if (result.ok) {
          onDone?.();
          router.refresh();
          setPending(false);
        } else {
          setPending(false);
        }
      }}
    >
      {label}
    </Button>
  );
}
