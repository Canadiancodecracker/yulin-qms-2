import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { Card, Kpi, PageTitle, Tag, Hint, fmtDateTime } from '@/components/ui';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  await requirePermission('audit');
  const logs = await prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: 1000 });
  const total = await prisma.auditLog.count();
  const corrections = await prisma.auditLog.count({ where: { action: '数据更正' } });
  const signed = await prisma.auditLog.count({ where: { signed: true } });
  const releases = await prisma.auditLog.count({ where: { action: '批准放行' } });

  return (
    <>
      <PageTitle title="审计追踪" sub="只读记录 · 任何角色均不可修改或删除" />
      <Hint tone="bad">
        <b>数据完整性声明：</b>审计追踪为只读日志，系统<b>未提供任何修改或删除接口</b>。
        TestResult / AuditLog / WorkflowEvent / OOS / COA 均<b>禁止物理删除</b>；
        所有审计记录由服务端写入并附带服务器时间戳、IP 与设备信息，客户端无法伪造。
      </Hint>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="审计记录总数" value={total} sub="条" />
        <Kpi label="数据更正" value={corrections} sub="次（原值全部保留）" tone="warn" />
        <Kpi label="电子签名" value={signed} sub="次关键操作" tone="ok" />
        <Kpi label="放行操作" value={releases} sub="次" tone="ok" />
      </div>
      <Card title={`审计日志（显示最近 ${logs.length} 条）`} noPad>
        <TableTools tableId="tb-audit" filename="审计追踪" />
        <div className="tbwrap">
          <table className="tb" id="tb-audit">
            <thead><tr>
              <th>时间</th><th>用户</th><th>角色</th><th>操作类型</th><th>对象类型</th><th>对象</th>
              <th>原始值</th><th>修改值</th><th>原因</th><th>IP 地址</th><th>设备</th><th>电子签名</th>
            </tr></thead>
            <tbody>
              {logs.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-[11.5px]">{fmtDateTime(a.at)}</td>
                  <td>{a.actorName}</td>
                  <td className="text-[11.5px]">{a.actorRole}</td>
                  <td><b>{a.action}</b></td>
                  <td className="text-[11.5px]">{a.targetType}</td>
                  <td className="font-mono text-[11.5px]">{a.targetRef}</td>
                  <td className={`font-mono ${a.action === '数据更正' ? 'text-bad' : ''}`}>{a.oldValue ?? '—'}</td>
                  <td className={`font-mono ${a.action === '数据更正' ? 'text-ok' : ''}`}>{a.newValue ?? '—'}</td>
                  <td className="text-[11.5px]">{a.reason ?? '—'}</td>
                  <td className="font-mono text-[11px]">{a.ip ?? '—'}</td>
                  <td className="text-[11px]">{a.device ?? '—'}</td>
                  <td>{a.signed ? <Tag tone="ok">已签名</Tag> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
