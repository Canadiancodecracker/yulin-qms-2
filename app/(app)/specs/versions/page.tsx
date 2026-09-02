import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { Card, PageTitle, Tag, Hint, Stepper, fmtDate } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Versions() {
  await requirePermission('specView');
  const versions = await prisma.specificationVersion.findMany({
    orderBy: { effectiveFrom: 'desc' },
    include: { product: true, _count: { select: { batches: true, specs: true } } },
  });

  return (
    <>
      <PageTitle title="规格版本管理" />
      <Hint>
        历史批次<b>永久对应其判定时使用的规格版本</b>；新版本不覆盖历史批次的判定结果。
        每个批次的 specVersionId 在创建时固化，趋势图在版本切换处会分段绘制规格线。
      </Hint>
      <Card title="规格版本" noPad>
        <table className="tb">
          <thead><tr><th>规格编号</th><th>产品</th><th>版本</th><th>生效日期</th><th>失效日期</th>
            <th>批准人</th><th>批准日期</th><th>来源单据</th><th>状态</th>
            <th className="num">规格条目</th><th className="num">关联批次</th><th>操作</th></tr></thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id} className={v.status === '已失效' ? 'opacity-60' : ''}>
                <td className="font-mono">{v.code}</td>
                <td>{v.product.name}</td>
                <td><b>{v.version}</b></td>
                <td className="font-mono">{fmtDate(v.effectiveFrom)}</td>
                <td className="font-mono">{fmtDate(v.effectiveTo)}</td>
                <td>{v.approvedBy}</td>
                <td className="font-mono">{fmtDate(v.approvedAt)}</td>
                <td className="font-mono text-[11px]">{v.sourceForm ?? '—'}</td>
                <td><Tag tone={v.status === '现行有效' ? 'ok' : 'mute'}>{v.status}</Tag></td>
                <td className="num">{v._count.specs}</td>
                <td className="num">{v._count.batches}</td>
                <td>{v.status === '现行有效' ? <Link href="/specs" className="btn btn-sm">查看矩阵</Link> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="规格变更流程">
        <Stepper steps={['提出变更', '影响评估', 'QC&QA经理批准', '设定生效日期', '新版本生效', '旧版本归档']} current={2} />
        <Hint>规格变更须电子签名；变更记录进入审计追踪且不可删除。历史批次继续按其绑定的旧版本判定。</Hint>
      </Card>
    </>
  );
}
