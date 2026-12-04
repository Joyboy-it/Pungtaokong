import { loadIdentity } from "@/app/(public)/(site)/identity";

/** หัวเอกสารที่พิมพ์: โลโก้ (ถ้ามี) และชื่อมูลนิธิตามที่ตั้งไว้ในหลังบ้าน ชื่ออยู่ในข้อความ ภาพจึงเป็นภาพตกแต่ง */
export async function FoundationOrg({ className, logoClassName }: { className: string; logoClassName: string }) {
  const identity = await loadIdentity();
  return (
    <>
      {identity.logoSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- โลโก้เสิร์ฟจากเส้นทาง /media ของเราเอง ไม่ผ่าน next/image
        <img className={logoClassName} src={identity.logoSrc} alt="" />
      ) : null}
      <p className={className}>{identity.name}</p>
    </>
  );
}
