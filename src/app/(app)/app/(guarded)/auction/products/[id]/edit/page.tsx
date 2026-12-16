import { redirect } from "next/navigation";

/** การแก้ไขสินค้าเปิดเป็นกล่องบนตารางแล้ว ลิงก์เดิมจึงกลับไปที่ตาราง */
export default function EditProductPage(): never {
  redirect("/app/auction/products");
}
