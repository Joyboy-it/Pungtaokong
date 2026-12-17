import type { Metadata } from "next";
import { getConfig } from "../site-data";
import { AboutView } from "./_components/AboutView";

export const metadata: Metadata = {
  title: "เกี่ยวกับเรา",
  description: "ประวัติ วิสัยทัศน์ พันธกิจ คณะกรรมการ ทำเนียบ และใบอนุญาตและการจดทะเบียนของมูลนิธิ",
};

export default async function AboutPage() {
  const { about } = await getConfig();
  return (
    <main id="main">
      <AboutView animated about={about} mediaBase="/media" />
    </main>
  );
}
