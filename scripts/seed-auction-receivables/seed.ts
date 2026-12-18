/**
 * ใส่ข้อมูลทดสอบลูกหนี้ค้างชำระจากการประมูล 9 บิล ครบทั้ง 6 ช่วงอายุหนี้ ลงฐานข้อมูลท้องถิ่น
 * รัน: npm run auction:seed-receivables
 * ผ่านโมดูล auction และ parties จริงทั้งหมด จึงแยกหน้าที่ (maker / checker / approver), ลงสมุดรายวัน และ audit log ครบ
 * รันซ้ำได้ โดยข้ามรายการที่มีเครื่องหมายทดสอบอยู่แล้ว
 */
import { prisma } from "../../src/lib/db";
import { bangkokDate } from "../../src/lib/time";
import { auction } from "../../src/modules/auction";
import { resolveActor } from "../../src/modules/identity";
import { party } from "../../src/modules/parties";
import type { PartyKind } from "../../src/modules/parties";

function shiftDay(base: string, deltaDays: number): string {
  const date = new Date(`${base}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

type Scenario = {
  tag: string;
  bidder: { kind: PartyKind; name: string; phone: string };
  kind: "sale" | "opening";
  /** วันที่ประมูล หรือวันยกมา (ติดลบ = ย้อนหลังจากวันนี้) */
  occurredOffset: number;
  /** วันครบกำหนด (บวก = อนาคต, ลบ = เกินกำหนดแล้ว) */
  dueOffset: number;
  /** สำหรับยอดขายปกติ: รายการสินค้าและราคา */
  lines?: { price: string; quantity: number }[];
  /** สำหรับยอดขายยกมา */
  openingAmount?: string;
  /** ถ้ารับชำระบางส่วนเป็นเงินสดแล้ว */
  partialCashPaid?: { amount: string; paidOffset: number };
  /** บันทึกการติดตามล่าสุด */
  followUp?: { assignee: string; promisedOffset?: number; note: string };
};

const SCENARIOS: Scenario[] = [
  {
    tag: "[ทดสอบลูกหนี้ #1]",
    bidder: { kind: "company", name: "หจก. เจริญกิจการค้า", phone: "02-411-8890" },
    kind: "sale",
    occurredOffset: -5,
    dueOffset: 9,
    lines: [
      { price: "25000.00", quantity: 1 },
      { price: "10000.00", quantity: 2 },
    ],
  },
  {
    tag: "[ทดสอบลูกหนี้ #2]",
    bidder: { kind: "person", name: "คุณวิภาวรรณ สุขสวัสดิ์", phone: "081-552-3310" },
    kind: "sale",
    occurredOffset: -10,
    dueOffset: 4,
    lines: [{ price: "18000.00", quantity: 1 }],
    partialCashPaid: { amount: "6000.00", paidOffset: -3 },
    followUp: { assignee: "คุณสมหญิง", promisedOffset: 3, note: "แจ้งยอดคงเหลือแล้ว นัดชำระส่วนที่เหลือที่ศาลเจ้า" },
  },
  {
    tag: "[ทดสอบลูกหนี้ #3]",
    bidder: { kind: "company", name: "ร้านทองดีเยาวราช", phone: "089-224-9090" },
    kind: "sale",
    occurredOffset: -17,
    dueOffset: -3,
    lines: [
      { price: "20000.00", quantity: 1 },
      { price: "12000.00", quantity: 1 },
    ],
    followUp: { assignee: "คุณวิชัย", promisedOffset: 2, note: "โทรยืนยันแล้ว จะโอนชำระภายใน 2 วัน" },
  },
  {
    tag: "[ทดสอบลูกหนี้ #4]",
    bidder: { kind: "person", name: "คุณประเสริฐ มั่งมีศรีสุข", phone: "086-771-4421" },
    kind: "sale",
    occurredOffset: -20,
    dueOffset: -6,
    lines: [{ price: "15000.00", quantity: 1 }],
  },
  {
    tag: "[ทดสอบลูกหนี้ #5]",
    bidder: { kind: "company", name: "บจก. สยามรุ่งเรืองโลจิสติกส์", phone: "02-688-1234" },
    kind: "sale",
    occurredOffset: -26,
    dueOffset: -12,
    lines: [
      { price: "50000.00", quantity: 1 },
      { price: "35000.00", quantity: 1 },
    ],
    partialCashPaid: { amount: "25000.00", paidOffset: -8 },
    followUp: { assignee: "คุณสมหญิง", promisedOffset: 5, note: "ฝ่ายบัญชีแจ้งรอวางบิลรอบกลางเดือน" },
  },
  {
    tag: "[ทดสอบลูกหนี้ #6]",
    bidder: { kind: "person", name: "คุณเกียรติศักดิ์ รัตนวงศ์", phone: "092-310-6655" },
    kind: "sale",
    occurredOffset: -36,
    dueOffset: -22,
    lines: [{ price: "28500.00", quantity: 1 }],
  },
  {
    tag: "[ทดสอบลูกหนี้ #7]",
    bidder: { kind: "company", name: "หจก. อุดมทรัพย์วัสดุ", phone: "081-904-7788" },
    kind: "opening",
    occurredOffset: -75,
    dueOffset: -44,
    openingAmount: "54000.00",
    partialCashPaid: { amount: "14000.00", paidOffset: -20 },
    followUp: { assignee: "คุณวิชัย", promisedOffset: 7, note: "ขอทยอยแบ่งจ่ายงวดที่สองปลายสัปดาห์หน้า" },
  },
  {
    tag: "[ทดสอบลูกหนี้ #8]",
    bidder: { kind: "person", name: "คุณธนพล ศิริวัฒนา", phone: "085-443-1122" },
    kind: "opening",
    occurredOffset: -110,
    dueOffset: -78,
    openingAmount: "75000.00",
    followUp: { assignee: "คุณสมหญิง", promisedOffset: 1, note: "โทรติดตามซ้ำแล้ว นัดชำระงวดแรกวันพรุ่งนี้" },
  },
  {
    tag: "[ทดสอบลูกหนี้ #9]",
    bidder: { kind: "company", name: "ร้านศรีนครินทร์พานิชย์", phone: "089-650-2211" },
    kind: "opening",
    occurredOffset: -130,
    dueOffset: -95,
    openingAmount: "22000.00",
  },
];

async function pickActors() {
  const users = await prisma.user.findMany({
    select: { id: true, username: true, roles: { select: { role: true } } },
    orderBy: { createdAt: "asc" },
  });
  const has = (u: (typeof users)[number], role: string) => u.roles.some((r) => r.role === role);

  const checkerUser = users.find((u) => has(u, "checker"));
  if (!checkerUser) throw new Error("ไม่พบบัญชีผู้ตรวจสอบ (บทบาท checker)");

  const makerUser =
    users.find((u) => u.id !== checkerUser.id && has(u, "maker")) ??
    users.find((u) => has(u, "maker"));
  if (!makerUser || makerUser.id === checkerUser.id) {
    throw new Error("ต้องมีบัญชีผู้บันทึก (maker) และผู้ตรวจสอบ (checker) คนละคนกัน");
  }

  const approverUser = users.find((u) => u.id !== makerUser.id && u.id !== checkerUser.id && has(u, "approver")) ?? null;

  return { makerId: makerUser.id, checkerId: checkerUser.id, approverId: approverUser?.id ?? null };
}

async function main() {
  const { makerId, checkerId, approverId } = await pickActors();
  const today = bangkokDate(new Date());

  const existingSales = await prisma.auctionSale.findMany({
    where: { note: { contains: "[ทดสอบลูกหนี้ #" } },
    select: { note: true },
  });
  const existingTags = new Set(
    existingSales.map((s) => s.note?.match(/\[ทดสอบลูกหนี้ #\d+\]/)?.[0]).filter((t): t is string => Boolean(t)),
  );

  const cashAccount = await prisma.financialAccount.findFirst({
    where: { type: "cash", active: true },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const activeProducts = await prisma.auctionProduct.findMany({
    where: { status: "active" },
    select: { id: true },
    orderBy: { code: "asc" },
    take: 10,
  });

  let createdCount = 0;

  await prisma.$transaction(
    async (tx) => {
      const [maker, checker, approver] = await Promise.all([
        resolveActor(tx, makerId),
        resolveActor(tx, checkerId),
        approverId ? resolveActor(tx, approverId) : Promise.resolve(null),
      ]);

      let productIds = activeProducts.map((p) => p.id);
      if (productIds.length === 0) {
        const created = await auction.products.create(tx, maker, {
          name: "โคมไฟมงคลประมูล",
          location: "หน้าศาล",
          salePrice: "0.00",
        });
        productIds = [created.id];
      }

      let productIdx = 0;
      const nextProduct = () => productIds[productIdx++ % productIds.length];

      for (const scenario of SCENARIOS) {
        if (existingTags.has(scenario.tag)) {
          console.log(`ข้าม (มีแล้ว) ${scenario.tag} ${scenario.bidder.name}`);
          continue;
        }

        const existingParty = await tx.party.findFirst({
          where: { name: scenario.bidder.name, anonymizedAt: null },
          select: { id: true },
        });
        const bidderId =
          existingParty?.id ??
          (await party.create(tx, maker, {
            kind: scenario.bidder.kind,
            name: scenario.bidder.name,
            phone: scenario.bidder.phone,
          })).id;

        const occurredOn = shiftDay(today, scenario.occurredOffset);
        const dueOn = shiftDay(today, scenario.dueOffset);

        let saleId: string;
        if (scenario.kind === "opening") {
          const created = await auction.sales.createOpening(tx, maker, {
            bidderId,
            amount: scenario.openingAmount as string,
            asOf: occurredOn,
            dueOn,
            note: `${scenario.tag} ยอดยกมาจากรอบประมูลเดิม`,
          });
          saleId = created.id;
          await auction.sales.act(tx, maker, saleId, "submit");
          const reviewed = await auction.sales.act(tx, checker, saleId, "review");
          if (reviewed.status === "pending_approval") {
            if (!approver) throw new Error("ต้องมีบัญชีผู้อนุมัติ (approver) แยกจาก maker และ checker");
            await auction.sales.act(tx, approver, saleId, "approve");
          }
          await auction.sales.act(tx, maker, saleId, "post");
        } else {
          const created = await auction.sales.createDraft(tx, maker, {
            heldOn: occurredOn,
            bidderId,
          });
          saleId = created.id;
          await auction.sales.saveDraft(tx, maker, saleId, {
            dueOn,
            settlement: "installment",
            note: `${scenario.tag} บิลประมูลผ่อนชำระ`,
            items: (scenario.lines ?? []).map((line) => ({
              productId: nextProduct(),
              price: line.price,
              quantity: line.quantity,
            })),
          });
          await auction.sales.act(tx, maker, saleId, "submit");
          await auction.sales.act(tx, checker, saleId, "review");
        }

        if (scenario.partialCashPaid && cashAccount) {
          const pay = await auction.payments.createDraft(tx, maker, { saleId });
          await auction.payments.saveDraft(tx, maker, pay.id, {
            amount: scenario.partialCashPaid.amount,
            paidOn: shiftDay(today, scenario.partialCashPaid.paidOffset),
            method: "cash",
            financialAccountId: cashAccount.id,
            note: `${scenario.tag} รับชำระบางส่วน`,
          });
          await auction.payments.act(tx, maker, pay.id, "submit");
          await auction.payments.act(tx, checker, pay.id, "review");
        }

        if (scenario.followUp) {
          await auction.followUps.add(tx, maker, {
            saleId,
            assignee: scenario.followUp.assignee,
            ...(scenario.followUp.promisedOffset !== undefined
              ? { promisedOn: shiftDay(today, scenario.followUp.promisedOffset) }
              : {}),
            note: scenario.followUp.note,
          });
        }

        createdCount++;
        console.log(`เพิ่ม ${scenario.tag} ${scenario.bidder.name} (ครบกำหนด ${dueOn})`);
      }
    },
    { timeout: 60_000 },
  );

  console.log(`เพิ่มข้อมูลทดสอบลูกหนี้ประมูลสำเร็จ ${createdCount} รายการ`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
