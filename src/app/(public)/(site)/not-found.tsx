import { Home } from "lucide-react";
import { InnerPage } from "./_components/InnerPage";
import { LinkButton } from "@/ui/LinkButton";

export default function SiteNotFound() {
  return (
    <InnerPage title="ไม่พบหน้าที่ต้องการ" lead="ลิงก์อาจผิด หรือหน้านี้ถูกย้ายไปแล้ว">
      <div>
        <LinkButton href="/" icon={Home}>
          กลับหน้าแรก
        </LinkButton>
      </div>
    </InnerPage>
  );
}
