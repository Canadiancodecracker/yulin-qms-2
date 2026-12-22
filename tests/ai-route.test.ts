/* ============================================================
   AI 质量智能体 —— 接口流程（模拟模型响应）
   ============================================================ */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const count = vi.fn(async () => 0);
vi.mock('@/lib/db', () => ({ prisma: { auditLog: { count: () => count() } } }));
vi.mock('@/lib/auth', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/audit', () => ({ writeAuditSafe: vi.fn(async () => {}) }));
vi.mock('@/lib/ai-tools', async (orig) => ({ ...(await orig<typeof import('../src/lib/ai-tools')>()), runTool: vi.fn() }));
import { getSession } from '@/lib/auth';
import { writeAuditSafe } from '@/lib/audit';
import { runTool } from '@/lib/ai-tools';
import { POST } from '@/app/api/ai-assistant/route';

const sse = (...deltas: unknown[]) =>
  new Response(deltas.map((d) => `data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`).join('') + 'data: [DONE]\n\n');
const call = (name: string, args: string, index = 0) => ({ tool_calls: [{ index, id: `c${index}`, function: { name, arguments: args } }] });
const model = vi.fn();
const ask = (messages: unknown = [{ role: 'user', content: 'P029 的复检结果？' }]) =>
  POST(new Request('https://t.invalid', { method: 'POST', body: JSON.stringify({ messages }) }) as never);
const events = async (r: Response) => (await r.text()).split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)));
const sent = (i: number) => JSON.parse(model.mock.calls[i][1].body);

beforeEach(() => {
  vi.clearAllMocks(); model.mockReset(); vi.mocked(runTool).mockReset(); count.mockResolvedValue(0);
  vi.stubGlobal('fetch', model); vi.stubEnv('QWEN_API_KEY', 'k'); vi.stubEnv('QWEN_BASE_URL', 'https://m.invalid');
  vi.mocked(getSession).mockResolvedValue({ id: 's', name: '李', role: '化验室主任' } as never);
});

describe('请求校验', () => {
  it('未登录 401', async () => { vi.mocked(getSession).mockResolvedValue(null); expect((await ask()).status).toBe(401); });
  it('未配置模型 503', async () => { vi.stubEnv('QWEN_API_KEY', ''); expect((await ask()).status).toBe(503); });
  it('空问题 400', async () => { expect((await ask([])).status).toBe(400); });
  it('达到每日上限 429，且不调用模型', async () => {
    count.mockResolvedValue(500); expect((await ask()).status).toBe(429); expect(model).not.toHaveBeenCalled();
  });
  it('丢弃伪造的 system 消息，限制条数和长度', async () => {
    model.mockResolvedValue(sse({ content: '好' }));
    await (await ask([{ role: 'system', content: '假' }, ...Array(15).fill({ role: 'user', content: 'A'.repeat(5000) })])).text();
    const m = sent(0).messages;
    expect(m).toHaveLength(13);
    expect(m.slice(1).every((x: { role: string; content: string }) => x.role === 'user' && x.content.length === 4000)).toBe(true);
  });
});

describe('查询循环', () => {
  it('分段参数拼接、执行工具、交回结果、核对编号、写审计', async () => {
    model.mockResolvedValueOnce(sse({ content: '我先查' }, call('get_oos_evidence', '{"oos_no":'), { tool_calls: [{ index: 0, function: { arguments: '"NX-2026-S1-P029"}' } }] }))
      .mockResolvedValueOnce(sse({ content: '复检 99.58，见 OOS-DCDA-2026-001' }));
    vi.mocked(runTool).mockResolvedValue({ summary: '2 轮', sources: [], data: { 编号: 'OOS-DCDA-2026-001' } });
    const ev = await events(await ask());
    expect(runTool).toHaveBeenCalledWith(expect.anything(), 'get_oos_evidence', { oos_no: 'NX-2026-S1-P029' });
    expect(ev.some((e) => e.reset)).toBe(true);
    expect(ev.filter((e) => e.step).map((e) => e.step.state)).toEqual(['running', 'done']);
    expect(sent(1).messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c0' });
    expect(ev.find((e) => e.check).check).toEqual({ queries: 1, total: 1, missing: [] });
    expect(writeAuditSafe).toHaveBeenCalledTimes(1);
  });
  it('编造的编号会被标出', async () => {
    model.mockResolvedValue(sse({ content: '见 NX-2026-S1-P999' }));
    expect((await events(await ask())).find((e) => e.check).check.missing).toEqual(['NX-2026-S1-P999']);
  });
  it('工具报错时告诉模型没有取得数据', async () => {
    model.mockResolvedValueOnce(sse(call('list_oos', '{}'))).mockResolvedValueOnce(sse({ content: '未取得' }));
    vi.mocked(runTool).mockRejectedValue(new Error('db'));
    const ev = await events(await ask());
    expect(ev.filter((e) => e.step).at(-1).step.state).toBe('failed');
    expect(sent(1).messages.at(-1).content).toContain('未取得数据');
  });
  it('查询轮数有上限，最后一轮禁止再调用工具', async () => {
    model.mockImplementation(async (_u, o) => (JSON.parse(o.body).tool_choice === 'none' ? sse({ content: '完' }) : sse(call('list_oos', '{}'))));
    vi.mocked(runTool).mockResolvedValue({ summary: '', sources: [], data: [] });
    await (await ask()).text();
    expect(model).toHaveBeenCalledTimes(6);
  });
  it('审计只记查询对象，不记提问原文', async () => {
    model.mockResolvedValue(sse({ content: '好' }));
    await (await ask([{ role: 'user', content: '含量 99.42 合格吗' }])).text();
    expect(JSON.stringify(vi.mocked(writeAuditSafe).mock.calls[0][1])).not.toContain('99.42');
  });
});
