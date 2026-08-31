/* ============================================================
   系统自检脚本  npm run verify
   在种子数据之上验证核心业务规则是否真正生效。
   数据库只读，不会修改任何数据。
   ============================================================ */

import { PrismaClient } from '@prisma/client';
import {
  buildSpecIndex, evaluateGrade, roundGB, judge, getSpec, computeTat,
  imr, nelson, stats, capability,
  type ParamDef, type SpecDef, type PlanMap, type ValueMap,
} from '../src/lib/engine';

const prisma = new PrismaClient();
const GRADES = ['电子级', '医药级', '优+级', '优级品', '一级品', '合格品'];

let pass = 0, fail = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}${detail ? `  —  ${detail}` : ''}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? `  —  ${detail}` : ''}`); }
}
const section = (t: string) => console.log(`\n▸ ${t}`);

async function main() {
  console.log('═'.repeat(72));
  console.log('  煜林质量管理平台 — 系统自检');
  console.log('═'.repeat(72));

  /* ---------- 主数据 ---------- */
  section('主数据完整性');
  const product = await prisma.product.findUnique({ where: { code: 'DCDA' } });
  check('产品主数据存在', !!product, product?.name);

  const paramRows = await prisma.testParameter.findMany({ orderBy: { no: 'asc' } });
  const params: ParamDef[] = paramRows.map((r) => ({
    code: r.code, no: r.no, name: r.name, nameEn: r.nameEn, unit: r.unit,
    direction: r.direction as ParamDef['direction'], method: r.method, instrument: r.instrument,
    durationH: r.durationH, roundDigits: r.roundDigits, showDigits: r.showDigits,
    isBase: r.isBase, isMust: r.isMust, showOnCoa: r.showOnCoa, inTrend: r.inTrend,
  }));
  check('检验项目 13 项', params.length === 13, `实际 ${params.length} 项`);
  check('基本项 9 项 / 选择项 4 项',
    params.filter((p) => p.isBase).length === 9 && params.filter((p) => !p.isBase).length === 4);
  check('每个项目均有检测方法名称', params.every((p) => !!p.method));
  check('每个项目均有标准检测时长', params.every((p) => p.durationH > 0));

  const version = await prisma.specificationVersion.findFirst({ where: { status: '现行有效' } });
  const specRows = await prisma.specification.findMany({ where: { versionId: version!.id } });
  check('规格矩阵条目 = 13 × 6 = 78', specRows.length === 78, `实际 ${specRows.length}`);
  const idx = buildSpecIndex(specRows as unknown as SpecDef[]);

  /* 抽查报告单原始数值 */
  section('规格矩阵与报告单 QES/JL-8.5.2-01/A 一致性抽查');
  const spot: [string, string, 'low' | 'high' | 'text' | 'range' | 'na', number | string | null][] = [
    ['电子级', 'DCDA', 'low', 99.80], ['医药级', 'DCDA', 'low', 99.70], ['合格品', 'DCDA', 'low', 99.50],
    ['电子级', 'LOD', 'high', 0.15], ['一级品', 'LOD', 'high', 0.32], ['合格品', 'LOD', 'high', 0.35],
    ['优+级', 'ASH', 'high', 0.02], ['优级品', 'ASH', 'high', 0.05], ['一级品', 'ASH', 'high', 0.07],
    ['电子级', 'CA', 'high', 25], ['医药级', 'CA', 'high', 50], ['合格品', 'CA', 'high', 250],
    ['电子级', 'MEL', 'na', null], ['医药级', 'MEL', 'high', 100], ['一级品', 'MEL', 'high', 1000], ['合格品', 'MEL', 'na', null],
    ['一级品', 'WHT', 'low', 78], ['优级品', 'WHT', 'low', 80],
    ['电子级', 'NTU', 'high', 5], ['医药级', 'NTU', 'high', 15], ['合格品', 'NTU', 'high', 170],
    ['电子级', 'BLK', 'high', 2], ['医药级', 'BLK', 'high', 5], ['优+级', 'BLK', 'na', null],
  ];
  let spotOk = 0;
  for (const [g, code, kind, expected] of spot) {
    const s = getSpec(idx, g, code);
    let ok = false;
    if (kind === 'na') ok = !!s?.notTested;
    else if (kind === 'low') ok = s?.limitLow === expected;
    else if (kind === 'high') ok = s?.limitHigh === expected;
    if (ok) spotOk++;
    else console.log(`    ! ${g}/${code} 期望 ${expected}，实际 low=${s?.limitLow} high=${s?.limitHigh} notTested=${s?.notTested}`);
  }
  check(`规格数值抽查 ${spotOk}/${spot.length} 项一致`, spotOk === spot.length);
  const mpE = getSpec(idx, '电子级', 'MP'), mpP = getSpec(idx, '优级品', 'MP');
  check('熔点：电子级 209–212 / 优级品 208–212',
    mpE?.limitLow === 209 && mpE?.limitHigh === 212 && mpP?.limitLow === 208 && mpP?.limitHigh === 212);

  /* ---------- 修约 ---------- */
  section('GB/T 8170 修约值比较法');
  check('99.6951 → 99.70（四舍六入）', roundGB(99.6951, 2) === 99.70);
  check('0.125 → 0.12（五成双，前位偶数舍）', roundGB(0.125, 2) === 0.12);
  check('0.135 → 0.14（五成双，前位奇数入）', roundGB(0.135, 2) === 0.14);
  const dcda = params.find((p) => p.code === 'DCDA')!;
  check('99.6951 对 ≥99.70 不判超标（修约值比较法生效）',
    judge(dcda, 99.6951, getSpec(idx, '医药级', 'DCDA')).verdict !== '超标');

  /* ---------- 批次与定级 ---------- */
  section('批次数据与自动定级引擎');
  const batches = await prisma.batch.findMany({ orderBy: { prodDate: 'asc' } });
  check('演示批次 30 个', batches.length === 30, `实际 ${batches.length}`);

  const planRows = await prisma.testPlanItem.findMany();
  const resultRows = await prisma.testResult.findMany({ where: { isReportable: true } });
  const planOf = (id: string): PlanMap => {
    const m: PlanMap = {};
    planRows.filter((r) => r.batchId === id).forEach((r) => { m[r.paramCode] = r.selected; });
    return m;
  };
  const valuesOf = (id: string): ValueMap => {
    const m: ValueMap = {};
    resultRows.filter((r) => r.batchId === id).forEach((r) => { m[r.paramCode] = r.textValue ?? r.rawValue ?? undefined; });
    return m;
  };
  const evalOf = (b: (typeof batches)[number]) =>
    evaluateGrade({ params, specIndex: idx, plan: planOf(b.id), values: valuesOf(b.id), targetGrade: b.targetGrade, grades: GRADES });

  const dist: Record<string, number> = {};
  let untested = 0;
  for (const b of batches) {
    const e = evalOf(b);
    if (e.verdict === '待检') { untested++; continue; }
    dist[e.achieved ?? '未定级'] = (dist[e.achieved ?? '未定级'] ?? 0) + 1;
  }
  console.log(`    等级分布：${JSON.stringify(dist)}  待检 ${untested}`);
  check('等级分布覆盖 ≥4 个等级（演示数据有代表性）', Object.keys(dist).filter((k) => k !== '未定级').length >= 4);

  /* ---------- 三个关键业务场景 ---------- */
  section('关键业务场景验证');

  const b27 = batches.find((b) => b.code === 'NX-2026-S1-P027')!;
  const e27 = evalOf(b27);
  check('降级场景：P027 三聚氰胺 520ppm，目标医药级 → 判优级品',
    e27.achieved === '优级品', `实际 ${e27.achieved}`);
  check('降级场景判定为「降级建议」而非 OOS（避免假 OOS）',
    e27.verdict === '降级建议', `实际 ${e27.verdict}`);
  check('降级场景给出卡级项与差距',
    !!e27.blocker && e27.blocker.fails.length > 0,
    e27.blocker ? `距 ${e27.blocker.grade} 差：${e27.blocker.fails.map((f) => `${f.name} ${f.gap}${f.unit}`).join('、')}` : '');

  const b29 = batches.find((b) => b.code === 'NX-2026-S1-P029')!;
  const e29 = evalOf(b29);
  check('真 OOS 场景：P029 双氰胺 99.42% 低于合格品最低标准 → OOS',
    e29.verdict === 'OOS' && e29.achieved === null, `实际 ${e29.verdict}`);

  const b30 = batches.find((b) => b.code === 'NX-2026-S1-P030')!;
  check('待录入场景：P030 无检测结果 → 判定为「待检」，不计入 OOS',
    evalOf(b30).verdict === '待检');

  const p30plan = planOf(b30.id);
  check('P030 检验方案已按目标等级预勾选（含抽滤黑渣）', p30plan.BLK === true);

  /* 勾选制对定级的约束 */
  const noBlk = { ...planOf(b27.id), BLK: false };
  const eNoBlk = evaluateGrade({
    params, specIndex: idx, plan: noBlk, values: valuesOf(b27.id), targetGrade: '医药级', grades: GRADES,
  });
  check('勾选制生效：不检抽滤黑渣时，电子级/医药级判为数据不足',
    eNoBlk.detail.find((d) => d.grade === '医药级')!.missing.some((m) => m.code === 'BLK'));

  /* ---------- 数据完整性 ---------- */
  section('数据完整性：原始值不可覆盖');
  const dcdaRows = await prisma.testResult.findMany({
    where: { batchId: b29.id, paramCode: 'DCDA' }, orderBy: { round: 'asc' },
  });
  check('P029 双氰胺存在多轮记录', dcdaRows.length >= 2, `${dcdaRows.length} 轮`);
  check('首检原始值 99.42 仍完整保留',
    dcdaRows.some((r) => r.round === 1 && r.rawValue === 99.42));
  check('复检值以新轮次追加，未覆盖首检',
    dcdaRows.some((r) => r.round === 2 && r.rawValue !== 99.42),
    dcdaRows.map((r) => `第${r.round}轮=${r.rawValue}`).join(' / '));
  const reportable = dcdaRows.filter((r) => r.isReportable);
  check('同一项目同一时刻只有一条「报告值」', reportable.length === 1,
    `报告值 = 第${reportable[0]?.round}轮 ${reportable[0]?.rawValue}`);

  /* ---------- 工作流与审计 ---------- */
  section('工作流与审计追踪');
  const released = batches.filter((b) => b.status === '已放行');
  check('已放行批次全部有审核人与放行人',
    released.every((b) => !!b.reviewedById && !!b.releasedById));
  check('放行人 ≠ 审核人（无自审自放）',
    released.every((b) => b.reviewedById !== b.releasedById));
  check('审核人 ≠ 录入人（无自录自审）',
    released.every((b) => b.submittedById !== b.reviewedById));

  const coas = await prisma.cOA.findMany({ include: { batch: true } });
  check('COA 数量 = 已放行批次数', coas.length === released.length, `COA ${coas.length} / 放行 ${released.length}`);
  check('COA 仅对应已放行批次', coas.every((c) => c.batch.status === '已放行'));
  check('COA 编号唯一', new Set(coas.map((c) => c.no)).size === coas.length);

  const audits = await prisma.auditLog.count();
  const signedAudits = await prisma.auditLog.count({ where: { signed: true } });
  check('审计记录已生成', audits > 0, `${audits} 条，其中 ${signedAudits} 条带电子签名`);
  const releaseAudits = await prisma.auditLog.count({ where: { action: '批准放行' } });
  check('每次放行均有审计记录', releaseAudits === released.length, `${releaseAudits} 条`);

  /* ---------- 权限边界 ---------- */
  section('权限与账号');
  const users = await prisma.user.findMany();
  check('演示账号 6 个', users.length === 6);
  check('四类业务角色齐备',
    ['化验员', '化验室主任', 'QC&QA经理', '销售人员'].every((r) => users.some((u) => u.role === r)));
  check('密码与 PIN 均为哈希存储（无明文）',
    users.every((u) => u.passwordHash.startsWith('$2') && u.pinHash.startsWith('$2')));

  /* ---------- 统计与 SPC ---------- */
  section('统计与 SPC');
  const caArr = batches.map((b) => valuesOf(b.id).CA).filter((v): v is number => typeof v === 'number');
  const st = stats(caArr)!;
  console.log(`    钙含量：n=${st.n}  均值=${st.mean.toFixed(1)}  范围 ${st.min}~${st.max}  SD=${st.sd.toFixed(2)}`);
  const c = imr(caArr);
  const flags = nelson(caArr, c, [1, 2, 3, 5, 6]);
  check('钙含量上升趋势被 SPC 判异规则检出', flags.length > 0,
    flags.length ? `${flags.length} 个信号，最新：${flags[flags.length - 1].text}` : '');

  const caParam = params.find((p) => p.code === 'CA')!;
  const capCa = capability(caParam, getSpec(idx, '优级品', 'CA'), caArr);
  check('上限型项目只算 CPU，不算 Cp', !!capCa && capCa.Cp === undefined && capCa.CPU !== undefined,
    capCa ? `CPU=${capCa.CPU!.toFixed(2)}` : '');
  const mpParam = params.find((p) => p.code === 'MP')!;
  const mpArr = batches.map((b) => valuesOf(b.id).MP).filter((v): v is number => typeof v === 'number');
  const capMp = capability(mpParam, getSpec(idx, '优级品', 'MP'), mpArr);
  check('区间型项目（熔点）才计算 Cp', !!capMp && capMp.Cp !== undefined,
    capMp ? `Cp=${capMp.Cp!.toFixed(2)} Cpk=${capMp.Cpk.toFixed(2)}` : '');

  const tat = computeTat(params, Object.fromEntries(params.map((p) => [p.code, true])));
  check('全项并行关键路径 = 最长项', tat.parallelH === Math.max(...params.map((p) => p.durationH)),
    `${tat.parallelH} h（瓶颈：${tat.bottleneck?.name}）`);

  /* ---------- 汇总 ---------- */
  console.log('\n' + '═'.repeat(72));
  console.log(`  自检结果：${pass} 项通过，${fail} 项失败`);
  console.log('═'.repeat(72));
  if (fail > 0) process.exitCode = 1;
}

main()
  .catch((e) => { console.error('\n自检执行失败：', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
