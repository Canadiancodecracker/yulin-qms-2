import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { listOrders, orderQty } from '@/lib/stock';
import { can, SHIPMENT_STATUS } from '@/lib/constants';
import { Card, PageTitle, Empty, Hint, fmtDateTime } from '@/components/ui';
import { Icon, VerdictBadge } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function OrdersPage({
  searchParams,
}: { searchParams: { s?: string } }) {
  const u = await requirePermission('stockView');
  const seeAll = can(u.role, 'stockAll');
  const status = SHIPMENT_STATUS.includes(searchParams.s as never) ? searchParams.s : undefined;
  const orders = await listOrders({ mineOnly: seeAll ? undefined : u.id, status, take: 300 });

  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-[4px] border text-[12.5px] whitespace-nowrap ${
      on ? 'border-pri bg-pri-soft text-pri font-semibold' : 'border-line bg-white hover:border-pri'}`;

  return (
    <>
      <div className="mb-1">
        <Link href="/stock" className="text-pri text-[12.5px] hover:underline">← 仓库</Link>
      </div>
      <PageTitle
        title={seeAll ? '出库单' : '我的出库单'}
        sub={`共 ${orders.length} 张`}
      />

      {!seeAll && (
        <Hint>
          这里只列<b>您自己提交</b>的出库单。业务员之间的客户与发货情况互相不可见。
        </Hint>
      )}

      <Card noPad>
        <div className="bd flex flex-wrap gap-2 items-center">
          <span className="text-[12px] text-ink-3 mr-1">状态</span>
          <Link href="/stock/orders" className={chip(!status)}>全部</Link>
          {SHIPMENT_STATUS.map((s) => (
            <Link key={s} href={`/stock/orders?s=${s}`} className={chip(status === s)}>{s}</Link>
          ))}
        </div>
      </Card>

      <Card title={
        <span className="inline-flex items-center gap-2"><Icon name="shipout" size={19} />出库单列表</span>
      } noPad>
        {orders.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>出库单号</th><th>客户</th><th className="num">数量</th><th className="num">批数</th>
                <th>业务员</th><th>提交时间</th><th>发货人</th><th>发货时间</th>
                <th>车号</th><th>状态</th>
              </tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className={['已撤回', '已驳回'].includes(o.status) ? 'opacity-60' : ''}>
                    <td>
                      <Link href={`/stock/orders/${o.code}`}
                            className="text-pri font-mono font-semibold hover:underline">{o.code}</Link>
                    </td>
                    <td><b>{o.customerName}</b></td>
                    <td className="num font-mono font-semibold">{orderQty(o).toFixed(3)}</td>
                    <td className="num font-mono">{o.lines.length}</td>
                    <td className="text-[12px]">{o.requestedBy.name}</td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(o.requestedAt)}</td>
                    <td className="text-[12px]">{o.shippedBy?.name ?? '—'}</td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(o.shippedAt) || '—'}</td>
                    <td className="font-mono text-[11.5px]">{o.vehicleNo ?? '—'}</td>
                    <td><VerdictBadge verdict={o.status} size="sm" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>这个条件下还没有出库单</Empty>}
      </Card>
    </>
  );
}
