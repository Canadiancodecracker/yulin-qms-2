/* ============================================================
   AI 质量助手 —— 严格按角色隔离的实时数据库上下文构建器
   规则：
     1. 严禁跨角色泄露数据（销售只看已放行+自己的订单；系统管理员零质量数据）
     2. 仅汇总 isReportable = true 的报告值
     3. 严格只读：禁止写库、放行或绕过电子签名
   ============================================================ */

import 'server-only';
import type { SessionUser } from './auth';
import {
  getAiQualitySnapshot,
  getAiAnalystSnapshot,
  getAiSalesSnapshot,
  getAiWarehouseSnapshot,
  getAiAdminSnapshot,
} from './queries';
import { stats, capability, capabilityLevel, getSpec, specText } from './engine';
import { GRADES, APP_NAME } from './constants';

const KEY_CODES = ['DCDA', 'CA', 'MEL', 'LOD', 'ASH', 'WHT', 'MP', 'NTU'] as const;

function fmtYmd(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : '—';
}

/** 吨数与库存模块口径一致：保留至 3 位小数，避免 31.85 吨被显示为 31.8 吨 */
function fmtTon(n: number): string {
  return String(Number(n.toFixed(3)));
}

function buildSpecMatrixSummary(
  params: { code: string; name: string; unit: string; direction: string }[],
  specIndex: ReturnType<typeof import('./engine').buildSpecIndex>,
): string {
  const focus = ['DCDA', 'CA', 'MEL', 'LOD', 'ASH', 'WHT', 'MP', 'NTU'];
  const lines = ['【现行规格矩阵摘要（优级品 / 医药级 / 电子级 / 合格品）】'];
  for (const code of focus) {
    const p = params.find((x) => x.code === code);
    if (!p) continue;
    const cells = ['电子级', '医药级', '优级品', '合格品']
      .map((g) => `${g}:${specText(p as never, getSpec(specIndex, g, code))}`)
      .join(' | ');
    lines.push(`- ${p.name}(${code}${p.unit ? `,${p.unit}` : ''}): ${cells}`);
  }
  return lines.join('\n');
}

export async function buildRoleScopedContext(user: SessionUser): Promise<string> {
  const header = `当前登录用户：${user.name}（角色：${user.role}，部门：${user.dept}，工号：${user.empNo}）\n当前日期：${new Date().toISOString().slice(0, 10)}`;

  /* ---------- 1. 系统管理员：严格零质量/批次/COA/库存数据 ---------- */
  if (user.role === '系统管理员') {
    const { users, auditLogs, totalAudits, lockedCount } = await getAiAdminSnapshot();
    const byRole: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    for (const u of users) {
      byRole[u.role] = (byRole[u.role] ?? 0) + 1;
      byStatus[u.status] = (byStatus[u.status] ?? 0) + 1;
    }
    const needPw = users.filter((u) => u.mustChangePassword).map((u) => u.loginName);
    const locked = users.filter((u) => u.lockedAt).map((u) => `${u.loginName}(失败${u.failedAttempts}次)`);
    return [
      header,
      '【职责分离提示】你当前服务于系统管理员，仅可回答账号管理、安全策略与审计追踪问题；严禁编造或讨论任何质量、批次、COA 或库存数据。',
      `【账号概览】总账号 ${users.length} 个；状态分布：${JSON.stringify(byStatus)}；角色分布：${JSON.stringify(byRole)}；锁定账号 ${lockedCount} 个（${locked.join('、') || '无'}）；待首次改密：${needPw.join('、') || '无'}。`,
      '【账号明细】',
      ...users.map((u) => `- ${u.loginName} | ${u.name} | ${u.role} | ${u.dept} | 状态:${u.status} | 最近登录:${fmtYmd(u.lastLoginAt)}`),
      `【审计追踪摘要（共 ${totalAudits} 条，最近 ${auditLogs.length} 条）】`,
      ...auditLogs.map((a) => `- ${a.at.toISOString().replace('T', ' ').slice(0, 16)} | ${a.actorName}(${a.actorRole}) | ${a.action} | ${a.targetType}:${a.targetRef}${a.signed ? ' [已签名]' : ''}`),
    ].join('\n');
  }

  /* ---------- 2. 仓库管理员：仅库存、流水、出库单，无内部 OOS/化验数据 ---------- */
  if (user.role === '仓库管理员') {
    const { stockLots, orders, moves } = await getAiWarehouseSnapshot();
    const byGrade: Record<string, { lots: number; avail: number; lock: number }> = {};
    let totalAvail = 0;
    for (const s of stockLots) {
      const avail = Math.max(0, s.qtyIn - s.qtyOut - s.qtyLock);
      totalAvail += avail;
      const g = (byGrade[s.grade] ??= { lots: 0, avail: 0, lock: 0 });
      g.lots += 1;
      g.avail += avail;
      g.lock += s.qtyLock;
    }
    const pendingOrders = orders.filter((o) => o.status === '待出库');
    return [
      header,
      '【数据范围】仓库管理员视角：仅包含成品库存、库位、出库单与库存流水；不含未放行检验数据、OOS 或原料化验记录。',
      `【库存汇总】在库/冻结批次 ${stockLots.length} 个，总可用量 ${fmtTon(totalAvail)} 吨；待出库订单 ${pendingOrders.length} 张。`,
      '【按等级可用库存】',
      ...Object.entries(byGrade).map(([g, v]) => `- ${g}: ${v.lots} 批，可用 ${fmtTon(v.avail)} 吨，已预留 ${fmtTon(v.lock)} 吨`),
      '【在库/冻结库存明细（前 25 条）】',
      ...stockLots.slice(0, 25).map((s) => {
        const avail = Math.max(0, s.qtyIn - s.qtyOut - s.qtyLock);
        return `- ${s.code} (批号 ${s.batch.code}) | ${s.grade} | 状态:${s.status} | 库位:${s.location ?? '未分配'} | 入库:${s.qtyIn}t 已发:${s.qtyOut}t 预留:${s.qtyLock}t 可用:${fmtTon(avail)}t`;
      }),
      '【出库单列表（最近 15 张）】',
      ...orders.slice(0, 15).map((o) => {
        const qty = o.lines.reduce((s, l) => s + l.qty, 0);
        return `- ${o.code} | 客户:${o.customerName} | 状态:${o.status} | 下单:${o.requestedBy.name} | 合计:${fmtTon(qty)}t | 申请日期:${fmtYmd(o.requestedAt)}`;
      }),
      '【最近库存流水（前 15 条）】',
      ...moves.slice(0, 15).map((m) => `- ${m.at.toISOString().replace('T', ' ').slice(0, 16)} | ${m.stockLot.code} | ${m.type} ${m.qty > 0 ? '+' : ''}${m.qty}t (余额 ${m.balance}t) | ${m.actorName} | ${m.refCode ?? ''}`),
    ].join('\n');
  }

  /* ---------- 3. 销售人员：仅已放行批次 + isReportable=true + 可用库存 + 本人订单 ---------- */
  if (user.role === '销售人员') {
    const { releasedBatches, reportableValues, stockLots, customers, myOrders } = await getAiSalesSnapshot(user.id);
    const availableLots = stockLots
      .map((s) => ({ ...s, avail: Number((s.qtyIn - s.qtyOut - s.qtyLock).toFixed(3)) }))
      .filter((s) => s.avail > 0);

    return [
      header,
      '【数据范围】销售人员视角：仅包含已放行批次、正式报告值(isReportable=true)、当前可用库存（可用量=入库量−已出库量−预留量）、客户规格及您本人的出库单；绝不包含未放行批次、内部 OOS、原料检测或其他销售员的订单。',
      `【当前可用库存（共 ${availableLots.length} 批，合计 ${fmtTon(availableLots.reduce((a, b) => a + b.avail, 0))} 吨）】`,
      ...availableLots.slice(0, 30).map((s) => {
        const v = reportableValues[s.batch.id] ?? {};
        return `- ${s.batch.code} (库号 ${s.code}) | 等级:${s.grade} | 可用:${s.avail}t (入${s.qtyIn}/出${s.qtyOut}/锁${s.qtyLock}) | 库位:${s.location ?? '—'} | 报告值: DCDA=${v.DCDA ?? '—'}% CA=${v.CA ?? '—'}ppm MEL=${v.MEL ?? '—'}ppm LOD=${v.LOD ?? '—'}%`;
      }),
      `【已放行批次与 COA（最近 ${releasedBatches.length} 批）】`,
      ...releasedBatches.slice(0, 20).map((b) => {
        const v = reportableValues[b.id] ?? {};
        const coa = b.coas[0];
        return `- ${b.code} | 放行等级:${b.finalGrade ?? coa?.grade ?? b.targetGrade} | 生产日期:${fmtYmd(b.prodDate)} | COA:${coa?.no ?? '—'} | DCDA:${v.DCDA ?? '—'}% CA:${v.CA ?? '—'}ppm MEL:${v.MEL ?? '—'}ppm LOD:${v.LOD ?? '—'}% NTU:${v.NTU ?? '—'}`;
      }),
      '【客户专用规格】',
      ...customers.map((c) => {
        const lims = c.limits
          .map((l) => `${l.paramCode}${l.limitLow !== null ? `≥${l.limitLow}` : ''}${l.limitHigh !== null ? `≤${l.limitHigh}` : ''}`)
          .join(', ');
        return `- ${c.shortName}(${c.code}, ${c.name}) | 要求等级:${c.requiredGrade} | 专规:${lims}`;
      }),
      `【您本人的出库单（共 ${myOrders.length} 张）】`,
      ...(myOrders.length
        ? myOrders.map((o) => {
            const qty = o.lines.reduce((s, l) => s + l.qty, 0);
            const lots = o.lines.map((l) => `${l.stockLot.batch.code}(${l.qty}t)`).join('、');
            return `- ${o.code} | 客户:${o.customerName} | 状态:${o.status} | 合计:${fmtTon(qty)}t | 明细:${lots} | 申请:${fmtYmd(o.requestedAt)}`;
          })
        : ['- 暂无您提交的出库单']),
    ].join('\n');
  }

  /* ---------- 4. 化验员：待检任务 + 规格限值 + GB/T 8170 修约规则 ---------- */
  if (user.role === '化验员') {
    const { params, specVersion, specIndex, pendingBatches, evals, pendingRawLots, rawMaterials } = await getAiAnalystSnapshot();
    return [
      header,
      `【数据范围】化验员视角：包含待检/检验中/退回/复检任务、成品规格（${specVersion.code} ${specVersion.version}）、原料标准与 GB/T 8170 修约规则。`,
      '【GB/T 8170 修约值比较法要点】先按项目规定修约位数进行「四舍六入五成双」修约，再与规格限比较判定合格/预警/超标（例如 99.6951 修约至两位小数为 99.70，满足 ≥99.70）。降级建议指未达目标等级但仍满足更低等级标准（非 OOS）；只有未达最低等级（合格品）标准才触发 OOS。',
      `【待处理成品检验任务（${pendingBatches.length} 批）】`,
      ...(pendingBatches.length
        ? pendingBatches.map((b) => {
            const ev = evals[b.id];
            const blk = ev?.blocker?.fails.map((f) => `${f.name}:${f.value}(差${f.gap ?? ''})`).join('、') || '';
            return `- ${b.code} | 状态:${b.status} | 目标:${b.targetGrade} | 当前定级:${ev?.achieved ?? '待检'}(${ev?.verdict ?? '待检'}) | ${b.workshop}${b.shift}班 | 日期:${fmtYmd(b.prodDate)}${blk ? ` | 卡级:${blk}` : ''}`;
          })
        : ['- 当前无待处理成品检验任务']),
      `【待处理原料检测任务（${pendingRawLots.length} 条）】`,
      ...(pendingRawLots.length
        ? pendingRawLots.map((r) => `- ${r.code} (${r.material.name}) | 状态:${r.status} | 日期:${fmtYmd(r.prodDate)} | 班次:${r.shift ?? '—'}`)
        : ['- 当前无待处理原料检测任务']),
      buildSpecMatrixSummary(params, specIndex),
      '【原料检验标准】',
      ...rawMaterials.map((m) => {
        const ps = m.params.map((p) => `${p.name}(${p.direction === 'ge' ? `≥${p.limitLow}` : `≤${p.limitHigh}`}${p.unit})`).join('；');
        return `- ${m.name}(${m.code}): ${ps}`;
      }),
    ].join('\n');
  }

  /* ---------- 5 & 6. QC&QA 经理 / 化验室主任：完整质量视角（经理额外含库存） ---------- */
  const isManager = user.role === 'QC&QA经理';
  const snap = await getAiQualitySnapshot(isManager);
  const { params, specVersion, specIndex, batches, values, evals, oosRows, rawLots, stockLots, pendingShips } = snap;

  const tested = batches.filter((b) => evals[b.id]?.verdict !== '待检');
  const passed = tested.filter((b) => evals[b.id]?.verdict === '合格');
  const downgraded = tested.filter((b) => evals[b.id]?.verdict === '降级建议');
  const released = batches.filter((b) => b.status === '已放行');
  const pendingReview = batches.filter((b) => b.status === '待审核');
  const pendingRelease = batches.filter((b) => b.status === '待放行');
  const openOos = oosRows.filter((o) => o.status !== '已关闭');

  const gradeCounts: Record<string, number> = Object.fromEntries(GRADES.map((g) => [g, 0]));
  for (const b of tested) {
    const g = b.finalGrade ?? evals[b.id]?.achieved;
    if (g && gradeCounts[g] !== undefined) gradeCounts[g]++;
  }

  const statLines: string[] = [];
  for (const code of KEY_CODES) {
    const p = params.find((x) => x.code === code);
    if (!p) continue;
    const arr = batches.map((b) => values[b.id]?.[code]).filter((v): v is number => typeof v === 'number');
    const st = stats(arr);
    if (!st) continue;
    const spec = getSpec(specIndex, '优级品', code);
    const cap = st.n >= 2 ? capability(p, spec, arr) : null;
    const lvl = cap ? capabilityLevel(cap.Cpk).label : '样本不足/不适用';
    const capStr = cap
      ? [
          cap.Cp !== undefined ? `Cp=${cap.Cp.toFixed(2)}` : null,
          cap.CPU !== undefined ? `CPU=${cap.CPU.toFixed(2)}` : null,
          cap.CPL !== undefined ? `CPL=${cap.CPL.toFixed(2)}` : null,
          `Cpk=${cap.Cpk.toFixed(2)}(${lvl})`,
        ].filter(Boolean).join(' ')
      : '—';
    statLines.push(
      `- ${p.name}(${code}): n=${st.n}, 均值=${st.mean.toFixed(p.showDigits)}${p.unit}, 范围=${st.min.toFixed(p.showDigits)}~${st.max.toFixed(p.showDigits)}, SD=${st.n >= 2 ? st.sd.toFixed(p.showDigits + 1) : '—'}, 优级品能力[${capStr}]`,
    );
  }

  const rawDone = rawLots.filter((l) => l.status === '合格' || l.status === '不合格');
  const rawOk = rawDone.filter((l) => l.status === '合格').length;
  const rawAbnormal = rawLots.filter(
    (l) => l.status === '不合格' || l.results.some((r) => r.verdict === '超标' || r.verdict === '预警'),
  );

  const sections = [
    header,
    `【质量总览（最近 ${batches.length} 批，规格 ${specVersion.code} ${specVersion.version}）】`,
    `- 已检 ${tested.length} 批；已放行 ${released.length} 批；待审核 ${pendingReview.length} 批（${pendingReview.map((b) => b.code).join('、') || '无'}）；待放行 ${pendingRelease.length} 批（${pendingRelease.map((b) => b.code).join('、') || '无'}）`,
    `- 一次达标率：${tested.length ? ((passed.length / tested.length) * 100).toFixed(1) : '—'}%（达标 ${passed.length}/${tested.length}）；降级建议 ${downgraded.length} 批（${downgraded.slice(0, 6).map((b) => `${b.code}:${b.targetGrade}→${evals[b.id]?.achieved ?? '—'}`).join('、') || '无'}）`,
    `- 等级分布：${Object.entries(gradeCounts).filter(([, c]) => c > 0).map(([g, c]) => `${g}×${c}`).join('，')}`,
    '【成品关键指标统计与优级品过程能力（仅 isReportable=true）】',
    ...statLines,
    `【OOS 调查汇总（共 ${oosRows.length} 起，未关闭 ${openOos.length} 起）】`,
    ...(oosRows.length
      ? oosRows.map((o) => `- ${o.no} | 批号:${o.batch.code} | ${o.paramName}=${o.originalValue}${o.unit} (标准 ${o.specText}) | 状态:${o.status}(${o.phase}) | 根因:${o.causeCategory ?? '调查中'} | 经理决定:${o.decision ?? '待决定'} | 日期:${fmtYmd(o.foundAt)}`)
      : ['- 暂无 OOS 记录']),
    `【原料检测汇总（最近 ${rawLots.length} 条，已审 ${rawDone.length} 条，合格率 ${rawDone.length ? ((rawOk / rawDone.length) * 100).toFixed(1) : '—'}%）】`,
    ...(rawAbnormal.length
      ? rawAbnormal.slice(0, 12).map((l) => {
          const ab = l.results.filter((r) => r.verdict === '超标' || r.verdict === '预警').map((r) => `${r.param.name}=${r.value}${r.param.unit}[${r.verdict}]`).join('、');
          return `- ${l.code}(${l.material.name}) | 日期:${fmtYmd(l.prodDate)} | 状态:${l.status} | 处置:${l.disposition ?? '待审'} | 异常:${ab || '无'}`;
        })
      : ['- 近期原料无超标或预警']),
    buildSpecMatrixSummary(params, specIndex),
  ];

  if (isManager) {
    const totalAvail = stockLots.reduce((s, l) => s + Math.max(0, l.qtyIn - l.qtyOut - l.qtyLock), 0);
    sections.push(
      `【库存概览（仅经理可见）】在库 ${stockLots.length} 批，可用总量 ${fmtTon(totalAvail)} 吨，待出库单 ${pendingShips} 张。`,
    );
  }

  return sections.join('\n');
}

export function buildSystemPrompt(user: SessionUser, liveContext: string): string {
  return `你是「${APP_NAME}」（双氰胺 QC&QA 质量数据管理系统）内置的「AI 质量助手」，由 Qwen4-Max 驱动。

【核心行为准则】
1. 回答语言：默认使用简洁、专业、条理清晰的中文回复（若用户用英文提问则用英文回复）。善用 Markdown 表格、加粗指标和要点列表呈现结论。
2. 严禁编造数据：所有批次号、检测数值、统计指标、规格限值、OOS 编号、库存吨数与订单信息，必须严格引用下方【实时系统数据】中的真实内容；若上下文中无相关数据，请明确说明，绝不猜测或虚构。
   - 下方数据只是按岗位截取的摘要，仅含报告值（isReportable=true）与近期记录。摘要中没有，不等于系统中没有：只能说「当前摘要未包含」，不得说「系统中不存在」「尚未录入」「尚未复检」。
   - OOS 的复检轮次不在摘要内。用户问及或声称复检结果时，请说明摘要未包含该值，并提示到「OOS 列表」打开对应调查单核对；不得要求重复录入，也不得建议将首检原值作废。
   - 不确定菜单名称时只说明业务环节，不要编造菜单名称。
3. 严格只读：你只能分析、查询和解答，**绝对不能**修改数据库、录入结果、审核、放行批次、关闭 OOS、发货或绕过电子签名。若用户要求执行写操作，请清晰指引其前往对应菜单页面并按合规流程完成电子签名操作。
4. 严格角色隔离：当前服务角色为「${user.role}」。严禁透露超出该角色权限范围的任何信息（例如：系统管理员无任何质量/库存数据；销售人员仅限已放行批次、正式报告值、可用库存及本人订单；仓库管理员无内部 OOS 与原料化验数据）。
5. 统计学严谨性：双氰胺多数指标为单侧规格（≤ 用 CPU，≥ 用 CPL，不存在 Cp），仅熔点为双侧区间规格才计算 Cp；样本数 N<2 时不计算过程能力。

【实时系统数据（已按 ${user.role} 权限隔离）】
${liveContext}`;
}
