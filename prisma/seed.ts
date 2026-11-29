/* ============================================================
   种子数据
   - 规格矩阵严格来源于《双氰胺分析报告单》QES/JL-8.5.2-01/A
   - 13 个检验项目：基本项 1–9 / 选择项 10–13
   - 30 个演示批次，人为构造真实趋势（非纯随机）
   ============================================================ */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEMO_ACCOUNTS } from '../src/lib/constants';

const prisma = new PrismaClient();

const GRADES = ['电子级', '医药级', '优+级', '优级品', '一级品', '合格品'];
const PWD = '123456';
const PIN = '123456';

/* ---------- 确定性随机（保证每次 seed 结果一致） ---------- */
let seed = 20260817;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const rg = (a: number, b: number) => a + rnd() * (b - a);
const pad = (n: number, w: number) => String(n).padStart(w, '0');

/* ============================================================
   检验项目主数据
   ============================================================ */
const PARAMS = [
  { no: 1,  code: 'APPR', name: '外观',              nameEn: 'Appearance',    unit: '',    direction: 'text',  method: '目视法',                  instrument: '—',      durationH: 0.1,  roundDigits: 0, showDigits: 0, isBase: true,  isMust: true,  showOnCoa: true, inTrend: false },
  { no: 2,  code: 'DCDA', name: '双氰胺含量',         nameEn: 'DCDA Content',  unit: '%',   direction: 'ge',    method: '高氯酸非水滴定法',          instrument: 'DT-01',  durationH: 2.0,  roundDigits: 2, showDigits: 2, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 3,  code: 'LOD',  name: '加热减量',           nameEn: 'Loss on Drying',unit: '%',   direction: 'le',    method: '105℃恒重烘干失重法',       instrument: 'DRY-02', durationH: 4.0,  roundDigits: 2, showDigits: 3, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 4,  code: 'ASH',  name: '灰分含量',           nameEn: 'Ash Content',   unit: '%',   direction: 'le',    method: '800℃高温灼烧法',           instrument: 'MUF-01', durationH: 3.0,  roundDigits: 2, showDigits: 3, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 5,  code: 'CA',   name: '钙含量',             nameEn: 'Calcium',       unit: 'ppm', direction: 'le',    method: 'EDTA络合滴定法 / ICP-OES',  instrument: 'ICP-01', durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 6,  code: 'MEL',  name: '三聚氰胺',           nameEn: 'Melamine',      unit: 'ppm', direction: 'le',    method: '高效液相色谱法(HPLC)',      instrument: 'HPLC-01',durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: true,  isMust: false, showOnCoa: true, inTrend: true },
  { no: 7,  code: 'WHT',  name: '白度',               nameEn: 'Whiteness',     unit: '',    direction: 'ge',    method: '白度仪法',                 instrument: 'WB-01',  durationH: 0.05, roundDigits: 1, showDigits: 1, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 8,  code: 'MP',   name: '熔点',               nameEn: 'Melting Point', unit: '℃',  direction: 'range', method: '毛细管熔点仪法',            instrument: 'MP-01',  durationH: 0.2,  roundDigits: 1, showDigits: 1, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 9,  code: 'NTU',  name: '浊度',               nameEn: 'Turbidity',     unit: 'NTU', direction: 'le',    method: '浊度仪法(10%水溶液)',       instrument: 'TB-01',  durationH: 0.2,  roundDigits: 1, showDigits: 1, isBase: true,  isMust: true,  showOnCoa: true, inTrend: true },
  { no: 10, code: 'UREA', name: '尿素',               nameEn: 'Urea',          unit: 'ppm', direction: 'le',    method: '对二甲氨基苯甲醛分光光度法',  instrument: 'UV-01',  durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: false, isMust: false, showOnCoa: true, inTrend: true },
  { no: 11, code: 'THIO', name: '硫脲',               nameEn: 'Thiourea',      unit: 'ppm', direction: 'le',    method: '碘量法',                   instrument: '—',      durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: false, isMust: false, showOnCoa: true, inTrend: true },
  { no: 12, code: 'GUAN', name: '盐酸胍',             nameEn: 'Guanidine HCl', unit: 'ppm', direction: 'le',    method: '高效液相色谱法(HPLC)',      instrument: 'HPLC-01',durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: false, isMust: false, showOnCoa: true, inTrend: true },
  { no: 13, code: 'BLK',  name: '抽滤试验黑渣数量',    nameEn: 'Black Residue', unit: '个',  direction: 'le',    method: '抽滤目视计数法',            instrument: '—',      durationH: 0.5,  roundDigits: 0, showDigits: 0, isBase: false, isMust: false, showOnCoa: true, inTrend: true },
];

/* ============================================================
   规格矩阵 DCDA-SPEC-001 V1.0
   null 表示报告单上的 "/" —— 该等级不检测、不作要求
   ============================================================ */
type Cell = number | [number, number] | string | null;
const MATRIX: Record<string, Record<string, Cell>> = {
  //         电子级        医药级        优+级        优级品       一级品       合格品
  APPR: { 电子级: '白色结晶', 医药级: '白色结晶', '优+级': '白色结晶', 优级品: '白色结晶', 一级品: '白色结晶', 合格品: '白色结晶' },
  DCDA: { 电子级: 99.80, 医药级: 99.70, '优+级': 99.50, 优级品: 99.50, 一级品: 99.50, 合格品: 99.50 },
  LOD:  { 电子级: 0.15,  医药级: 0.20,  '优+级': 0.30,  优级品: 0.30,  一级品: 0.32,  合格品: 0.35 },
  ASH:  { 电子级: 0.02,  医药级: 0.02,  '优+级': 0.02,  优级品: 0.05,  一级品: 0.07,  合格品: 0.07 },
  CA:   { 电子级: 25,    医药级: 50,    '优+级': 150,   优级品: 200,   一级品: 220,   合格品: 250 },
  MEL:  { 电子级: null,  医药级: 100,   '优+级': 300,   优级品: 600,   一级品: 1000,  合格品: null },
  WHT:  { 电子级: 80,    医药级: 80,    '优+级': 80,    优级品: 80,    一级品: 78,    合格品: 78 },
  MP:   { 电子级: [209, 212], 医药级: [209, 212], '优+级': [209, 212], 优级品: [208, 212], 一级品: [208, 212], 合格品: [208, 212] },
  NTU:  { 电子级: 5,     医药级: 15,    '优+级': 100,   优级品: 100,   一级品: 170,   合格品: 170 },
  UREA: { 电子级: null,  医药级: null,  '优+级': null,  优级品: null,  一级品: null,  合格品: null },
  THIO: { 电子级: null,  医药级: null,  '优+级': null,  优级品: null,  一级品: null,  合格品: null },
  GUAN: { 电子级: null,  医药级: null,  '优+级': null,  优级品: null,  一级品: null,  合格品: null },
  BLK:  { 电子级: 2,     医药级: 5,     '优+级': null,  优级品: null,  一级品: null,  合格品: null },
};

/** 内部预警值默认规则（贵司暂未指定；可在规格管理中逐项修改）
 *  上限型：限值 × 0.80 ；下限型：限值 + 余量 ；区间型：内缩 0.5 */
const WARN_DELTA: Record<string, number> = { DCDA: 0.05, WHT: 1.5 };
function warnOf(code: string, cell: Cell, direction: string) {
  if (cell === null || typeof cell === 'string') return { warnLow: null, warnHigh: null };
  if (direction === 'le') return { warnLow: null, warnHigh: Number((Number(cell) * 0.8).toFixed(4)) };
  if (direction === 'ge') return { warnLow: Number((Number(cell) + (WARN_DELTA[code] ?? 0)).toFixed(4)), warnHigh: null };
  const [lo, hi] = cell as [number, number];
  return { warnLow: lo + 0.5, warnHigh: hi - 0.5 };
}

/* ============================================================
   用户
   ============================================================ */
/* 演示账号名单在 src/lib/constants.ts 的 DEMO_ACCOUNTS 里 ——
   登录页也读同一份，改一处两边同时生效，不会再出现
   "种子建了账号但登录页没显示" 这种事。 */
const USERS = DEMO_ACCOUNTS.map(({ group, ...u }) => u);

const CUSTOMERS = [
  { code: 'C001', name: '华东制药股份有限公司', shortName: '华东制药', requiredGrade: '医药级', specVersion: 'CS-C001 V2.1',
    limits: { DCDA: ['ge', 99.70], CA: ['le', 200], MEL: ['le', 500], LOD: ['le', 0.20], ASH: ['le', 0.02], NTU: ['le', 20] } },
  { code: 'C002', name: '苏州电子材料有限公司', shortName: '苏州电材', requiredGrade: '电子级', specVersion: 'CS-C002 V1.4',
    limits: { DCDA: ['ge', 99.80], CA: ['le', 25], NTU: ['le', 5], BLK: ['le', 2], ASH: ['le', 0.02] } },
  { code: 'C003', name: '山东农化集团', shortName: '山东农化', requiredGrade: '优级品', specVersion: 'CS-C003 V3.0',
    limits: { DCDA: ['ge', 99.50], CA: ['le', 220], MEL: ['le', 800], LOD: ['le', 0.32] } },
  { code: 'C004', name: '德国 ChemAlz GmbH', shortName: 'ChemAlz', requiredGrade: '医药级', specVersion: 'CS-C004 V1.2',
    limits: { DCDA: ['ge', 99.70], CA: ['le', 150], MEL: ['le', 300], UREA: ['le', 300], THIO: ['le', 100] } },
] as const;

/* ---------- 30 个批次的目标等级 ---------- */
const TARGETS = [
  '电子级','电子级','电子级','电子级','电子级',
  '医药级','医药级','医药级','医药级','医药级','医药级','医药级','医药级','医药级',
  '优+级','优+级','优+级','优+级','优+级','优+级','优+级','优+级','优+级',
  '优+级',   // 24 → 白度偏低，实际落一级品（降级演示）
  '一级品',  // 25 → 加热减量偏高，实际落合格品（降级演示）
  '优+级',   // 26
  '医药级',  // 27 → 三聚氰胺 520，实际落优级品（降级演示，非 OOS）
  '优+级',   // 28 → 待审核
  '优+级',   // 29 → 双氰胺 99.42，真 OOS
  '医药级',  // 30 → 检验中（无结果，供演示录入）
];

const SHIFTS = ['早', '中', '夜'];
const WORKSHOPS = ['一车间', '二车间'];
const LINES = ['1#线', '2#线'];
const TEAMS = ['甲班', '乙班', '丙班'];

function dayOffset(d: number) {
  const base = new Date('2026-07-10T00:00:00Z');
  return new Date(base.getTime() + d * 86400000);
}

/** 检验方案：基本项 1–9 默认勾选；选择项按目标等级与客户要求勾选 */
function makePlan(targetGrade: string, i: number): Record<string, boolean> {
  const plan: Record<string, boolean> = {};
  for (const p of PARAMS) plan[p.code] = p.isBase;
  if (targetGrade === '电子级' || targetGrade === '医药级') plan.BLK = true; // 黑渣：仅这两级有规格
  if (targetGrade === '电子级') plan.MEL = false;                            // 电子级规格中三聚氰胺为 "/"
  if (i % 7 === 0) plan.UREA = true;
  if (i % 11 === 0) { plan.THIO = true; plan.GUAN = true; }
  return plan;
}

async function main() {
  console.log('▸ 清理旧数据 ...');
  await prisma.$transaction([
    prisma.oOSStep.deleteMany(), prisma.oOS.deleteMany(),
    prisma.cOA.deleteMany(), prisma.cOATemplate.deleteMany(),
    prisma.workflowEvent.deleteMany(), prisma.testResult.deleteMany(),
    prisma.testPlanItem.deleteMany(), prisma.sample.deleteMany(),
    prisma.batch.deleteMany(),
    prisma.specification.deleteMany(), prisma.specificationVersion.deleteMany(),
    prisma.testParameter.deleteMany(), prisma.productGrade.deleteMany(), prisma.product.deleteMany(),
    prisma.customerSpecLimit.deleteMany(), prisma.customer.deleteMany(),
    prisma.stockMove.deleteMany(), prisma.shipmentLine.deleteMany(),
    prisma.shipmentOrder.deleteMany(), prisma.stockLot.deleteMany(),
    prisma.rawResult.deleteMany(), prisma.rawLot.deleteMany(),
    prisma.rawParam.deleteMany(), prisma.rawMaterial.deleteMany(),
    prisma.auditLog.deleteMany(), prisma.notification.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  console.log('▸ 用户 ...');
  const passwordHash = await bcrypt.hash(PWD, 10);
  const pinHash = await bcrypt.hash(PIN, 10);
  const users: Record<string, { id: string; name: string }> = {};
  for (const u of USERS) {
    const row = await prisma.user.create({
      data: {
        ...u, passwordHash, pinHash,
        /* 演示数据：口令视为刚设置过，账号管理页不误报「超期」 */
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        createdByName: '系统初始化',
      },
    });
    users[u.loginName] = { id: row.id, name: row.name };
  }
  const analyst = users['analyst'], analyst2 = users['analyst2'];
  const supervisor = users['supervisor'], manager = users['qamanager'];

  console.log('▸ 产品 / 等级 / 检验项目 ...');
  const product = await prisma.product.create({
    data: { code: 'DCDA', name: '双氰胺', nameEn: 'Dicyandiamide' },
  });
  for (let i = 0; i < GRADES.length; i++)
    await prisma.productGrade.create({ data: { productId: product.id, name: GRADES[i], rank: i + 1 } });
  for (const p of PARAMS)
    await prisma.testParameter.create({ data: { ...p, productId: product.id } });

  console.log('▸ 规格矩阵（来源 QES/JL-8.5.2-01/A）...');
  const specVersion = await prisma.specificationVersion.create({
    data: {
      code: 'DCDA-SPEC-001', version: 'V1.0', productId: product.id,
      effectiveFrom: new Date('2026-01-01'), effectiveTo: new Date('2027-12-31'),
      approvedBy: '王秀英', approvedAt: new Date('2025-12-20'),
      status: '现行有效', sourceForm: 'QES/JL-8.5.2-01/A',
    },
  });
  // 一条已归档的历史版本，用于演示版本管理
  await prisma.specificationVersion.create({
    data: {
      code: 'DCDA-PH-001', version: 'V1.0', productId: product.id,
      effectiveFrom: new Date('2025-01-01'), effectiveTo: new Date('2025-12-31'),
      approvedBy: '王秀英', approvedAt: new Date('2024-12-15'), status: '已失效',
    },
  });

  for (const p of PARAMS) {
    for (const g of GRADES) {
      const cell = MATRIX[p.code][g];
      const notTested = cell === null;
      let limitLow: number | null = null, limitHigh: number | null = null, textValue: string | null = null;
      if (!notTested) {
        if (typeof cell === 'string') textValue = cell;
        else if (Array.isArray(cell)) { limitLow = cell[0]; limitHigh = cell[1]; }
        else if (p.direction === 'ge') limitLow = cell as number;
        else limitHigh = cell as number;
      }
      const w = warnOf(p.code, cell, p.direction);
      await prisma.specification.create({
        data: {
          versionId: specVersion.id, gradeName: g, paramCode: p.code,
          limitLow, limitHigh, textValue, notTested,
          warnLow: w.warnLow, warnHigh: w.warnHigh,
          isCritical: ['DCDA', 'CA', 'MEL'].includes(p.code),
        },
      });
    }
  }

  console.log('▸ 客户与客户专用规格 ...');
  for (const c of CUSTOMERS) {
    const row = await prisma.customer.create({
      data: { code: c.code, name: c.name, shortName: c.shortName,
        requiredGrade: c.requiredGrade, specVersion: c.specVersion },
    });
    for (const [code, def] of Object.entries(c.limits)) {
      const [dir, val] = def as [string, number];
      await prisma.customerSpecLimit.create({
        data: { customerId: row.id, paramCode: code,
          limitLow: dir === 'ge' ? val : null, limitHigh: dir === 'le' ? val : null },
      });
    }
  }

  console.log('▸ COA 模板 ...');
  for (const t of [
    { name: '标准COA', description: '通用模板，显示全部已检项目', paramCodes: '' },
    { name: '医药客户COA', description: '医药级客户专用', paramCodes: 'APPR,DCDA,LOD,ASH,CA,MEL,WHT,MP,NTU' },
    { name: '工业客户COA', description: '工业级简化模板', paramCodes: 'APPR,DCDA,LOD,ASH,MP' },
    { name: '电子级客户COA', description: '电子级专用，含抽滤黑渣与浊度', paramCodes: 'APPR,DCDA,LOD,ASH,CA,WHT,MP,NTU,BLK' },
  ]) await prisma.cOATemplate.create({ data: t });

  console.log('▸ 30 个演示批次与检测结果 ...');
  let coaSeq = 238, oosSeq = 0;

  for (let i = 1; i <= 30; i++) {
    const target = TARGETS[i - 1];
    const shift = SHIFTS[(i - 1) % 3];
    const prodDate = dayOffset(Math.floor((i - 1) * 1.3));
    const dateStr = prodDate.toISOString().slice(0, 10);
    const analystRow = i % 2 ? analyst : analyst2;
    const sampleTime = shift === '早' ? '09:20' : shift === '中' ? '16:40' : '23:30';

    let status = '已放行';
    if (i === 30) status = '检验中';
    else if (i === 29) status = 'OOS';
    else if (i === 28) status = '待审核';
    else if (i >= 25 && i <= 27) status = '待放行';

    const batch = await prisma.batch.create({
      data: {
        code: `NX-2026-S1-P${pad(i, 3)}`, productId: product.id, targetGrade: target,
        workshop: WORKSHOPS[(i - 1) % 2], line: LINES[(i - 1) % 2], shift, team: TEAMS[(i - 1) % 3],
        quantityTon: Number(rg(18, 26).toFixed(1)), prodDate,
        materialLot: `MTR-2026-${pad(100 + i, 3)}`, interLot: `INT-2026-${pad(200 + i, 3)}`,
        subLotCount: 2 + ((i - 1) % 3), specVersionId: specVersion.id, status,
      },
    });

    const plan = makePlan(target, i);
    for (const p of PARAMS)
      await prisma.testPlanItem.create({ data: { batchId: batch.id, paramCode: p.code, selected: plan[p.code] } });

    const sampleCode = `DCDA-${dateStr.slice(2).replace(/-/g, '')}-${pad(((i - 1) % 3) + 1, 3)}`;
    const retainExpire = new Date(prodDate); retainExpire.setFullYear(retainExpire.getFullYear() + 2);
    await prisma.sample.create({
      data: { code: sampleCode, batchId: batch.id, type: '待检样', sampledAt: prodDate,
        samplePoint: '包装线出料口', samplerId: analystRow.id, quantity: '500 g', status: '已取样' },
    });
    await prisma.sample.create({
      data: { code: `${sampleCode}-R`, batchId: batch.id, type: '留样', sampledAt: prodDate,
        samplePoint: '包装线出料口', samplerId: analystRow.id, quantity: '300 g', status: '已取样',
        retainPosition: `留样室 A-${pad(((i - 1) % 12) + 1, 2)}`, retainQty: '300 g',
        retainExpireAt: retainExpire, retainStatus: '在库' },
    });

    /* ---------- 构造检测数值（带真实趋势） ---------- */
    let ca: number;
    if (i <= 5) ca = rg(9, 22);
    else if (i <= 14) ca = rg(27, 47);
    else if (i <= 20) ca = rg(55, 118);
    else ca = 58 + (i - 21) * 13.2 + rg(-6, 6);           // 最近 10 批阶梯上升 → 触发 SPC 判异

    let mel: number;
    if (i <= 5) mel = rg(30, 80);
    else if (i <= 14) mel = rg(38, 94);
    else if (i <= 25) mel = rg(130, 285);
    else mel = 235 - (i - 26) * 13 + rg(-7, 7);            // 最近 5 批轻微下降

    let dcda = i <= 5 ? rg(99.82, 99.93) : i <= 14 ? rg(99.71, 99.89) : rg(99.58, 99.86);
    let lod = i <= 5 ? rg(0.030, 0.125) : i <= 14 ? rg(0.040, 0.185) : rg(0.060, 0.275);
    const ash = i <= 14 ? rg(0.004, 0.018) : rg(0.005, 0.019);
    let wht = rg(80.6, 91.5);
    const mp = rg(209.2, 211.6);
    let ntu = i <= 5 ? rg(1.2, 4.3) : i <= 14 ? rg(4, 13) : rg(18, 88);
    if (shift === '夜') { ntu *= 1.42; wht -= 1.1; }       // 夜班浊度偏高 → 班次对比可发现
    if (i <= 5) ntu = Math.min(ntu, 4.4);
    else if (i <= 14) ntu = Math.min(ntu, 13.5);
    else ntu = Math.min(ntu, 92);

    const values: Record<string, number | string> = {
      APPR: '白色结晶',
      DCDA: Number(dcda.toFixed(3)), LOD: Number(lod.toFixed(3)), ASH: Number(ash.toFixed(3)),
      CA: Math.round(ca), MEL: Math.round(mel), WHT: Number(wht.toFixed(1)),
      MP: Number(mp.toFixed(1)), NTU: Number(ntu.toFixed(1)),
      UREA: Math.round(rg(60, 280)), THIO: Math.round(rg(10, 90)), GUAN: Math.round(rg(20, 140)),
      BLK: i <= 5 ? Math.round(rg(0, 2)) : Math.round(rg(0, 5)),
    };
    if (i === 24) values.WHT = 78.6;                                   // → 降为一级品
    if (i === 25) { values.LOD = 0.334; values.WHT = 79.2; }           // → 降为合格品
    if (i === 27) {                                                    // 降级演示：非 OOS
      values.MEL = 520; values.CA = 138; values.DCDA = 99.71;
      values.LOD = 0.182; values.ASH = 0.014; values.WHT = 82.4; values.NTU = 46.0;
    }
    if (i === 29) {                                                    // 真 OOS 演示
      values.DCDA = 99.42; values.CA = 185; values.MEL = 181; values.LOD = 0.245;
    }

    if (i !== 30) {
      for (const p of PARAMS) {
        if (!plan[p.code]) continue;
        const v = values[p.code];
        await prisma.testResult.create({
          data: {
            batchId: batch.id, paramCode: p.code,
            rawValue: typeof v === 'number' ? v : null,
            textValue: typeof v === 'string' ? v : null,
            roundedValue: typeof v === 'number' ? Number(v.toFixed(p.roundDigits)) : null,
            round: 1, resultType: '首检', isReportable: true,
            analystId: analystRow.id, testedAt: prodDate,
            instrument: p.instrument, method: p.method, durationH: p.durationH,
          },
        });
      }
    }

    /* ---------- 流转事件与审计 ---------- */
    const at = (h: string) => new Date(`${dateStr}T${h}:00Z`);
    const audit = (actor: { id: string; name: string }, role: string, action: string,
                   oldV: string, newV: string, reason = '', signed = true, atTime = at('11:42')) =>
      prisma.auditLog.create({
        data: { at: atTime, actorId: actor.id, actorName: actor.name, actorRole: role,
          action, targetType: '批次', targetRef: batch.code, oldValue: oldV, newValue: newV,
          reason, signed, ip: '192.168.10.' + (20 + (i % 40)), device: '实验室终端 PC-QC-0' + ((i % 6) + 1) },
      });

    if (['已放行', '待放行', '待审核', 'OOS'].includes(status)) {
      const t = shift === '早' ? '11:42' : shift === '中' ? '19:05' : '03:20';
      await prisma.batch.update({
        where: { id: batch.id },
        data: { submittedById: analystRow.id, submittedAt: at(t) },
      });
      await prisma.workflowEvent.create({
        data: { batchId: batch.id, action: '提交审核', fromStatus: '检验中', toStatus: status === 'OOS' ? 'OOS' : '待审核',
          actorId: analystRow.id, signed: true, createdAt: at(t) },
      });
      await audit(analystRow, '化验员', '提交审核', '草稿', status === 'OOS' ? 'OOS' : '待审核', '', true, at(t));
    }
    if (['已放行', '待放行'].includes(status)) {
      await prisma.batch.update({ where: { id: batch.id }, data: { reviewedById: supervisor.id, reviewedAt: at('13:26') } });
      await prisma.workflowEvent.create({
        data: { batchId: batch.id, action: '审核通过', fromStatus: '待审核', toStatus: '待放行',
          actorId: supervisor.id, signed: true, createdAt: at('13:26') },
      });
      await audit(supervisor, '化验室主任', '审核通过', '待审核', '待放行', '', true, at('13:26'));
    }
    if (status === '已放行') {
      await prisma.batch.update({
        where: { id: batch.id },
        data: { releasedById: manager.id, releasedAt: at('15:08'), finalGrade: null },
      });
      await prisma.workflowEvent.create({
        data: { batchId: batch.id, action: '批准放行', fromStatus: '待放行', toStatus: '已放行',
          actorId: manager.id, signed: true, createdAt: at('15:08') },
      });
      await audit(manager, 'QC&QA经理', '批准放行', '待放行', '已放行', '', true, at('15:08'));

      coaSeq++;
      const retest = new Date(prodDate); retest.setFullYear(retest.getFullYear() + 2);
      await prisma.cOA.create({
        data: { no: `COA-DCDA-2026-${pad(coaSeq, 6)}`, batchId: batch.id, grade: target,
          templateName: '标准COA', issuedAt: at('15:08'), approvedById: manager.id, retestDate: retest },
      });
      await prisma.auditLog.create({
        data: { at: at('15:09'), actorName: '系统', actorRole: '系统', action: '生成COA',
          targetType: 'COA', targetRef: `COA-DCDA-2026-${pad(coaSeq, 6)}`,
          oldValue: '—', newValue: batch.code, reason: '放行后自动生成' },
      });
    }

    /* ---------- OOS 演示（批次 29） ---------- */
    if (i === 29) {
      oosSeq++;
      const oos = await prisma.oOS.create({
        data: {
          no: `OOS-DCDA-2026-${pad(oosSeq, 3)}`, batchId: batch.id, paramCode: 'DCDA',
          paramName: '双氰胺含量', specText: '≥99.50%（合格品，最低标准）',
          originalValue: 99.42, unit: '%', foundAt: at('11:20'),
          status: '调查中', phase: '实验室调查', ownerId: supervisor.id,
        },
      });
      const steps = [
        ['11:20', analystRow.name, '系统自动触发 OOS', '检测值 99.42% 低于合格品最低标准 99.50%'],
        ['11:35', supervisor.name, '启动 OOS 调查', '指派调查负责人：李建国'],
        ['13:10', supervisor.name, '实验室调查', '核查滴定管校准记录、标准液有效期与原始记录计算过程，未发现实验室差错'],
        ['14:00', manager.name, '批准复检', '同意对原留样进行双平行复检'],
      ];
      for (const [h, who, action, note] of steps)
        await prisma.oOSStep.create({ data: { oosId: oos.id, at: at(h), actorName: who, action, note } });

      // 复检结果作为第 2 轮追加；首检 99.42 完整保留、未被覆盖
      await prisma.testResult.create({
        data: {
          batchId: batch.id, paramCode: 'DCDA', rawValue: 99.58, roundedValue: 99.58,
          round: 2, resultType: '复检', isReportable: false,
          analystId: analyst2.id, testedAt: at('16:20'), instrument: 'DT-01',
          method: '高氯酸非水滴定法', durationH: 2, note: 'OOS 复检（原留样双平行）', oosNo: oos.no,
        },
      });
      await prisma.testResult.updateMany({
        where: { batchId: batch.id, paramCode: 'DCDA', round: 1 }, data: { oosNo: oos.no },
      });
      await prisma.auditLog.create({
        data: { at: at('11:20'), actorName: '系统', actorRole: '系统', action: '触发OOS',
          targetType: 'OOS', targetRef: oos.no, oldValue: '—', newValue: '99.42',
          reason: '检测值低于合格品最低标准 99.50' },
      });
      await prisma.auditLog.create({
        data: { at: at('16:20'), actorId: analyst2.id, actorName: analyst2.name, actorRole: '化验员',
          action: '录入复检结果', targetType: '检测结果', targetRef: `${batch.code} / 双氰胺含量`,
          oldValue: '99.42（首检，保留）', newValue: '99.58（第2轮·复检）',
          reason: '首检原始值完整保留，未被覆盖', signed: true },
      });
    }
  }

  /* ---------- 演示：退回与数据更正记录 ---------- */
  console.log('▸ 演示审计记录 ...');
  const b16 = await prisma.batch.findUnique({ where: { code: 'NX-2026-S1-P016' } });
  if (b16) {
    await prisma.auditLog.create({
      data: { at: new Date('2026-07-30T10:12:00Z'), actorId: supervisor.id, actorName: supervisor.name,
        actorRole: '化验室主任', action: '退回修改', targetType: '批次', targetRef: b16.code,
        oldValue: '待审核', newValue: '已退回', reason: '钙含量与平行样偏差过大，要求复测' },
    });
    await prisma.auditLog.create({
      data: { at: new Date('2026-07-30T14:40:00Z'), actorId: analyst.id, actorName: analyst.name,
        actorRole: '化验员', action: '重新提交', targetType: '批次', targetRef: b16.code,
        oldValue: '已退回', newValue: '待审核', reason: '已复测确认', signed: true },
    });
  }

  /* ============================================================
     原料：石灰氮（本厂自制，按批号） / 二氧化碳气体（按班次）
     ============================================================ */
  console.log('▸ 原料与原料检验标准 ...');

  const RAW_MATERIALS = [
    {
      code: 'CACN2', name: '石灰氮', nameEn: 'Calcium Cyanamide',
      kind: '固体原料', unit: '吨', icon: 'rock', lotBy: '批号', order: 1,
      note: '本厂自制，双氰胺生产的主原料',
      params: [
        { code: 'AN', name: '有效氮', unit: '%', method: '蒸馏滴定法', instrument: 'YL-DW-01',
          direction: 'ge', limitLow: 22, limitHigh: null, warnLow: 22.5, warnHigh: null,
          roundDigits: 1, showDigits: 1, note: null, icon: 'nitrogen', order: 1 },
        { code: 'FC', name: '游离电石', unit: '%', method: '气量法（乙炔发生）', instrument: 'YL-QL-02',
          direction: 'le', limitLow: null, limitHigh: 0.3, warnLow: null, warnHigh: 0.25,
          roundDigits: 2, showDigits: 2, note: '偏高会在水解工序剧烈放热', icon: 'carbide', order: 2 },
        { code: 'SR', name: '筛余物', unit: '%', method: '筛分法', instrument: 'YL-SF-03',
          direction: 'le', limitLow: null, limitHigh: 5, warnLow: null, warnHigh: 4,
          roundDigits: 1, showDigits: 1, note: '80 目标准筛', icon: 'sieve', order: 3 },
      ],
    },
    {
      code: 'CO2', name: '二氧化碳气体', nameEn: 'Carbon Dioxide',
      kind: '气体', unit: 'm³', icon: 'gas', lotBy: '班次', order: 2,
      note: '本厂自制管道气，按班次监测',
      params: [
        { code: 'PUR', name: '二氧化碳纯度', unit: '%', method: '气相色谱法', instrument: 'YL-GC-05',
          direction: 'ge', limitLow: 99, limitHigh: null, warnLow: 99.3, warnHigh: null,
          roundDigits: 1, showDigits: 1, note: '常压、室温条件下测定', icon: 'gas', order: 1 },
      ],
    },
  ] as const;

  const rawMats: Record<string, { id: string; params: Record<string, string> }> = {};
  for (const m of RAW_MATERIALS) {
    const { params, ...rest } = m;
    const row = await prisma.rawMaterial.create({ data: { ...rest } });
    const pm: Record<string, string> = {};
    for (const p of params) {
      const pr = await prisma.rawParam.create({ data: { ...p, materialId: row.id } });
      pm[p.code] = pr.id;
    }
    rawMats[m.code] = { id: row.id, params: pm };
  }

  console.log('▸ 原料检测记录（演示数据）...');
  const day = (n: number) => {
    const d = new Date('2026-08-31T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - n);
    return d;
  };
  const two = (n: number) => String(n).padStart(2, '0');

  /* 石灰氮：11 个批号，含 1 个游离电石超标（走让步使用）、1 个待审核、1 个正在检 */
  const SHD: { back: number; seq: number; an: number | null; fc: number | null; sr: number | null;
               status: string; disp?: string; note?: string }[] = [
    { back: 12, seq: 1, an: 23.4, fc: 0.18, sr: 3.2, status: '合格', disp: '准用' },
    { back: 11, seq: 1, an: 23.1, fc: 0.21, sr: 3.6, status: '合格', disp: '准用' },
    { back: 10, seq: 1, an: 22.8, fc: 0.19, sr: 4.1, status: '合格', disp: '准用' },
    { back: 9,  seq: 1, an: 23.6, fc: 0.16, sr: 2.9, status: '合格', disp: '准用' },
    { back: 8,  seq: 1, an: 22.6, fc: 0.27, sr: 4.4, status: '合格', disp: '准用' },
    { back: 7,  seq: 1, an: 23.2, fc: 0.22, sr: 3.4, status: '合格', disp: '准用' },
    { back: 6,  seq: 1, an: 21.8, fc: 0.24, sr: 3.8, status: '不合格', disp: '退库处理',
      note: '有效氮 21.8%，低于 22% 下限。经查为电石炉配料波动，本批退回原料工段重新处理。' },
    { back: 5,  seq: 1, an: 23.0, fc: 0.34, sr: 3.5, status: '不合格', disp: '让步使用',
      note: '游离电石 0.34%，超 0.3% 上限。批准掺用比例不超过 30%，限用于一级品生产，水解工序需减缓加料速度并加强温度监控。' },
    { back: 4,  seq: 1, an: 23.5, fc: 0.17, sr: 3.1, status: '合格', disp: '准用' },
    { back: 3,  seq: 1, an: 22.9, fc: 0.20, sr: 3.9, status: '合格', disp: '准用' },
    { back: 2,  seq: 1, an: 23.3, fc: 0.19, sr: 3.3, status: '待审核' },
    { back: 1,  seq: 1, an: 23.1, fc: 0.23, sr: null, status: '检验中' },
    { back: 0,  seq: 1, an: null, fc: null, sr: null, status: '待检验' },
  ];

  const jd = (dir: string, v: number | null, lo: number | null, hi: number | null,
              wlo: number | null, whi: number | null, dg: number) => {
    if (v === null) return { verdict: '待检', rounded: null as number | null };
    const rv = Number(v.toFixed(dg));
    if (dir === 'ge') {
      if (rv < (lo ?? 0)) return { verdict: '超标', rounded: rv };
      if (wlo !== null && rv < wlo) return { verdict: '预警', rounded: rv };
      return { verdict: '合格', rounded: rv };
    }
    if (rv > (hi ?? 0)) return { verdict: '超标', rounded: rv };
    if (whi !== null && rv > whi) return { verdict: '预警', rounded: rv };
    return { verdict: '合格', rounded: rv };
  };

  const SHD_P = RAW_MATERIALS[0].params;
  for (const r of SHD) {
    const d = day(r.back);
    const ymd = d.toISOString().slice(0, 10);
    const code = `SHD-${ymd.replace(/-/g, '')}-${two(r.seq)}`;
    const finished = ['合格', '不合格'].includes(r.status);
    const lot = await prisma.rawLot.create({
      data: {
        code, materialId: rawMats.CACN2.id, lotNo: `SHD-${ymd.replace(/-/g, '')}-${two(r.seq)}`,
        prodDate: d, workshop: '一车间 电石炉工段', qty: 28 + (r.back % 5) * 1.5,
        status: r.status,
        enteredById: r.status === '待检验' ? null : analyst.id,
        enteredAt: r.status === '待检验' ? null : d,
        reviewedById: finished ? supervisor.id : null,
        reviewedAt: finished ? d : null,
        verdict: finished ? r.status : null,
        disposition: r.disp ?? null,
        reviewNote: r.note ?? null,
      },
    });
    for (const [code2, val] of [['AN', r.an], ['FC', r.fc], ['SR', r.sr]] as const) {
      if (val === null) continue;
      const p = SHD_P.find((x) => x.code === code2)!;
      const j = jd(p.direction, val, p.limitLow, p.limitHigh, p.warnLow, p.warnHigh, p.roundDigits);
      await prisma.rawResult.create({
        data: {
          lotId: lot.id, paramId: rawMats.CACN2.params[code2], value: val,
          rounded: j.rounded, verdict: j.verdict, round: 1, isReportable: true,
          analystId: analyst.id, testedAt: d,
        },
      });
    }
  }

  /* 二氧化碳：近 7 天每天三班，含 1 次纯度预警、1 次超标 */
  const CO2_P = RAW_MATERIALS[1].params[0];
  const PUR_SERIES: (number | null)[] = [
    99.6, 99.5, 99.4, 99.7, 99.5, 99.6, 99.3, 99.5, 99.4,
    99.2, 99.6, 99.5, 98.8, 99.4, 99.5, 99.6, 99.5, 99.7,
    99.4, 99.5, null,
  ];
  let k = 0;
  for (let back = 6; back >= 0; back--) {
    for (const shift of ['早', '中', '夜'] as const) {
      const v = PUR_SERIES[k++] ?? null;
      const d = day(back);
      const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
      const j = jd('ge', v, CO2_P.limitLow, null, CO2_P.warnLow, null, CO2_P.roundDigits);
      const status = v === null ? '待检验' : j.verdict === '超标' ? '不合格' : '合格';
      const lot = await prisma.rawLot.create({
        data: {
          code: `CO2-${ymd}-${shift}`, materialId: rawMats.CO2.id,
          lotNo: `${d.toISOString().slice(0, 10)} ${shift}班`,
          prodDate: d, shift, workshop: '二车间 制气工段', qty: 4200 + k * 30,
          status,
          enteredById: v === null ? null : analyst2.id,
          enteredAt: v === null ? null : d,
          reviewedById: v === null ? null : supervisor.id,
          reviewedAt: v === null ? null : d,
          verdict: v === null ? null : status,
          disposition: v === null ? null : j.verdict === '超标' ? '退库处理' : '准用',
          reviewNote: j.verdict === '超标'
            ? '纯度 98.8%，低于 99% 下限。经查为制气工段吸收塔液位异常，该时段气体已切出，不得用于生产。'
            : null,
        },
      });
      if (v !== null)
        await prisma.rawResult.create({
          data: {
            lotId: lot.id, paramId: rawMats.CO2.params.PUR, value: v,
            rounded: j.rounded, verdict: j.verdict, round: 1, isReportable: true,
            analystId: analyst2.id, testedAt: d,
          },
        });
    }
  }

  /* ============================================================
     仓库：已放行批次自动入库 + 几张出库单
     ============================================================ */
  console.log('▸ 仓库入库与出库单 ...');

  const salesA = users['sales'], salesB = users['sales2'];
  const whA = users['wh'], whB = users['wh2'];

  const releasedBatches = await prisma.batch.findMany({
    where: { status: '已放行' },
    orderBy: { prodDate: 'asc' },
    include: { coas: { select: { no: true }, take: 1 } },
  });

  const AREAS = ['A区-01垛', 'A区-02垛', 'B区-01垛', 'B区-02垛', 'C区-01垛'];
  const stockByBatch: Record<string, { id: string; code: string; qty: number; grade: string }> = {};

  for (let i = 0; i < releasedBatches.length; i++) {
    const b = releasedBatches[i];
    const code = `WH-2026-${pad(i + 1, 4)}`;
    const lot = await prisma.stockLot.create({
      data: {
        code, batchId: b.id, grade: b.finalGrade ?? b.targetGrade,
        qtyIn: b.quantityTon, status: '在库',
        location: AREAS[i % AREAS.length],
        inById: manager.id, inAt: b.releasedAt ?? b.prodDate,
        remark: `批次 ${b.code} 放行后自动入库`,
      },
    });
    await prisma.stockMove.create({
      data: {
        stockLotId: lot.id, type: '入库', qty: b.quantityTon, balance: b.quantityTon,
        refType: '批次', refCode: b.code,
        actorId: manager.id, actorName: manager.name, actorRole: 'QC&QA经理',
        at: b.releasedAt ?? b.prodDate,
        note: `${b.finalGrade ?? b.targetGrade} · 放行自动入库`,
      },
    });
    stockByBatch[b.code] = { id: lot.id, code, qty: b.quantityTon, grade: b.finalGrade ?? b.targetGrade };
  }

  const allLots = Object.values(stockByBatch);

  /** 建一张出库单：预留 → 可选发货 */
  async function makeOrder(opts: {
    seq: number; day: number; customerCode: string; customerName: string;
    salesman: { id: string; name: string }; picks: { code: string; qty: number }[];
    ship?: { by: { id: string; name: string }; vehicle: string; driver: string };
    note?: string;
  }) {
    const d = new Date('2026-08-31T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - opts.day);
    const cust = await prisma.customer.findUnique({ where: { code: opts.customerCode } });
    const code = `OUT-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${pad(opts.seq, 2)}`;

    const order = await prisma.shipmentOrder.create({
      data: {
        code, customerId: cust?.id ?? null, customerName: opts.customerName,
        status: opts.ship ? '已出库' : '待出库',
        requestedById: opts.salesman.id, requestedAt: d,
        shippedById: opts.ship ? opts.ship.by.id : null,
        shippedAt: opts.ship ? d : null,
        vehicleNo: opts.ship?.vehicle ?? null, driver: opts.ship?.driver ?? null,
        note: opts.note ?? null,
      },
    });

    for (const p of opts.picks) {
      const lot = await prisma.stockLot.findUnique({ where: { code: p.code } });
      if (!lot) continue;
      await prisma.shipmentLine.create({
        data: { orderId: order.id, stockLotId: lot.id, qty: p.qty },
      });
      /* 预留流水 */
      await prisma.stockMove.create({
        data: {
          stockLotId: lot.id, type: '预留', qty: -p.qty,
          balance: Number((lot.qtyIn - lot.qtyOut - lot.qtyLock - p.qty).toFixed(3)),
          refType: '出库单', refCode: code,
          actorId: opts.salesman.id, actorName: opts.salesman.name, actorRole: '销售人员',
          at: d, note: `${opts.customerName} · 业务员 ${opts.salesman.name}`,
        },
      });
      if (opts.ship) {
        const qtyOut = Number((lot.qtyOut + p.qty).toFixed(3));
        const rest = Number((lot.qtyIn - qtyOut).toFixed(3));
        await prisma.stockLot.update({
          where: { id: lot.id },
          data: { qtyOut, status: rest <= 0.0005 ? '已出清' : '在库' },
        });
        await prisma.stockMove.create({
          data: {
            stockLotId: lot.id, type: '出库', qty: -p.qty, balance: rest,
            refType: '出库单', refCode: code,
            actorId: opts.ship.by.id, actorName: opts.ship.by.name, actorRole: '仓库管理员',
            at: d, note: `${opts.customerName} · 车号 ${opts.ship.vehicle}`,
          },
        });
      } else {
        await prisma.stockLot.update({
          where: { id: lot.id },
          data: { qtyLock: Number((lot.qtyLock + p.qty).toFixed(3)) },
        });
      }
    }
    return code;
  }

  if (allLots.length >= 6) {
    /* 两张已发货的历史单 */
    await makeOrder({
      seq: 1, day: 9, customerCode: 'C003', customerName: '山东农化集团',
      salesman: salesA, picks: [{ code: allLots[0].code, qty: allLots[0].qty }],
      ship: { by: whA, vehicle: '宁A·6F218', driver: '马师傅' },
      note: '整批发运，随车带 COA 原件',
    });
    await makeOrder({
      seq: 1, day: 5, customerCode: 'C001', customerName: '华东制药股份有限公司',
      salesman: salesB, picks: [{ code: allLots[1].code, qty: allLots[1].qty }],
      ship: { by: whB, vehicle: '宁A·8K905', driver: '王师傅' },
    });
    /* 一张部分出库：留出余量，方便演示"同一批货还能再挑" */
    await makeOrder({
      seq: 1, day: 3, customerCode: 'C002', customerName: '苏州电子材料有限公司',
      salesman: salesA, picks: [{ code: allLots[2].code, qty: Number((allLots[2].qty / 2).toFixed(3)) }],
      ship: { by: whA, vehicle: '宁A·2C771', driver: '赵师傅' },
      note: '客户先要一半，余量留到下批一起发',
    });
    /* 两张待发货的，仓库登录就能看到活儿 */
    await makeOrder({
      seq: 1, day: 1, customerCode: 'C004', customerName: '德国 ChemAlz GmbH',
      salesman: salesB, picks: [{ code: allLots[3].code, qty: allLots[3].qty }],
      note: '出口订单，需附中英文 COA，装柜前请通知',
    });
    await makeOrder({
      seq: 2, day: 1, customerCode: 'C003', customerName: '山东农化集团',
      salesman: salesA, picks: [
        { code: allLots[4].code, qty: allLots[4].qty },
        { code: allLots[5].code, qty: Number((allLots[5].qty / 2).toFixed(3)) },
      ],
      note: '两批拼一车',
    });
  }

  /* ============================================================
     多周期质量报告演示数据（以当前日期为基准，覆盖日报/周报/月报/年报及环比同比）
     ============================================================ */
  console.log('▸ 多周期质量报告演示数据（日/周/月/年）...');
  const nowRef = new Date();
  const todayUtc = new Date(Date.UTC(nowRef.getFullYear(), nowRef.getMonth(), nowRef.getDate(), 0, 0, 0));
  const curY = todayUtc.getUTCFullYear();
  const curM = todayUtc.getUTCMonth(); // 0-based
  const dayBack = (days: number) => new Date(todayUtc.getTime() - days * 86400000);
  const monthDayUtc = (year: number, month0: number, dayNum: number) => {
    const maxD = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month0, Math.min(dayNum, maxD), 0, 0, 0));
  };

  interface ReportBatchSpec {
    date: Date;
    shift: '早' | '中' | '夜';
    target: string;
    status: string;
    finalGrade?: string;
    dcda: number;
    ca: number;
    mel: number;
    lod: number;
    wht?: number;
    oos?: { no: string; paramCode: string; paramName: string; specText: string; value: number; unit: string; status: string; cause?: string; decision?: string };
  }

  const prevMonthY = curM === 0 ? curY - 1 : curY;
  const prevMonth0 = curM === 0 ? 11 : curM - 1;
  const rptSpecs: ReportBatchSpec[] = [
    // 今日（日报）
    { date: dayBack(0), shift: '早', target: '医药级', status: '已放行', dcda: 99.81, ca: 34, mel: 72, lod: 0.145 },
    { date: dayBack(0), shift: '中', target: '优级品', status: '已放行', dcda: 99.74, ca: 112, mel: 215, lod: 0.210 },
    { date: dayBack(0), shift: '夜', target: '医药级', status: '待放行', dcda: 99.72, ca: 128, mel: 410, lod: 0.192 }, // 非OOS降级(→优级品)
    // 昨日（日报环比）
    { date: dayBack(1), shift: '早', target: '电子级', status: '已放行', dcda: 99.88, ca: 18, mel: 45, lod: 0.095 },
    { date: dayBack(1), shift: '中', target: '优+级', status: '已放行', dcda: 99.76, ca: 96, mel: 188, lod: 0.198 },
    // 本周前几日（周报）
    { date: dayBack(2), shift: '早', target: '医药级', status: '已放行', dcda: 99.79, ca: 41, mel: 86, lod: 0.158 },
    { date: dayBack(2), shift: '夜', target: '优级品', status: '已放行', dcda: 99.69, ca: 148, mel: 312, lod: 0.238 },
    { date: dayBack(3), shift: '早', target: '优+级', status: '已放行', finalGrade: '优级品', dcda: 99.68, ca: 168, mel: 390, lod: 0.242 }, // 非OOS降级已放行
    { date: dayBack(4), shift: '中', target: '医药级', status: '已放行', dcda: 99.83, ca: 32, mel: 68, lod: 0.132 },
    {
      date: dayBack(5), shift: '夜', target: '优级品', status: '不合格', dcda: 99.41, ca: 175, mel: 290, lod: 0.252,
      oos: {
        no: `OOS-DCDA-${curY}-002`, paramCode: 'DCDA', paramName: '双氰胺含量',
        specText: '≥99.50%（合格品，最低标准）', value: 99.41, unit: '%',
        status: '已关闭', cause: '生产工艺问题', decision: '返工',
      },
    },
    // 上周（周报环比）
    { date: dayBack(8), shift: '早', target: '电子级', status: '已放行', dcda: 99.89, ca: 16, mel: 42, lod: 0.088 },
    { date: dayBack(9), shift: '中', target: '医药级', status: '已放行', dcda: 99.78, ca: 38, mel: 82, lod: 0.162 },
    { date: dayBack(10), shift: '夜', target: '优级品', status: '已放行', dcda: 99.71, ca: 135, mel: 268, lod: 0.224 },
    { date: dayBack(11), shift: '早', target: '优+级', status: '已放行', dcda: 99.77, ca: 108, mel: 195, lod: 0.186 },
    { date: dayBack(12), shift: '中', target: '医药级', status: '已放行', finalGrade: '优级品', dcda: 99.73, ca: 118, mel: 365, lod: 0.188 },
    // 本月较早日期（月报）
    { date: monthDayUtc(curY, curM, 3), shift: '早', target: '电子级', status: '已放行', dcda: 99.86, ca: 19, mel: 50, lod: 0.102 },
    { date: monthDayUtc(curY, curM, 6), shift: '中', target: '医药级', status: '已放行', dcda: 99.80, ca: 36, mel: 78, lod: 0.148 },
    { date: monthDayUtc(curY, curM, 10), shift: '夜', target: '优+级', status: '已放行', dcda: 99.75, ca: 115, mel: 220, lod: 0.205 },
    {
      date: monthDayUtc(curY, curM, 14), shift: '中', target: '优级品', status: '已放行', finalGrade: '合格品',
      dcda: 99.45, ca: 215, mel: 420, lod: 0.278,
      oos: {
        no: `OOS-DCDA-${curY}-003`, paramCode: 'DCDA', paramName: '双氰胺含量',
        specText: '≥99.50%（合格品，最低标准）', value: 99.45, unit: '%',
        status: '已关闭', cause: '设备问题', decision: '降级',
      },
    },
    // 上月（月报环比）
    { date: monthDayUtc(prevMonthY, prevMonth0, 4), shift: '早', target: '电子级', status: '已放行', dcda: 99.87, ca: 17, mel: 44, lod: 0.094 },
    { date: monthDayUtc(prevMonthY, prevMonth0, 9), shift: '中', target: '医药级', status: '已放行', dcda: 99.79, ca: 42, mel: 88, lod: 0.165 },
    { date: monthDayUtc(prevMonthY, prevMonth0, 15), shift: '夜', target: '优+级', status: '已放行', dcda: 99.72, ca: 124, mel: 245, lod: 0.218 },
    { date: monthDayUtc(prevMonthY, prevMonth0, 20), shift: '早', target: '优级品', status: '已放行', dcda: 99.68, ca: 152, mel: 330, lod: 0.246 },
    { date: monthDayUtc(prevMonthY, prevMonth0, 25), shift: '中', target: '医药级', status: '已放行', finalGrade: '优级品', dcda: 99.71, ca: 132, mel: 440, lod: 0.195 },
    // 本年其他季度（年报 APQR）
    { date: monthDayUtc(curY, 0, 18), shift: '早', target: '医药级', status: '已放行', dcda: 99.82, ca: 35, mel: 74, lod: 0.142 },
    { date: monthDayUtc(curY, 2, 14), shift: '中', target: '电子级', status: '已放行', dcda: 99.88, ca: 15, mel: 40, lod: 0.086 },
    { date: monthDayUtc(curY, 4, 21), shift: '夜', target: '优+级', status: '已放行', dcda: 99.74, ca: 118, mel: 235, lod: 0.212 },
    { date: monthDayUtc(curY, 8, 12), shift: '早', target: '优级品', status: '已放行', dcda: 99.70, ca: 142, mel: 295, lod: 0.232 },
    // 上年同期（年报 APQR 同比）
    { date: monthDayUtc(curY - 1, 2, 16), shift: '早', target: '电子级', status: '已放行', dcda: 99.84, ca: 21, mel: 52, lod: 0.112 },
    { date: monthDayUtc(curY - 1, 5, 19), shift: '中', target: '医药级', status: '已放行', dcda: 99.76, ca: 44, mel: 91, lod: 0.172 },
    { date: monthDayUtc(curY - 1, 8, 11), shift: '夜', target: '优+级', status: '已放行', finalGrade: '优级品', dcda: 99.66, ca: 162, mel: 410, lod: 0.248 },
    {
      date: monthDayUtc(curY - 1, 10, 15), shift: '中', target: '优级品', status: '不合格', dcda: 99.38, ca: 188, mel: 350, lod: 0.264,
      oos: {
        no: `OOS-DCDA-${curY - 1}-001`, paramCode: 'DCDA', paramName: '双氰胺含量',
        specText: '≥99.50%（合格品，最低标准）', value: 99.38, unit: '%',
        status: '已关闭', cause: '原料问题', decision: '返工',
      },
    },
  ];

  for (let idx = 0; idx < rptSpecs.length; idx++) {
    const s = rptSpecs[idx];
    const seq = idx + 1;
    const code = `NX-RPT-${pad(seq, 3)}`;
    const ymd = s.date.toISOString().slice(0, 10);
    const analystRow = idx % 2 === 0 ? analyst : analyst2;

    const batch = await prisma.batch.create({
      data: {
        code,
        productId: product.id,
        targetGrade: s.target,
        finalGrade: s.finalGrade ?? null,
        workshop: WORKSHOPS[idx % 2],
        line: LINES[idx % 2],
        shift: s.shift,
        team: TEAMS[idx % 3],
        quantityTon: Number((20 + (idx % 6) * 1.1).toFixed(1)),
        prodDate: s.date,
        materialLot: `MTR-RPT-${pad(seq, 3)}`,
        interLot: `INT-RPT-${pad(seq, 3)}`,
        subLotCount: 2,
        specVersionId: specVersion.id,
        status: s.status,
        submittedById: analystRow.id,
        submittedAt: new Date(`${ymd}T11:30:00Z`),
        reviewedById: s.status !== '待审核' ? supervisor.id : null,
        reviewedAt: s.status !== '待审核' ? new Date(`${ymd}T13:15:00Z`) : null,
        releasedById: s.status === '已放行' ? manager.id : null,
        releasedAt: s.status === '已放行' ? new Date(`${ymd}T15:00:00Z`) : null,
      },
    });

    const plan = makePlan(s.target, 30 + seq);
    for (const p of PARAMS) {
      await prisma.testPlanItem.create({
        data: { batchId: batch.id, paramCode: p.code, selected: plan[p.code] },
      });
    }

    const vals: Record<string, number | string> = {
      APPR: '白色结晶',
      DCDA: s.dcda,
      LOD: s.lod,
      ASH: 0.011,
      CA: s.ca,
      MEL: s.mel,
      WHT: s.wht ?? 86.4,
      MP: 210.4,
      NTU: s.target === '电子级' ? 3.2 : s.target === '医药级' ? 9.8 : 42.0,
      UREA: 140,
      THIO: 35,
      GUAN: 65,
      BLK: s.target === '电子级' ? 1 : 2,
    };

    for (const p of PARAMS) {
      if (!plan[p.code]) continue;
      const v = vals[p.code];
      await prisma.testResult.create({
        data: {
          batchId: batch.id,
          paramCode: p.code,
          rawValue: typeof v === 'number' ? v : null,
          textValue: typeof v === 'string' ? v : null,
          roundedValue: typeof v === 'number' ? Number(v.toFixed(p.roundDigits)) : null,
          round: 1,
          resultType: '首检',
          isReportable: true,
          analystId: analystRow.id,
          testedAt: s.date,
          instrument: p.instrument,
          method: p.method,
          durationH: p.durationH,
        },
      });
    }

    if (s.status === '已放行') {
      coaSeq++;
      const retest = new Date(s.date);
      retest.setFullYear(retest.getFullYear() + 2);
      const releaseAt = new Date(`${ymd}T15:00:00Z`);
      await prisma.cOA.create({
        data: {
          no: `COA-DCDA-${s.date.getUTCFullYear()}-${pad(coaSeq, 6)}`,
          batchId: batch.id,
          grade: s.finalGrade ?? s.target,
          templateName: '标准COA',
          issuedAt: releaseAt,
          approvedById: manager.id,
          retestDate: retest,
        },
      });
      await prisma.workflowEvent.create({
        data: {
          batchId: batch.id,
          action: '批准放行',
          fromStatus: '待放行',
          toStatus: '已放行',
          actorId: manager.id,
          signed: true,
          createdAt: releaseAt,
        },
      });
      await prisma.auditLog.create({
        data: {
          at: releaseAt,
          actorId: manager.id,
          actorName: manager.name,
          actorRole: 'QC&QA经理',
          action: '批准放行',
          targetType: '批次',
          targetRef: batch.code,
          oldValue: '待放行',
          newValue: '已放行',
          reason: s.finalGrade ? `批准降级按 ${s.finalGrade} 放行` : '',
          signed: true,
          ip: '192.168.10.12',
          device: '办公终端 (macOS)',
        },
      });
    }

    if (s.oos) {
      const o = await prisma.oOS.create({
        data: {
          no: s.oos.no,
          batchId: batch.id,
          paramCode: s.oos.paramCode,
          paramName: s.oos.paramName,
          specText: s.oos.specText,
          originalValue: s.oos.value,
          unit: s.oos.unit,
          foundAt: new Date(`${ymd}T11:20:00Z`),
          status: s.oos.status,
          phase: s.oos.status === '已关闭' ? '关闭' : '实验室调查',
          ownerId: supervisor.id,
          causeCategory: s.oos.cause ?? null,
          conclusion: s.oos.cause ? `经调查确认为${s.oos.cause}，已落实纠正预防措施并闭环。` : null,
          decision: s.oos.decision ?? null,
          decidedById: s.oos.decision ? manager.id : null,
          decidedAt: s.oos.decision ? new Date(`${ymd}T16:30:00Z`) : null,
        },
      });
      await prisma.oOSStep.create({
        data: {
          oosId: o.id,
          at: new Date(`${ymd}T11:20:00Z`),
          actorName: analystRow.name,
          action: '系统自动触发 OOS',
          note: `检测值 ${s.oos.value}${s.oos.unit} 不符合 ${s.oos.specText}`,
        },
      });
      if (s.oos.decision) {
        await prisma.oOSStep.create({
          data: {
            oosId: o.id,
            at: new Date(`${ymd}T16:30:00Z`),
            actorName: manager.name,
            action: `QA最终决定：${s.oos.decision}`,
            note: `根因分类：${s.oos.cause ?? '—'}，OOS 调查关闭`,
          },
        });
      }
    }
  }

  /* 多周期原料检测演示数据（石灰氮 + 二氧化碳气体，覆盖今日/本周/本月/上月/本年/上年） */
  const rawRptShd: { date: Date; an: number; fc: number; sr: number; status: string; disp: string; note?: string }[] = [
    { date: dayBack(0), an: 23.3, fc: 0.19, sr: 3.4, status: '合格', disp: '准用' },
    { date: dayBack(1), an: 23.0, fc: 0.22, sr: 3.7, status: '合格', disp: '准用' },
    { date: dayBack(2), an: 22.9, fc: 0.33, sr: 3.6, status: '不合格', disp: '让步使用', note: '游离电石 0.33% 超标，限量掺用≤25%。' },
    { date: dayBack(4), an: 23.5, fc: 0.17, sr: 3.1, status: '合格', disp: '准用' },
    { date: dayBack(9), an: 21.7, fc: 0.23, sr: 3.9, status: '不合格', disp: '退库处理', note: '有效氮 21.7% 低于 22% 下限，退库处理。' },
    { date: dayBack(10), an: 23.2, fc: 0.20, sr: 3.3, status: '合格', disp: '准用' },
    { date: monthDayUtc(curY, curM, 5), an: 23.4, fc: 0.18, sr: 3.2, status: '合格', disp: '准用' },
    { date: monthDayUtc(prevMonthY, prevMonth0, 12), an: 22.8, fc: 0.21, sr: 3.8, status: '合格', disp: '准用' },
    { date: monthDayUtc(prevMonthY, prevMonth0, 22), an: 21.6, fc: 0.25, sr: 4.0, status: '不合格', disp: '退库处理', note: '有效氮偏低，退库。' },
    { date: monthDayUtc(curY - 1, 6, 15), an: 23.1, fc: 0.20, sr: 3.5, status: '合格', disp: '准用' },
  ];

  for (let idx = 0; idx < rawRptShd.length; idx++) {
    const r = rawRptShd[idx];
    const ymd = r.date.toISOString().slice(0, 10);
    const code = `SHD-RPT-${ymd.replace(/-/g, '')}-${two(idx + 1)}`;
    const lot = await prisma.rawLot.create({
      data: {
        code,
        materialId: rawMats.CACN2.id,
        lotNo: code,
        prodDate: r.date,
        workshop: '一车间 电石炉工段',
        qty: 30,
        status: r.status,
        enteredById: analyst.id,
        enteredAt: r.date,
        reviewedById: supervisor.id,
        reviewedAt: r.date,
        verdict: r.status,
        disposition: r.disp,
        reviewNote: r.note ?? null,
      },
    });
    for (const [pcode, val] of [['AN', r.an], ['FC', r.fc], ['SR', r.sr]] as const) {
      const p = SHD_P.find((x) => x.code === pcode)!;
      const j = jd(p.direction, val, p.limitLow, p.limitHigh, p.warnLow, p.warnHigh, p.roundDigits);
      await prisma.rawResult.create({
        data: {
          lotId: lot.id,
          paramId: rawMats.CACN2.params[pcode],
          value: val,
          rounded: j.rounded,
          verdict: j.verdict,
          round: 1,
          isReportable: true,
          analystId: analyst.id,
          testedAt: r.date,
        },
      });
    }
  }

  const rawRptCo2: { date: Date; shift: '早' | '中' | '夜'; pur: number }[] = [
    { date: dayBack(0), shift: '早', pur: 99.6 },
    { date: dayBack(0), shift: '中', pur: 99.5 },
    { date: dayBack(1), shift: '早', pur: 99.4 },
    { date: dayBack(3), shift: '夜', pur: 98.7 }, // 二氧化碳纯度超标
    { date: dayBack(8), shift: '早', pur: 99.5 },
    { date: dayBack(10), shift: '中', pur: 99.6 },
    { date: monthDayUtc(curY, curM, 6), shift: '早', pur: 99.5 },
    { date: monthDayUtc(prevMonthY, prevMonth0, 14), shift: '早', pur: 99.4 },
    { date: monthDayUtc(curY - 1, 6, 15), shift: '早', pur: 99.3 },
  ];

  for (let idx = 0; idx < rawRptCo2.length; idx++) {
    const r = rawRptCo2[idx];
    const ymd = r.date.toISOString().slice(0, 10);
    const j = jd('ge', r.pur, CO2_P.limitLow, null, CO2_P.warnLow, null, CO2_P.roundDigits);
    const status = j.verdict === '超标' ? '不合格' : '合格';
    const code = `CO2-RPT-${ymd.replace(/-/g, '')}-${r.shift}-${two(idx + 1)}`;
    const lot = await prisma.rawLot.create({
      data: {
        code,
        materialId: rawMats.CO2.id,
        lotNo: `${ymd} ${r.shift}班`,
        prodDate: r.date,
        shift: r.shift,
        workshop: '二车间 制气工段',
        qty: 4400,
        status,
        enteredById: analyst2.id,
        enteredAt: r.date,
        reviewedById: supervisor.id,
        reviewedAt: r.date,
        verdict: status,
        disposition: j.verdict === '超标' ? '退库处理' : '准用',
        reviewNote: j.verdict === '超标' ? `纯度 ${r.pur}% 低于 99% 下限，该时段气体已切出。` : null,
      },
    });
    await prisma.rawResult.create({
      data: {
        lotId: lot.id,
        paramId: rawMats.CO2.params.PUR,
        value: r.pur,
        rounded: j.rounded,
        verdict: j.verdict,
        round: 1,
        isReportable: true,
        analystId: analyst2.id,
        testedAt: r.date,
      },
    });
  }

  console.log('▸ 通知 ...');
  for (const n of [
    { type: '待审核', level: 'info', message: '批次 NX-2026-S1-P028 已提交，等待审核', roles: '化验室主任,QC&QA经理', link: '/review' },
    { type: 'OOS', level: 'bad', message: 'OOS-DCDA-2026-001 调查中：NX-2026-S1-P029 双氰胺含量 99.42%', roles: '化验室主任,QC&QA经理', link: '/oos' },
    { type: '待放行', level: 'warn', message: '3 个批次等待最终放行（含 1 个降级建议）', roles: 'QC&QA经理', link: '/release' },
    { type: '数据预警', level: 'warn', message: '钙含量连续多批呈上升趋势，已触发 SPC 判异准则', roles: '化验室主任,QC&QA经理', link: '/analysis/spc' },
    { type: '新检验任务', level: 'info', message: '样品 NX-2026-S1-P030 已分配，等待检测', roles: '化验员', link: '/tests/my' },
    { type: '规格', level: 'info', message: '规格 DCDA-SPEC-001 V1.0 将于 2027-12-31 失效', roles: 'QC&QA经理', link: '/specs' },
    { type: '原料待审核', level: 'info', message: '石灰氮 SHD-20260829-01 检测完成，等待审核', roles: '化验室主任,QC&QA经理', link: '/raw' },
    { type: '原料不合格', level: 'bad', message: '石灰氮 SHD-20260826-01 游离电石 0.34% 超标，已批准让步使用（掺用≤30%）', roles: '化验室主任,QC&QA经理', link: '/raw' },
    { type: '原料待检', level: 'info', message: '石灰氮 SHD-20260831-01 已登记，等待检测', roles: '化验员,化验室主任', link: '/raw' },
    { type: '待发货', level: 'warn', message: '有 2 张出库单等待仓库发货', roles: '仓库管理员', link: '/stock/orders' },
    { type: '新货入库', level: 'ok', message: '本周新入库多批成品，可以安排销售', roles: '销售人员,仓库管理员', link: '/stock' },
  ]) await prisma.notification.create({ data: n });

  const counts = {
    用户: await prisma.user.count(), 批次: await prisma.batch.count(),
    检测结果: await prisma.testResult.count(), 规格条目: await prisma.specification.count(),
    COA: await prisma.cOA.count(), OOS: await prisma.oOS.count(),
    审计记录: await prisma.auditLog.count(),
    原料品种: await prisma.rawMaterial.count(),
    原料检测记录: await prisma.rawLot.count(),
    库存批次: await prisma.stockLot.count(),
    出库单: await prisma.shipmentOrder.count(),
    库存流水: await prisma.stockMove.count(),
  };
  console.log('✓ 种子数据完成：', counts);
  console.log('  演示账号（统一密码 / PIN：123456）：');
  for (const g of ['质量', '销售', '仓库', '系统']) {
    const list = DEMO_ACCOUNTS.filter((a) => a.group === g);
    if (list.length) console.log(`    ${g}：${list.map((a) => a.loginName).join(' / ')}`);
  }
  console.log('');
  console.log('  ⚠ 用户表已重建，浏览器里之前的登录已失效。');
  console.log('    如果页面已经开着，刷新一下会自动跳回登录页，重新登录即可。');

}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
