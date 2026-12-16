"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/ui/Button";
import { ProductEditDialog } from "./ProductEditDialog";
import type { EditableProduct } from "./ProductEditDialog";
import list from "./products-table.module.css";

/** ปุ่ม "แก้ไข" ของแถวสินค้า เปิดกล่องแก้ไขบนหน้าตารางเดิม */
export function ProductEditButton({ product, locations }: { product: EditableProduct; locations: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" icon={Pencil} className={list.editButton} aria-label={`แก้ไข ${product.name}`} onClick={() => setOpen(true)}>
        แก้ไข
      </Button>
      {open ? createPortal(<ProductEditDialog product={product} locations={locations} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}
