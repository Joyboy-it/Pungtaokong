# หน้าทดสอบ `/home-test` (Animation สไตล์ saijaithai.or.th)

สถานะ: **รออนุมัติ** (ขั้นออกแบบ + แผนรวมกัน) ยังไม่มีโค้ด

## สิ่งที่วัดจากเว็บอ้างอิง
- กรอบเนื้อหา `1280px` (เว็บเราใช้ `1200px`)
- Animation เป็นแบบเลื่อนถึงแล้วเล่น: `fadeInUp` 44 จุด, `fadeInRight` 7, `fadeIn` 3, `fadeInLeft` 2, `fadeInDown` 1 (Elementor ซ่อนก่อนเล่น) มี Swiper สำหรับแถบเลื่อนภาพ

## ขอบเขต
- เพิ่มหน้า `/home-test` เนื้อหาจริงชุดเดียวกับหน้าแรก (config, home, consent) หน้าแรก `/` ไม่เปลี่ยน
- Header/Footer ของเว็บใช้ตามเดิม เฉพาะส่วนเนื้อหาของหน้านี้กว้าง 1280px
- `noindex` ไม่อยู่ใน `sitemap.xml` ไม่อยู่ในเมนู
- ไม่แตะโมดูลกลาง (db, auth, permissions, audit, approval, accounting) ไม่แตะฐานข้อมูล ไม่มี migration

## ดีไซน์
- กรอบ `.wrap` 1280px, padding ข้าง 16 / 24 / 32px (มือถือ / แท็บเล็ต / คอม), ระยะห่างระหว่างส่วน 64px มือถือ, 112px คอม (โปร่งไม่แออัด)
- โทนเดิม: แดงแบรนด์ ทองเป็นลายตกแต่ง ครีม ปุ่มบริจาคเป็นทองปุ่มเดียว ตามกติกา MASTER.md พื้นสลับขาว / ครีม
- Hero: แบ่งสองฝั่ง ข้อความไล่ขึ้นทีละบรรทัด (หัวข้อ, คำนำ, ปุ่ม) รูปเลื่อนเข้าจากขวาแล้วลดซูมเข้าที่ มีกรอบเส้นทองเยื้องด้านหลังรูป
- ตัวเลขผลงาน: แถบการ์ดซ้อนทับขอบล่าง Hero นับขึ้น (ใช้ `CountUp` เดิม)
- โครงการเด่น: หัวข้อมีเส้นทองขยายออก การ์ดไล่ขึ้นทีละใบห่าง 90ms
- ข่าว + ฟีด Facebook: ข่าวเลื่อนเข้าจากซ้าย ฟีดเลื่อนเข้าจากขวา
- หนังสือ, วิธีมีส่วนร่วม, เสียงผู้รับประโยชน์, ผู้สนับสนุน: fadeInUp ทีละใบ
- ชุดเอฟเฟกต์เหมือนเว็บอ้างอิง: `up`, `down`, `left`, `right`, `fade` ระยะเลื่อน 32px ใช้เวลา 700ms `cubic-bezier(.22,.61,.36,1)`
- Hover การ์ด: ยกไม่เกิน 6px รูปซูมไม่เกิน 1.05 ไม่มีอะไรกะพริบหรือเล่นวนซ้ำ
- ผู้ใช้ `prefers-reduced-motion: reduce` เห็นหน้าเดียวกันนิ่ง ๆ

## กลไก Animation (ตามที่เลือก: ทั้งสองแบบ)
1. **หลัก: IntersectionObserver** ตัวควบคุมเล็ก `MotionController` (client, ไม่มีไลบรารี) ทำงานหลัง hydrate:
   - HTML จากเซิร์ฟเวอร์เห็นเนื้อหาครบ (ไม่มี JS = เห็นปกติ)
   - องค์ประกอบ `[data-reveal]` ที่อยู่ใต้จอตอนโหลดเท่านั้นถูกตั้ง `data-state="hidden"` ที่อยู่ในจอแล้วไม่ถูกซ่อน (ไม่กะพริบ)
   - เข้าจอแล้วตั้ง `data-state="shown"` ครั้งเดียวแล้วเลิกสังเกต
   - ข้ามทั้งหมดเมื่อ reduced-motion หรือไม่มี IntersectionObserver
2. **เทียบ: CSS ล้วน** เปิดด้วย `/home-test?motion=css` ใช้ `animation-timeline: view()` ใต้ `@supports` ไม่ใช้ JS (ข้ามตัวควบคุม) เพื่อเทียบความลื่นและการรองรับเบราว์เซอร์
- Hero เล่นตอนโหลดด้วย CSS keyframes ล้วน (ไม่รอ JS)

## ข้อยกเว้นกติกาดีไซน์ (ต้องอนุมัติ)
`design-system/pungtaokong/pages/public-site.md` ห้าม "ซ่อนเนื้อหาด้วย JavaScript ก่อนเล่น" และจำกัด motion ระดับปานกลาง หน้า `/home-test` ขอยกเว้นเฉพาะหน้านี้ตามที่ผู้ใช้สั่ง ยังคงห้าม parallax, GSAP, carousel ใหม่, วนซ้ำ ข้อยกเว้นเขียนลงเอกสารเป็นหัวข้อ "หน้าทดสอบ /home-test" หน้าแรกจริงใช้กติกาเดิมจนกว่าจะตัดสินใจย้ายผล

## ไฟล์ที่จะสร้าง / แก้
สร้าง (ทั้งหมดใต้ `src/app/(public)/(site)/home-test/`):
- `page.tsx` ดึงข้อมูลเหมือนหน้าแรก, `metadata.robots = noindex`, อ่าน `searchParams.motion`
- `_components/MotionController.tsx` (client)
- `_components/HomeTestSections.tsx` (server) ประกอบ Hero / Stats / Projects / News+Facebook / Books / Ways / Testimonials / Sponsors โดยนำ `Cards`, `FacebookFeed`, `CountUp`, `LinkButton` เดิมมาใช้ซ้ำ
- `home-test.module.css` กรอบ 1280px, เลย์เอาต์, keyframes, สถานะ hidden/shown, รุ่น CSS-only
- `tests/ui/home-test-motion.test.tsx`

แก้:
- `design-system/pungtaokong/pages/public-site.md` เพิ่มหัวข้อหน้าทดสอบและข้อยกเว้น

ไม่แก้: หน้าแรก, `HomeSections.tsx`, `motion.module.css`, `sections.module.css`, `sitemap`

## ขั้นตอนและวิธีตรวจ
1. เขียนเทสต์ `MotionController` ก่อน (`tdd`): ใต้จอถูกซ่อนแล้วโชว์เมื่อ intersect, ในจอไม่ถูกซ่อน, reduced-motion ไม่ทำอะไร, ไม่มี IntersectionObserver ไม่ทำอะไร, เลิกสังเกตเมื่อ unmount, `motion=css` ไม่ติดตั้งตัวควบคุม ตรวจ: `npx vitest run tests/ui/home-test-motion.test.tsx`
2. สร้าง CSS + ส่วนต่าง ๆ + `page.tsx` ตรวจ: `npm run lint`
3. ตรวจในเบราว์เซอร์ที่ 375, 768, 1024, 1440: ไม่มีแนวนอนเลื่อน, กว้างเนื้อหา 1280px วัดด้วย `getBoundingClientRect`, เลื่อนแล้วเอฟเฟกต์เล่น, `?motion=css` ทำงาน, ปิด JS แล้วเห็นเนื้อหาครบ
4. อัปเดต `public-site.md`
5. `verification-before-completion`: `npm run lint`, `npm run build`, `npm test` (เทสต์ที่ใช้ฐานข้อมูลไม่รัน) แล้วหยุดรออนุมัติก่อน commit

## ความเสี่ยง
- ข้อมูลหน้าแรกอ่านจากฐานข้อมูล ถ้าฐานข้อมูลไม่พร้อม ใช้ข้อความตัวอย่างตามเดิม
- สถานะ hidden ตั้งหลัง hydrate: เนื้อหาใต้จอที่ผู้ใช้เลื่อนเร็วมากก่อน hydrate จะเห็นปกติ (ไม่ซ่อน) ยอมรับได้
