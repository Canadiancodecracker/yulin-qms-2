/* ============================================================
   仓库 —— 库存计算与查询

   核心只有一个公式：

       可用量 = 入库量 − 已出库量 − 已预留量

   销售看到的永远是「可用量」。别人下过单的货被预留住，已发走的货
   被扣减掉，两种情况在销售那边都表现为「看不见了」，不需要额外做
   可见性过滤 —— 这是刻意的：靠一个公式保证的东西，比靠好几处
   界面判断保证的东西可靠得多。

   另一条铁律：任何数量变动都要在 StockMove 里留一条流水。
   StockLot 上的 qtyIn/qtyOut/qtyLock 只是为了查询快的冗余余额，
   真正的账在流水里 —— 对不上账时以流水为准。
   ============================================================ */

import 'server-only';
import { prisma } from './db';
import type { SessionUser } from './auth';
import type { MoveType } from './constants';
import { available, onHand } from './stock-calc';

/* 库存算术在 stock-calc.ts（纯函数、可单测），这里直接转出去 */
export * from './stock-calc';

/* ------------------------------------------------------------
   流水记账
   ------------------------------------------------------------ */
export interface MoveInput {
  stockLotId: string;
  type: MoveType;
  qty: number;
  balance: number;
  refType?: string | null;
  refCode?: string | null;
  note?: string | null;
}

/**
 * 写一条库存流水。
 *
 * actorName / actorRole 冗余存一份姓名和岗位：账号以后可能被停用甚至
 * 转岗，但三年后翻这本账时，必须还看得懂当时是谁、以什么身份做的。
 *
 * 接受 tx 参数，是为了让「改余额 + 记流水」在同一个事务里 ——
 * 两者必须同生共死，否则账就花了。
 */
export async function writeMove(
  tx: Pick<typeof prisma, 'stockMove'>,
  actor: SessionUser | null,
  m: MoveInput,
) {
  return tx.stockMove.create({
    data: {
      stockLotId: m.stockLotId,
      type: m.type,
      qty: m.qty,
      balance: m.balance,
      refType: m.refType ?? null,
      refCode: m.refCode ?? null,
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? '系统',
      actorRole: actor?.role ?? '系统',
      note: m.note ?? null,
    },
  });
}

/* ------------------------------------------------------------
   查询
   ------------------------------------------------------------ */
const lotInclude = {
  batch: {
    select: {
      code: true, prodDate: true, workshop: true, shift: true,
      targetGrade: true, finalGrade: true, quantityTon: true,
      coas: { select: { no: true }, take: 1, orderBy: { issuedAt: 'desc' as const } },
    },
  },
  inBy: { select: { name: true } },
} as const;

export type StockLotRow = Awaited<ReturnType<typeof listLots>>[number];

export async function listLots(where: Record<string, unknown> = {}, take = 500) {
  return prisma.stockLot.findMany({
    where,
    orderBy: [{ status: 'asc' }, { inAt: 'desc' }],
    take,
    include: lotInclude,
  });
}

/** 销售挑货看的清单：只有还挑得动的货才出现在这里 */
export async function listAvailableLots(grade?: string) {
  const lots = await prisma.stockLot.findMany({
    where: { status: '在库', ...(grade && grade !== '全部' ? { grade } : {}) },
    orderBy: [{ grade: 'asc' }, { inAt: 'asc' }],   // 同等级先进先出
    include: lotInclude,
  });
  return lots.filter((l) => available(l) > 0.0005);
}

export async function getLot(code: string) {
  return prisma.stockLot.findUnique({
    where: { code },
    include: {
      ...lotInclude,
      moves: { orderBy: { at: 'desc' }, take: 200 },
      lines: {
        include: { order: { include: { requestedBy: { select: { name: true } } } } },
        orderBy: { id: 'desc' },
      },
    },
  });
}

const orderInclude = {
  requestedBy: { select: { name: true, empNo: true } },
  shippedBy: { select: { name: true, empNo: true } },
  customer: { select: { code: true, name: true, shortName: true, requiredGrade: true } },
  lines: { include: { stockLot: { include: lotInclude } } },
} as const;

export type ShipmentRow = NonNullable<Awaited<ReturnType<typeof getOrder>>>;

export async function getOrder(code: string) {
  return prisma.shipmentOrder.findUnique({ where: { code }, include: orderInclude });
}

/**
 * 出库单列表。
 * 销售只看得到自己下的单（没有 stockAll 权限时按 requestedById 过滤）——
 * 业务员之间的客户和价格信息互相不该看见。
 */
export async function listOrders(opts: {
  mineOnly?: string;
  status?: string;
  take?: number;
} = {}) {
  const where: Record<string, unknown> = {};
  if (opts.mineOnly) where.requestedById = opts.mineOnly;
  if (opts.status && opts.status !== '全部') where.status = opts.status;
  return prisma.shipmentOrder.findMany({
    where,
    orderBy: { requestedAt: 'desc' },
    take: opts.take ?? 200,
    include: orderInclude,
  });
}

export function orderQty(o: { lines: { qty: number }[] }) {
  return Number(o.lines.reduce((a, b) => a + b.qty, 0).toFixed(3));
}

/* ------------------------------------------------------------
   汇总
   ------------------------------------------------------------ */
export async function stockSummary() {
  const lots = await prisma.stockLot.findMany({
    include: { batch: { select: { code: true } } },
  });

  const inStock = lots.filter((l) => l.status === '在库');
  const totalOnHand = inStock.reduce((a, l) => a + onHand(l), 0);
  const totalAvail = inStock.reduce((a, l) => a + available(l), 0);
  const totalLock = inStock.reduce((a, l) => a + l.qtyLock, 0);
  const totalOut = lots.reduce((a, l) => a + l.qtyOut, 0);

  /* 按等级分组 —— 销售最常问的就是「优级品还有多少」 */
  const byGrade = new Map<string, { onHand: number; avail: number; lots: number }>();
  for (const l of inStock) {
    const g = byGrade.get(l.grade) ?? { onHand: 0, avail: 0, lots: 0 };
    g.onHand += onHand(l);
    g.avail += available(l);
    g.lots += 1;
    byGrade.set(l.grade, g);
  }

  const [pending, shipped, frozen] = await Promise.all([
    prisma.shipmentOrder.count({ where: { status: '待出库' } }),
    prisma.shipmentOrder.count({ where: { status: '已出库' } }),
    prisma.stockLot.count({ where: { status: '冻结' } }),
  ]);

  return {
    lots: lots.length,
    inStockLots: inStock.length,
    totalOnHand: Number(totalOnHand.toFixed(3)),
    totalAvail: Number(totalAvail.toFixed(3)),
    totalLock: Number(totalLock.toFixed(3)),
    totalOut: Number(totalOut.toFixed(3)),
    byGrade: [...byGrade.entries()].map(([grade, v]) => ({ grade, ...v })),
    pendingOrders: pending,
    shippedOrders: shipped,
    frozenLots: frozen,
  };
}

/** 库存流水台账 —— 永久保存，只查不改 */
export async function listMoves(opts: { lotCode?: string; type?: string; take?: number } = {}) {
  const where: Record<string, unknown> = {};
  if (opts.lotCode) {
    const lot = await prisma.stockLot.findUnique({ where: { code: opts.lotCode }, select: { id: true } });
    where.stockLotId = lot?.id ?? '__none__';
  }
  if (opts.type && opts.type !== '全部') where.type = opts.type;
  return prisma.stockMove.findMany({
    where,
    orderBy: { at: 'desc' },
    take: opts.take ?? 300,
    include: { stockLot: { select: { code: true, grade: true, batch: { select: { code: true } } } } },
  });
}
