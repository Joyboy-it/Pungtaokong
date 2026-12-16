import { redirect } from "next/navigation";

/** ข้อมูลสินค้าครบอยู่บนตารางแล้ว ลิงก์เดิมจึงกลับไปที่ตาราง */
export default function ProductPage(): never {
  redirect("/app/auction/products");
}
