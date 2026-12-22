/* ============================================================
   AI 质量智能体 —— 只读工具集
   ------------------------------------------------------------
   大模型自己决定查什么，但「能查什么」由这里说了算：
     1. 每个工具绑定一个岗位权限，直接用 constants.ts 的权限表，
        没有权限的工具不会发给模型；模型硬要调用，服务端照样拒绝；
     2. 只有查询，没有任何写库、审核、放行、发货工具；
     3. 修约、判定、定级、统计一律由 engine.ts 计算，不让模型心算；
     4. 每次调用都返回来源页面，使用者可以点过去核对原始记录。
   ============================================================ */

import 'server-only';
import type { SessionUser } from './auth';
import { prisma } from './db';
import { can, GRADES, BATCH_STATUS, RAW_STATUS, type Permission, type Role } from './constants';
import {
  getParams, getSpecIndex, getCurrentSpecVersion, getReportValuesBulk, evaluateBatches, getSeries,
} from './queries';
import {
  judge, roundGB, getSpec, specText, formatValue, capability, capabilityLevel, stats, imr, nelson, matchCustomer,
  type ParamDef,
} from './engine';
import { available, onHand } from './stock-calc';
import { listOrders, listMoves, orderQty } from './stock';

type Args = Record<string, unknown>;
export interface ToolSource { label: string; href: string }
export interface ToolResult { summary: string; sources: ToolSource[]; data: unknown }

interface ToolDef {
  name: string;
  title: string;                    // 界面上显示的步骤名
  description: string;              // 给模型看的说明
  allow: (role: Role) => boolean;
  properties: Record<string, unknown>;
  required?: string[];
  run: (user: SessionUser, args: Args) => Promise<ToolResult>;
}

/* ---------- 小工具 ---------- */
const has = (p: Permission) => (role: Role) => can(role, p);
const isQuality = (role: Role) => can(role, 'specView');
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const ymdhm = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 16);
const ton = (n: number) => Number(n.toFixed(3));
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const DAY = 86400000;

function limitOf(v: unknown, dflt: number, max: number) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : dflt;
}

/** 模型可能传代码、中文名或简称，统一对应到检验项目 */
export function findParam(params: ParamDef[], input: unknown): ParamDef | undefined {
  const s = str(input);
  if (!s) return undefined;
  return params.find((p) => p.code === s.toUpperCase())
    ?? params.find((p) => p.name === s)
    ?? params.find((p) => p.name.includes(s) || s.includes(p.name));
}

const batchLink = (user: SessionUser, code: string): ToolSource => ({
  label: `批次 ${code}`,
  href: isQuality(user.role) ? `/batches/${code}?tab=results` : `/sales?code=${encodeURIComponent(code)}`,
});
const none = (message: string, sources: ToolSource[] = []): ToolResult =>
  ({ summary: '无匹配记录', sources, data: { found: false, message } });

const PENDING_LAB = ['待取样', '已取样', '待分配', '检验中', '已退回', '复检中'];

/* ============================================================
   工具定义
   ============================================================ */
const TOOLS: ToolDef[] = [
  {
    name: 'search_batches',
    title: '查询批次',
    description:
      '按状态、判定、等级或批号关键字查询成品批次，返回自动定级结果和卡级项。不传条件时返回最近批次与各状态数量。'
      + '「待处理」= 化验室还没做完的批次。销售岗位只能查到已放行批次。',
    allow: (r) => isQuality(r) || can(r, 'customerMatch'),
    properties: {
      status: { type: 'string', enum: [...BATCH_STATUS, '待处理'] },
      verdict: { type: 'string', enum: ['合格', '降级建议', 'OOS', '待检'], description: '相对目标等级的系统判定' },
      grade: { type: 'string', enum: [...GRADES], description: '已放行批次按最终等级，其余按系统判定等级' },
      keyword: { type: 'string', description: '批号中的一段' },
      limit: { type: 'integer', description: '默认 20，最多 40' },
    },
    async run(user, a) {
      const quality = isQuality(user.role);
      const status = str(a.status);
      const where: Record<string, unknown> = {};
      if (!quality) where.status = '已放行';
      else if (status === '待处理') where.status = { in: PENDING_LAB };
      else if (status) where.status = status;
      if (str(a.keyword)) where.code = { contains: str(a.keyword) };
      if (!quality && status && status !== '已放行')
        return none('当前岗位只能查询已放行批次。', [{ label: '批号查询', href: '/sales' }]);

      const rows = await prisma.batch.findMany({
        where, orderBy: { prodDate: 'desc' },
        include: { coas: { select: { no: true }, take: 1 } },
      });
      const evals = await evaluateBatches(rows);
      const all = rows.map((b) => {
        const ev = evals[b.id];
        return {
          批号: b.code, 状态: b.status, 目标等级: b.targetGrade,
          等级: b.finalGrade ?? ev.achieved,
          ...(quality ? {
            系统判定: ev.verdict,
            卡级项: ev.verdict === '合格' || !ev.blocker ? undefined
              : ev.blocker.fails.map((f) => `${f.name} ${f.value}${f.unit}，${ev.blocker!.grade}要求${f.spec}`),
            车间班次: `${b.workshop}${b.shift}班`,
          } : { COA: b.coas[0]?.no ?? null }),
          数量吨: b.quantityTon, 生产日期: ymd(b.prodDate),
        };
      }).filter((b) => (!str(a.grade) || b.等级 === str(a.grade))
        && (!str(a.verdict) || !quality || (b as { 系统判定?: string }).系统判定 === str(a.verdict)));

      const byStatus: Record<string, number> = {};
      for (const b of all) byStatus[b.状态] = (byStatus[b.状态] ?? 0) + 1;
      const shown = all.slice(0, limitOf(a.limit, 20, 40));
      return {
        summary: `${all.length} 批`,
        sources: shown.length && shown.length <= 4
          ? shown.map((b) => batchLink(user, b.批号))
          : [quality ? { label: '样品历史', href: '/samples/history' } : { label: '批号查询', href: '/sales' }],
        data: { 总数: all.length, 各状态数量: byStatus, 返回条数: shown.length, 批次: shown },
      };
    },
  },

  {
    name: 'get_batch_detail',
    title: '读取批次检测记录',
    description:
      '读取一个批次的检测结果。质量岗位可看到每一轮检测（首检、复检、更正）、是否报告值、逐项判定和定级；销售岗位只返回已放行批次的 COA 报告值。',
    allow: (r) => isQuality(r) || can(r, 'customerMatch'),
    properties: { batch_code: { type: 'string', description: '完整批号，如 NX-2026-S1-P029' } },
    required: ['batch_code'],
    async run(user, a) {
      const quality = isQuality(user.role);
      const code = str(a.batch_code);
      const b = await prisma.batch.findUnique({
        where: { code },
        include: {
          coas: { select: { no: true, grade: true } }, specVersion: { select: { code: true, version: true } },
          results: { include: { analyst: { select: { name: true } } }, orderBy: [{ paramCode: 'asc' }, { round: 'asc' }] },
          oos: { select: { no: true, status: true, phase: true } },
        },
      });
      /* 未放行与不存在返回同一句话，避免向销售泄露未放行批次的存在 */
      if (!b || (!quality && b.status !== '已放行'))
        return none(quality ? `系统中没有批号 ${code}。` : `未查询到批号 ${code} 的已放行记录。`,
          quality ? [] : [{ label: '批号查询', href: '/sales' }]);

      const [params, idx] = await Promise.all([getParams(b.productId), getSpecIndex(b.specVersionId)]);
      const ev = (await evaluateBatches([b], params))[b.id];
      const grade = quality ? b.targetGrade : (b.finalGrade ?? b.targetGrade);
      const rows = b.results.filter((r) => quality || r.isReportable);
      const items = params.flatMap((p) => rows.filter((r) => r.paramCode === p.code).map((r) => {
        const raw = r.textValue ?? r.rawValue;
        const spec = getSpec(idx, grade, p.code);
        const j = judge(p, raw, spec);
        return {
          项目: p.name,
          结果: j.rounded !== undefined && !quality ? j.rounded.toFixed(p.roundDigits) : formatValue(p, raw),
          单位: p.unit || undefined, [`${grade}要求`]: specText(p, spec), 判定: j.verdict,
          ...(quality ? {
            轮次: `第${r.round}轮·${r.resultType}`, 报告值: r.isReportable, 检验人: r.analyst.name,
          } : {}),
        };
      }));
      return {
        summary: quality ? `${items.length} 条检测记录，${b.status}` : `${items.length} 项报告值`,
        sources: [batchLink(user, b.code), ...(quality ? b.oos.map((o) => ({ label: o.no, href: `/oos/${o.no}` })) : [])],
        data: {
          批号: b.code, 状态: b.status, 生产日期: ymd(b.prodDate), 数量吨: b.quantityTon,
          目标等级: b.targetGrade, 最终等级: b.finalGrade, COA: b.coas.map((c) => c.no),
          ...(quality ? {
            规格版本: `${b.specVersion.code} ${b.specVersion.version}`,
            系统判定等级: ev.achieved, 系统判定: ev.verdict,
            逐等级结论: ev.detail.map((d) => ({
              等级: d.grade, 满足: d.ok,
              不符合: d.fails.map((f) => `${f.name} ${f.value}${f.unit}（要求${f.spec}）`),
              缺项: d.missing.map((m) => m.name),
            })),
            OOS: b.oos,
          } : {}),
          检测结果: items,
        },
      };
    },
  },

  {
    name: 'list_oos',
    title: '查询 OOS 列表',
    description: '查询超标（OOS）调查单，可只看未关闭的，也可按检验项目筛选。返回首检值、规格、阶段、根因和处理决定。',
    allow: isQuality,
    properties: {
      only_open: { type: 'boolean', description: 'true = 只看未关闭' },
      param: { type: 'string', description: '检验项目代码或名称，如 DCDA' },
    },
    async run(_user, a) {
      const p = findParam(await getParams(), a.param);
      const rows = await prisma.oOS.findMany({
        where: { ...(a.only_open === true ? { status: { not: '已关闭' } } : {}), ...(p ? { paramCode: p.code } : {}) },
        orderBy: { foundAt: 'desc' }, take: 30,
        include: { batch: { select: { code: true, status: true } }, owner: { select: { name: true } } },
      });
      return {
        summary: `${rows.length} 起`,
        sources: rows.length && rows.length <= 4
          ? rows.map((o) => ({ label: o.no, href: `/oos/${o.no}` })) : [{ label: 'OOS 列表', href: '/oos' }],
        data: rows.map((o) => ({
          编号: o.no, 批号: o.batch.code, 批次状态: o.batch.status, 项目: o.paramName,
          首检值: `${o.originalValue}${o.unit}`, 规格: o.specText, 状态: o.status, 阶段: o.phase,
          负责人: o.owner.name, 根因: o.causeCategory, 决定: o.decision, 发现日期: ymd(o.foundAt),
        })),
      };
    },
  },

  {
    name: 'get_oos_evidence',
    title: '汇集 OOS 调查证据',
    description:
      '汇集一起 OOS 的全部调查证据：各轮检测值与判定、已做的调查步骤、同批其他项目、同车间前后批次、投产前后的原料异常、同项目历史 OOS，以及系统检查出的证据缺口。'
      + '回答 OOS 原因、复检结果、下一步，或起草调查摘要前必须调用。',
    allow: isQuality,
    properties: { oos_no: { type: 'string', description: 'OOS 编号；不知道编号时可填批号' } },
    required: ['oos_no'],
    async run(user, a) {
      const key = str(a.oos_no);
      const o = await prisma.oOS.findFirst({
        where: { OR: [{ no: key }, { batch: { code: key } }] },
        orderBy: { foundAt: 'desc' },
        include: { batch: true, owner: { select: { name: true } }, steps: { orderBy: { at: 'asc' } } },
      });
      if (!o) return none(`没有找到编号或批号为 ${key} 的 OOS 记录。`, [{ label: 'OOS 列表', href: '/oos' }]);

      const b = o.batch;
      const [params, idx, results, history, neighbours, rawLots] = await Promise.all([
        getParams(b.productId), getSpecIndex(b.specVersionId),
        prisma.testResult.findMany({
          where: { batchId: b.id }, orderBy: [{ paramCode: 'asc' }, { round: 'asc' }],
          include: { analyst: { select: { name: true } } },
        }),
        prisma.oOS.findMany({
          where: { paramCode: o.paramCode, id: { not: o.id } }, orderBy: { foundAt: 'desc' }, take: 6,
          include: { batch: { select: { code: true, workshop: true } } },
        }),
        prisma.batch.findMany({
          where: { workshop: b.workshop, id: { not: b.id }, prodDate: { gte: new Date(+b.prodDate - 12 * DAY), lte: new Date(+b.prodDate + 12 * DAY) } },
          orderBy: { prodDate: 'asc' }, take: 8,
          include: { results: { where: { paramCode: o.paramCode, isReportable: true } } },
        }),
        prisma.rawLot.findMany({
          where: { prodDate: { gte: new Date(+b.prodDate - 5 * DAY), lte: new Date(+b.prodDate + DAY) } },
          orderBy: { prodDate: 'asc' },
          include: { material: { select: { name: true } }, results: { where: { isReportable: true }, include: { param: true } } },
        }),
      ]);
      const p = params.find((x) => x.code === o.paramCode);
      const lowest = GRADES[GRADES.length - 1];
      const rounds = results.filter((r) => r.paramCode === o.paramCode);
      const retests = rounds.filter((r) => r.round > 1);
      const closed = o.status === '已关闭';

      const gaps: string[] = [];
      if (!closed) {
        if (!retests.length) gaps.push('系统中没有复检记录');
        if (retests.length && !o.steps.some((s) => +s.at > +retests[retests.length - 1].testedAt || /复检结果|复检结论/.test(s.action + (s.note ?? ''))))
          gaps.push('复检已有结果，但调查过程中没有记录对复检结果的评估');
        if (retests.length === 1 && /双平行/.test(`${retests[0].note ?? ''}${o.steps.map((s) => s.note ?? '').join('')}`))
          gaps.push('批准的是双平行复检，系统只有 1 个复检值，未见两份平行样各自的原始值');
        if (retests.length && !retests.some((r) => r.isReportable))
          gaps.push('复检值不是报告值，报告值仍为首检值；是否采用需由 QC&QA 经理作出结论后决定');
        if (!o.causeCategory) gaps.push('根因分类未填写');
        if (!o.conclusion) gaps.push('调查结论未填写');
        if (!o.decision) gaps.push('QC&QA 经理最终决定未作出');
        if (!rawLots.length) gaps.push('生产日前 5 天内没有可对应的原料检测记录');
      }

      const rawAbnormal = rawLots.filter((l) => l.status === '不合格' || l.results.some((r) => r.verdict !== '合格' && r.verdict !== '待检'));
      return {
        summary: `${rounds.length} 轮检测、${o.steps.length} 个调查步骤${closed ? '' : `、${gaps.length} 项证据缺口`}`,
        sources: [{ label: o.no, href: `/oos/${o.no}` }, batchLink(user, b.code)],
        data: {
          OOS编号: o.no, 批号: b.code, 批次状态: b.status, 目标等级: b.targetGrade, 数量吨: b.quantityTon,
          项目: o.paramName, 触发规格: o.specText, 状态: o.status, 当前阶段: o.phase, 负责人: o.owner.name,
          发现时间: ymdhm(o.foundAt), 已开启天数: closed ? undefined : Math.floor((Date.now() - +o.foundAt) / DAY),
          根因分类: o.causeCategory, 结论: o.conclusion, 最终决定: o.decision,
          各轮检测: rounds.map((r) => ({
            轮次: `第${r.round}轮·${r.resultType}`, 原始值: r.rawValue,
            修约值: p && r.rawValue !== null ? roundGB(r.rawValue, p.roundDigits).toFixed(p.roundDigits) : undefined,
            [`按${lowest}判定`]: p ? judge(p, r.rawValue, getSpec(idx, lowest, p.code)).verdict : undefined,
            是否报告值: r.isReportable, 检验人: r.analyst.name, 仪器: r.instrument, 备注: r.note,
          })),
          调查步骤: o.steps.map((s) => ({ 时间: ymdhm(s.at), 人员: s.actorName, 动作: s.action, 说明: s.note })),
          同批其他项目: params.filter((x) => x.code !== o.paramCode).flatMap((x) =>
            results.filter((r) => r.paramCode === x.code && r.isReportable).map((r) => {
              const spec = getSpec(idx, b.targetGrade, x.code);
              return { 项目: x.name, 结果: formatValue(x, r.textValue ?? r.rawValue), 目标等级要求: specText(x, spec), 判定: judge(x, r.textValue ?? r.rawValue, spec).verdict };
            })),
          [`${b.workshop}前后12天批次`]: neighbours.map((n) => ({
            批号: n.code, 生产日期: ymd(n.prodDate), 班次: n.shift, [o.paramName]: n.results[0]?.rawValue ?? null,
          })),
          生产日前后原料: {
            检测条数: rawLots.length,
            异常: rawAbnormal.map((l) => ({
              批号: l.lotNo, 原料: l.material.name, 日期: ymd(l.prodDate), 状态: l.status, 处置: l.disposition,
              异常项: l.results.filter((r) => r.verdict === '超标' || r.verdict === '预警').map((r) => `${r.param.name} ${r.value}${r.param.unit}（${r.verdict}）`),
            })),
            说明: '按日期就近列出，系统未建立原料批与成品批的投料对应关系，不能直接当作因果证据',
          },
          同项目历史OOS: history.map((h) => ({
            编号: h.no, 批号: h.batch.code, 车间: h.batch.workshop, 首检值: h.originalValue, 根因: h.causeCategory, 决定: h.decision,
          })),
          系统检查出的证据缺口: gaps,
        },
      };
    },
  },

  {
    name: 'get_specification',
    title: '查询规格限值',
    description: '查询现行有效规格中各等级的限值。不传项目时返回全部检验项目。',
    allow: (r) => isQuality(r) || can(r, 'customerMatch'),
    properties: {
      param: { type: 'string', description: '检验项目代码或名称' },
      grades: { type: 'array', items: { type: 'string', enum: [...GRADES] } },
    },
    async run(user, a) {
      const [v, params] = await Promise.all([getCurrentSpecVersion(), getParams()]);
      const idx = await getSpecIndex(v.id);
      const p = findParam(params, a.param);
      const wanted = Array.isArray(a.grades) ? GRADES.filter((g) => (a.grades as unknown[]).includes(g)) : [];
      const grades = wanted.length ? wanted : GRADES;
      return {
        summary: `${v.code} ${v.version}，${p ? p.name : `${params.length} 个项目`}`,
        sources: isQuality(user.role) ? [{ label: '产品规格矩阵', href: '/specs' }] : [],
        data: {
          规格版本: `${v.code} ${v.version}`, 说明: '「—」表示该等级不检测此项',
          限值: (p ? [p] : params).map((x) => ({
            项目: x.name, 代码: x.code, 单位: x.unit, 修约位数: x.direction === 'text' ? undefined : x.roundDigits, 方法: x.method,
            ...Object.fromEntries(grades.map((g) => [g, specText(x, getSpec(idx, g, x.code))])),
          })),
        },
      };
    },
  },

  {
    name: 'judge_value',
    title: '按 GB/T 8170 计算判定',
    description:
      '用系统判定引擎对一个数值做修约和逐等级判定。只要问题涉及某个数值是否合格、该修约成多少、能到哪一级，就必须调用本工具，不要自己计算。',
    allow: isQuality,
    properties: {
      param: { type: 'string', description: '检验项目代码或名称' },
      value: { type: 'number', description: '修约前的原始值' },
    },
    required: ['param', 'value'],
    async run(_user, a) {
      const params = await getParams();
      const p = findParam(params, a.param);
      const value = Number(a.value);
      if (!p || p.direction === 'text' || !Number.isFinite(value))
        return none('检验项目或数值无效，无法判定。');
      const v = await getCurrentSpecVersion();
      const idx = await getSpecIndex(v.id);
      const rounded = roundGB(value, p.roundDigits).toFixed(p.roundDigits);
      return {
        summary: `${value} → ${rounded}${p.unit}`,
        sources: [{ label: '产品规格矩阵', href: '/specs' }],
        data: {
          项目: p.name, 原始值: value, 修约位数: p.roundDigits, 修约值: rounded, 单位: p.unit,
          规格版本: `${v.code} ${v.version}`,
          逐等级判定: GRADES.map((g) => {
            const s = getSpec(idx, g, p.code);
            const j = judge(p, value, s);
            return { 等级: g, 要求: specText(p, s), 判定: j.verdict, 差距: j.gap };
          }),
          说明: '仅为单项判定；批次等级还取决于其他项目',
        },
      };
    },
  },

  {
    name: 'get_quality_trend',
    title: '计算趋势与过程能力',
    description:
      '计算一个检验项目最近若干批的均值、波动、过程能力和 Nelson 判异信号，仅使用报告值。单侧规格只算 CPU 或 CPL。',
    allow: has('trend'),
    properties: {
      param: { type: 'string', description: '检验项目代码或名称' },
      grade: { type: 'string', enum: [...GRADES], description: '以哪个等级的规格计算能力，默认 优级品' },
      last_n: { type: 'integer', description: '最近批数，默认 30，最多 60' },
      workshop: { type: 'string', enum: ['一车间', '二车间'] },
    },
    required: ['param'],
    async run(_user, a) {
      const params = await getParams();
      const p = findParam(params, a.param);
      if (!p || p.direction === 'text') return none('检验项目无效或为定性项目，无法统计。');
      const grade = (GRADES as readonly string[]).includes(str(a.grade)) ? str(a.grade) : '优级品';
      const all = await getSeries(p.code, { grade, workshop: str(a.workshop) || undefined });
      const s = all.slice(-limitOf(a.last_n, 30, 60));
      const vals = s.map((x) => x.value);
      const st = stats(vals);
      if (!st) return none('没有可统计的报告值。');
      const spec = getSpec(await getSpecIndex((await getCurrentSpecVersion()).id), grade, p.code);
      const cap = st.n >= 2 ? capability(p, spec, vals) : null;
      const signals = nelson(vals, imr(vals));
      const d = p.showDigits + 1;
      return {
        summary: `${st.n} 批${cap ? `，Cpk ${cap.Cpk.toFixed(2)}` : ''}，${signals.length} 个判异信号`,
        sources: [{ label: '成品 SPC 控制图', href: '/analysis/spc' }],
        data: {
          项目: p.name, 单位: p.unit, 等级: grade, 规格: specText(p, spec), 样本数: st.n,
          起止日期: [ymd(s[0].prodDate), ymd(s[s.length - 1].prodDate)],
          均值: st.mean.toFixed(d), 标准差: st.sd.toFixed(d), 最小: st.min, 最大: st.max,
          过程能力: cap ? {
            Cp: cap.Cp?.toFixed(2), CPU: cap.CPU?.toFixed(2), CPL: cap.CPL?.toFixed(2),
            Cpk: cap.Cpk.toFixed(2), 评价: capabilityLevel(cap.Cpk).label, 说明: cap.note,
          } : null,
          判异信号: signals.slice(-10).map((x) => ({ 批号: s[x.index].batchCode, 规则: x.text })),
          最近10批: s.slice(-10).map((x) => ({ 批号: x.batchCode, 日期: ymd(x.prodDate), 值: x.value, 判定: x.verdict })),
        },
      };
    },
  },

  {
    name: 'query_raw_materials',
    title: '查询原料检测',
    description: '查询石灰氮、二氧化碳的原料检测记录、异常项和处置（准用、让步使用、退库处理、报废）。',
    allow: has('rawView'),
    properties: {
      status: { type: 'string', enum: [...RAW_STATUS, '待处理'], description: '「待处理」= 待检验、检验中或已退回' },
      only_abnormal: { type: 'boolean', description: 'true = 只看不合格、超标或预警' },
      limit: { type: 'integer', description: '默认 15，最多 40' },
    },
    async run(_user, a) {
      const status = str(a.status);
      const rows = await prisma.rawLot.findMany({
        where: status === '待处理' ? { status: { in: ['待检验', '检验中', '已退回'] } } : status ? { status } : {},
        orderBy: { prodDate: 'desc' },
        include: { material: { select: { name: true } }, results: { where: { isReportable: true }, include: { param: true } } },
      });
      const bad = (l: (typeof rows)[number]) => l.results.filter((r) => r.verdict === '超标' || r.verdict === '预警');
      const all = a.only_abnormal === true ? rows.filter((l) => l.status === '不合格' || bad(l).length) : rows;
      const shown = all.slice(0, limitOf(a.limit, 15, 40));
      return {
        summary: `${all.length} 条`,
        sources: [{ label: '原料检测记录', href: '/raw/list' }],
        data: {
          总数: all.length, 返回条数: shown.length,
          记录: shown.map((l) => ({
            记录号: l.code, 原料: l.material.name, 日期: ymd(l.prodDate), 班次: l.shift, 状态: l.status, 处置: l.disposition,
            结果: l.results.filter((r) => r.value !== null).map((r) => `${r.param.name} ${r.value}${r.param.unit}（${r.verdict}）`),
            审核意见: l.reviewNote,
          })),
        },
      };
    },
  },

  {
    name: 'query_stock',
    title: '查询成品库存',
    description:
      '查询成品库存。返回合计、按等级汇总和逐批明细；可用量 = 入库量 − 已出库量 − 已预留量。合计已由系统算好，直接引用，不要自己相加。',
    allow: has('stockView'),
    properties: {
      grade: { type: 'string', enum: [...GRADES] },
      status: { type: 'string', enum: ['在库', '冻结'], description: '冻结库存仅仓库和经理可查' },
    },
    async run(user, a) {
      const full = can(user.role, 'stockAll');
      const status = full && str(a.status) ? str(a.status) : full ? { in: ['在库', '冻结'] } : '在库';
      const rows = (await prisma.stockLot.findMany({
        where: { status, ...(str(a.grade) ? { grade: str(a.grade) } : {}) },
        orderBy: { inAt: 'asc' }, include: { batch: { select: { code: true } } },
      })).filter((l) => full || available(l) > 0);
      /* 冻结的货不能卖，不计入可用量 */
      const avail = (l: (typeof rows)[number]) => (l.status === '在库' ? available(l) : 0);
      const byGrade: Record<string, { 批数: number; 可用吨: number }> = {};
      for (const l of rows) {
        const g = (byGrade[l.grade] ??= { 批数: 0, 可用吨: 0 });
        g.批数 += 1; g.可用吨 = ton(g.可用吨 + avail(l));
      }
      const total = ton(rows.reduce((s, l) => s + avail(l), 0));
      return {
        summary: `${rows.length} 批，可用 ${total} 吨`,
        sources: [{ label: '仓库总览', href: '/stock' }],
        data: {
          批数: rows.length, 可用合计吨: total, 按等级: byGrade,
          明细: rows.slice(0, 40).map((l) => ({
            批号: l.batch.code, 库存编号: l.code, 等级: l.grade, 可用吨: avail(l), 库位: l.location,
            ...(full ? { 状态: l.status, 在库吨: onHand(l), 已预留吨: ton(l.qtyLock), 入库日期: ymd(l.inAt) } : {}),
          })),
        },
      };
    },
  },

  {
    name: 'query_shipment_orders',
    title: '查询出库单',
    description: '查询出库单及其批次明细和合计吨数。销售岗位只能查到自己提交的出库单。',
    allow: has('stockView'),
    properties: { status: { type: 'string', enum: ['待出库', '已出库', '已撤回', '已驳回'] } },
    async run(user, a) {
      const rows = await listOrders({
        mineOnly: can(user.role, 'stockAll') ? undefined : user.id, status: str(a.status) || undefined, take: 30,
      });
      return {
        summary: `${rows.length} 张`,
        sources: rows.length && rows.length <= 4
          ? rows.map((o) => ({ label: o.code, href: `/stock/orders/${o.code}` })) : [{ label: '出库单', href: '/stock/orders' }],
        data: {
          张数: rows.length, 合计吨: ton(rows.reduce((s, o) => s + orderQty(o), 0)),
          出库单: rows.map((o) => ({
            单号: o.code, 客户: o.customerName, 状态: o.status, 合计吨: orderQty(o), 申请日期: ymd(o.requestedAt),
            下单人: o.requestedBy.name, 明细: o.lines.map((l) => `${l.stockLot.batch.code} ${l.qty}吨`),
            驳回或撤回原因: o.rejectReason,
          })),
        },
      };
    },
  },

  {
    name: 'query_stock_moves',
    title: '查询库存流水',
    description: '查询最近的库存变动流水（入库、预留、释放预留、出库、盘点调整、冻结、解冻）。',
    allow: has('stockAll'),
    properties: { limit: { type: 'integer', description: '默认 15，最多 50' } },
    async run(_user, a) {
      const rows = await listMoves({ take: limitOf(a.limit, 15, 50) });
      return {
        summary: `${rows.length} 条`,
        sources: [{ label: '库存流水台账', href: '/stock/moves' }],
        data: rows.map((m) => ({
          时间: ymdhm(m.at), 批号: m.stockLot.batch.code, 类型: m.type, 变动吨: m.qty, 余额吨: m.balance, 单据: m.refCode, 操作人: m.actorName,
        })),
      };
    },
  },

  {
    name: 'match_customer_spec',
    title: '比对客户专用规格',
    description: '按客户专用规格逐项比对已放行批次，并给出当前可用库存。不传客户时返回客户清单及其要求。',
    allow: has('customerMatch'),
    properties: {
      customer: { type: 'string', description: '客户名称、简称或编号' },
      batch_code: { type: 'string', description: '只比对某一批；不传则比对全部已放行批次' },
    },
    async run(user, a) {
      const [params, customers] = await Promise.all([
        getParams(), prisma.customer.findMany({ where: { active: true }, include: { limits: true }, orderBy: { code: 'asc' } }),
      ]);
      const src = [{ label: '客户适配查询', href: '/sales/match' }];
      const q = str(a.customer);
      const c = q ? customers.find((x) => x.code === q.toUpperCase() || x.name.includes(q) || x.shortName.includes(q) || q.includes(x.shortName)) : undefined;
      const limitText = (l: { paramCode: string; limitLow: number | null; limitHigh: number | null }) =>
        `${params.find((p) => p.code === l.paramCode)?.name ?? l.paramCode} ${[l.limitLow !== null ? `≥${l.limitLow}` : '', l.limitHigh !== null ? `≤${l.limitHigh}` : ''].filter(Boolean).join(' 且 ')}`;
      if (!c)
        return {
          summary: `${customers.length} 个客户`, sources: src,
          data: { 说明: q ? `没有找到客户「${q}」` : undefined, 客户: customers.map((x) => ({ 编号: x.code, 名称: x.name, 要求等级: x.requiredGrade, 专用限值: x.limits.map(limitText) })) },
        };

      const batches = await prisma.batch.findMany({
        where: { status: '已放行', ...(str(a.batch_code) ? { code: str(a.batch_code) } : {}) },
        orderBy: { prodDate: 'desc' }, include: { stockLot: true },
      });
      if (!batches.length) return none('未查询到符合条件的已放行批次。', src);
      const values = await getReportValuesBulk(batches.map((b) => b.id));
      const maxRank = GRADES.indexOf(c.requiredGrade as (typeof GRADES)[number]);
      const rows = batches.map((b) => {
        const m = matchCustomer(params, c.limits, values[b.id] ?? {});
        const gradeOk = maxRank < 0 || (GRADES as readonly string[]).indexOf(b.finalGrade ?? b.targetGrade) <= maxRank;
        const st = b.stockLot;
        return {
          批号: b.code, 等级: b.finalGrade ?? b.targetGrade, 等级达到要求: gradeOk, 专用限值全部符合: m.ok,
          可供货: gradeOk && m.ok, 可用吨: st && st.status === '在库' ? available(st) : 0,
          不符合或缺项: m.rows.filter((r) => r.status !== '符合').map((r) => `${r.name} ${r.value ?? '缺项'}（要求${r.limitText}）`),
        };
      });
      const ok = rows.filter((r) => r.可供货);
      const sellable = ok.filter((r) => r.可用吨 > 0);
      return {
        summary: `${rows.length} 批中 ${ok.length} 批符合，${sellable.length} 批有货`,
        sources: src,
        data: {
          客户: c.name, 要求等级: c.requiredGrade, 专用限值: c.limits.map(limitText),
          比对批数: rows.length, 符合批数: ok.length, 有可用库存批数: sellable.length,
          有可用库存合计吨: ton(sellable.reduce((s, r) => s + r.可用吨, 0)),
          符合且有货: sellable, ...(str(a.batch_code) ? { 比对结果: rows } : {}),
        },
      };
    },
  },

  {
    name: 'list_accounts',
    title: '查询账号状态',
    description: '查询系统账号、角色、状态、锁定情况和首次改密情况。',
    allow: has('users'),
    properties: {},
    async run() {
      const rows = await prisma.user.findMany({
        orderBy: { createdAt: 'asc' },
        select: { loginName: true, name: true, dept: true, role: true, status: true, failedAttempts: true, lockedAt: true, mustChangePassword: true, lastLoginAt: true },
      });
      return {
        summary: `${rows.length} 个账号`,
        sources: [{ label: '用户与权限', href: '/users' }],
        data: {
          总数: rows.length, 锁定数: rows.filter((u) => u.lockedAt).length, 待首次改密数: rows.filter((u) => u.mustChangePassword).length,
          账号: rows.map((u) => ({
            登录名: u.loginName, 姓名: u.name, 部门: u.dept, 角色: u.role, 状态: u.status, 已锁定: !!u.lockedAt,
            输错次数: u.failedAttempts, 待首次改密: u.mustChangePassword, 最近登录: ymd(u.lastLoginAt),
          })),
        },
      };
    },
  },

  {
    name: 'query_audit_log',
    title: '查询审计追踪',
    description: '查询最近的审计追踪记录，可按操作类型关键字筛选。',
    allow: has('audit'),
    properties: {
      action: { type: 'string', description: '操作类型关键字，如 登录、放行、更正' },
      limit: { type: 'integer', description: '默认 15，最多 40' },
    },
    async run(user, a) {
      const where = str(a.action) ? { action: { contains: str(a.action) } } : {};
      const [total, rows] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({ where, orderBy: { at: 'desc' }, take: limitOf(a.limit, 15, 40) }),
      ]);
      const quality = isQuality(user.role);
      return {
        summary: `共 ${total} 条，返回 ${rows.length} 条`,
        sources: [{ label: '审计追踪', href: '/audit' }],
        data: {
          总数: total,
          记录: rows.map((r) => ({
            时间: ymdhm(r.at), 操作人: `${r.actorName}（${r.actorRole}）`, 操作: r.action, 对象: `${r.targetType} ${r.targetRef}`, 已签名: r.signed,
            /* 前后值里可能有检测数据，不交给系统管理员 */
            ...(quality ? { 原值: r.oldValue, 新值: r.newValue, 原因: r.reason } : {}),
          })),
        },
      };
    },
  },
];

/* ============================================================
   对外接口
   ============================================================ */
export const toolNamesFor = (role: Role) => TOOLS.filter((t) => t.allow(role)).map((t) => t.name);
export const toolTitle = (name: string) => TOOLS.find((t) => t.name === name)?.title ?? '未知工具';

/** 只把本岗位有权使用的工具交给模型 */
export function toolSchemasFor(role: Role) {
  return TOOLS.filter((t) => t.allow(role)).map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name, description: t.description,
      parameters: { type: 'object', properties: t.properties, required: t.required ?? [] },
    },
  }));
}

/** 执行工具。权限在这里再查一遍，不依赖模型「自觉」 */
export async function runTool(user: SessionUser, name: string, args: Args): Promise<ToolResult> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t || !t.allow(user.role)) return { summary: '无权限', sources: [], data: { error: `当前岗位「${user.role}」不能使用该查询。` } };
  return t.run(user, args);
}

/** 回答里出现的业务编号，逐个核对是否真的来自本轮查询或用户提问 */
const REF = /\b(?:NX|OOS|COA|OUT|WH|SHD|CO2)-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/g;
export function checkReferences(answer: string, evidence: string) {
  const refs = Array.from(new Set(answer.match(REF) ?? []));
  const missing = refs.filter((r) => !evidence.includes(r));
  return { total: refs.length, missing };
}
