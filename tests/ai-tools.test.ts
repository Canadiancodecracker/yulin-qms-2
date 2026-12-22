/* ============================================================
   AI 质量智能体 —— 工具权限与编号核对（不连数据库）
   ============================================================ */
import { describe, it, expect, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ prisma: {} }));
import { toolNamesFor, toolSchemasFor, runTool, checkReferences } from '../src/lib/ai-tools';
import { ROLES, type Role } from '../src/lib/constants';

const QUALITY = ['get_oos_evidence', 'list_oos', 'judge_value', 'query_raw_materials'];

describe('工具按岗位发放', () => {
  it('销售：没有 OOS、原料、趋势、库存流水和账号工具', () => {
    const t = toolNamesFor('销售人员');
    for (const x of [...QUALITY, 'get_quality_trend', 'query_stock_moves', 'list_accounts', 'query_audit_log']) expect(t, x).not.toContain(x);
    expect(t).toContain('match_customer_spec');
  });
  it('仓库：只有库存类工具', () => {
    expect(toolNamesFor('仓库管理员').sort()).toEqual(['query_shipment_orders', 'query_stock', 'query_stock_moves']);
  });
  it('系统管理员：只有账号与审计工具', () => {
    expect(toolNamesFor('系统管理员').sort()).toEqual(['list_accounts', 'query_audit_log']);
  });
  it('化验员：没有趋势、库存、客户与账号工具', () => {
    const t = toolNamesFor('化验员');
    for (const x of ['get_quality_trend', 'query_stock', 'match_customer_spec', 'list_accounts']) expect(t, x).not.toContain(x);
  });
  it('没有任何写操作工具', () => {
    for (const r of ROLES) for (const n of toolNamesFor(r)) expect(n).toMatch(/^(search|get|list|query|match|judge)_/);
  });
  it('模型越权调用时，服务端拒绝执行', async () => {
    for (const [role, tool] of [['销售人员', 'get_oos_evidence'], ['仓库管理员', 'get_batch_detail'], ['系统管理员', 'search_batches'], ['化验员', 'query_stock']] as [Role, string][]) {
      const r = await runTool({ id: 'x', role } as never, tool, { oos_no: 'OOS-DCDA-2026-001' });
      expect(r.summary, `${role} ${tool}`).toBe('无权限');
    }
  });
  it('工具定义完整，可直接交给模型', () => {
    for (const s of toolSchemasFor('QC&QA经理')) {
      expect(s.function.description.length).toBeGreaterThan(10);
      expect(s.function.parameters.type).toBe('object');
    }
  });
});

describe('回答中的业务编号核对', () => {
  const evidence = '{"批号":"NX-2026-S1-P029","OOS编号":"OOS-DCDA-2026-001"}';
  it('都有依据', () => {
    expect(checkReferences('批次NX-2026-S1-P029对应OOS-DCDA-2026-001，NX-2026-S1-P029待调查', evidence)).toEqual({ total: 2, missing: [] });
  });
  it('查得出编造的编号', () => {
    expect(checkReferences('另有 NX-2026-S1-P099', evidence).missing).toEqual(['NX-2026-S1-P099']);
  });
});
