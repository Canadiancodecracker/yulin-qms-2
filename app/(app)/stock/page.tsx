import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { stockSummary, listOrders, listLots, available, onHand, orderQty } from '@/lib/stock';
import { can, GRADES } from '@/lib/constants';
import { Card, PageTitle, Kpi, Empty, GradeTag, fmtDate, fmtDateTime } from '@/components/ui';
import { Icon, VerdictBadge, C } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function StockPage() {
  const u = await requirePermission('stockView');
  const s = await stockSummary();

  /* 销售只看得到自己下的单；仓库和经理看全部 */
  const seeAll = can(u.role, 'stockAll');
  const orders = await listOrders({ mineOnly: seeAll ? undefined : u.id, take: 30 });
  const pending = orders.filter((o) => o.status === '待出库');
  const recent = await listLots({ status: '在库' }, 8);

  const isSales = can(u.role, 'shipRequest');
  const isWarehouse = can(u.role, 'shipRelease');

  return (
    <>
      <PageTitle
        title="仓库"
        sub={isSales ? '挑货下单 · 我的出库单' : '成品入库 · 按单发货 · 库存台账'}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Kpi label="在库总量" value={s.totalOnHand.toFixed(1)} sub={`吨 · ${s.inStockLots} 批`} />
        <Kpi label="可挑选" value={s.totalAvail.toFixed(1)} tone="ok" sub="吨 · 未被占用" />
        <Kpi label="已被下单占用" value={s.totalLock.toFixed(1)} tone="warn" sub="吨 · 等待发货" />
        <Kpi label="累计已发出" value={s.totalOut.toFixed(1)} sub="吨" />
      </div>

      {/* ---- 大按钮：两种岗位各走各的门 ---- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {isSales && (
          <Link href="/stock/pick"
                className="flex items-center gap-3.5 px-4 py-3.5 bg-white border-2 border-pri rounded-[5px]
                           hover:shadow-sm transition">
            <Icon name="box" size={34} />
            <span>
              <span className="block text-[15px] font-semibold leading-tight">挑货下单</span>
              <span className="block text-[11.5px] text-ink-3 mt-0.5">
                可挑 {s.totalAvail.toFixed(1)} 吨
              </span>
            </span>
          </Link>
        )}
        {isWarehouse && (
          <Link href="/stock/orders?s=待出库"
                className="flex items-center gap-3.5 px-4 py-3.5 bg-white border-2 rounded-[5px]
                           hover:shadow-sm transition"
                style={{ borderColor: s.pendingOrders ? C.yellow : '#dfe3e9' }}>
            <Icon name="shipout" size={34} />
            <span>
              <span className="block text-[15px] font-semibold leading-tight">等我发货</span>
              <span className="block text-[11.5px] text-ink-3 mt-0.5">{s.pendingOrders} 张单待处理</span>
            </span>
          </Link>
        )}
        <Link href="/stock/orders"
              className="flex items-center gap-3.5 px-4 py-3.5 bg-white border border-line rounded-[5px]
                         hover:border-pri hover:shadow-sm transition">
          <Icon name="doc" size={30} />
          <span>
            <span className="block text-[14px] font-semibold leading-tight">
              {seeAll ? '出库单' : '我的出库单'}
            </span>
            <span className="block text-[11.5px] text-ink-3 mt-0.5">共 {orders.length} 张</span>
          </span>
        </Link>
        <Link href="/stock/list"
              className="flex items-center gap-3.5 px-4 py-3.5 bg-white border border-line rounded-[5px]
                         hover:border-pri hover:shadow-sm transition">
          <Icon name="warehouse" size={30} />
          <span>
            <span className="block text-[14px] font-semibold leading-tight">库存明细</span>
            <span className="block text-[11.5px] text-ink-3 mt-0.5">{s.lots} 批（含已出清）</span>
          </span>
        </Link>
        <Link href="/stock/moves"
              className="flex items-center gap-3.5 px-4 py-3.5 bg-white border border-line rounded-[5px]
                         hover:border-pri hover:shadow-sm transition">
          <Icon name="list" size={30} />
          <span>
            <span className="block text-[14px] font-semibold leading-tight">库存流水台账</span>
            <span className="block text-[11.5px] text-ink-3 mt-0.5">只增不改，永久保存</span>
          </span>
        </Link>
      </div>

      {/* ---- 按等级：销售最常问的就是"优级品还有多少" ---- */}
      <Card title={
        <span className="inline-flex items-center gap-2"><Icon name="pie" size={19} />按等级可挑数量</span>
      }>
        {s.byGrade.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {GRADES.filter((g) => s.byGrade.some((x) => x.grade === g)).map((g) => {
              const row = s.byGrade.find((x) => x.grade === g)!;
              return (
                <div key={g} className="border border-line rounded px-3 py-2.5">
                  <GradeTag grade={g} />
                  <div className="text-[21px] font-semibold tabular-nums leading-tight mt-1.5"
                       style={{ color: row.avail > 0 ? C.green : C.gray }}>
                    {row.avail.toFixed(1)}
                  </div>
                  <div className="text-[11px] text-ink-3">
                    吨可挑 · 在库 {row.onHand.toFixed(1)} · {row.lots} 批
                  </div>
                </div>
              );
            })}
          </div>
        ) : <Empty>库里还没有货 —— 检验放行后会自动入库</Empty>}
      </Card>

      {/* ---- 待办 ---- */}
      {!!pending.length && (
        <Card title={
          <span className="inline-flex items-center gap-2">
            <Icon name="shipout" size={19} />
            {isWarehouse ? '等着发的货' : '我提交的、还没发出的单'}
            <span className="text-ink-3 font-normal text-[12px]">（{pending.length}）</span>
          </span>
        } noPad>
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>出库单号</th><th>客户</th><th className="num">数量</th><th className="num">批数</th>
                <th>业务员</th><th>提交时间</th><th>状态</th>
              </tr></thead>
              <tbody>
                {pending.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/stock/orders/${o.code}`}
                            className="text-pri font-mono font-semibold hover:underline">{o.code}</Link>
                    </td>
                    <td><b>{o.customerName}</b></td>
                    <td className="num font-mono font-semibold">{orderQty(o).toFixed(3)} 吨</td>
                    <td className="num font-mono">{o.lines.length}</td>
                    <td className="text-[12px]">{o.requestedBy.name}</td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(o.requestedAt)}</td>
                    <td><VerdictBadge verdict={o.status} size="sm" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card
        title={<span className="inline-flex items-center gap-2"><Icon name="box" size={19} />最近入库</span>}
        right={<Link href="/stock/list" className="text-pri text-[12px]">全部 ›</Link>}
        noPad
      >
        {recent.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>库存编号</th><th>批号</th><th>等级</th><th>库位</th>
                <th className="num">入库</th><th className="num">在库</th><th className="num">可挑</th>
                <th>入库时间</th>
              </tr></thead>
              <tbody>
                {recent.map((l) => {
                  const av = available(l);
                  return (
                    <tr key={l.id}>
                      <td>
                        <Link href={`/stock/list?q=${l.code}`}
                              className="text-pri font-mono font-semibold hover:underline">{l.code}</Link>
                      </td>
                      <td className="font-mono text-[12px]">{l.batch.code}</td>
                      <td><GradeTag grade={l.grade} /></td>
                      <td className="text-[12px]">{l.location ?? '—'}</td>
                      <td className="num font-mono">{l.qtyIn.toFixed(1)}</td>
                      <td className="num font-mono">{onHand(l).toFixed(1)}</td>
                      <td className="num font-mono font-semibold"
                          style={{ color: av > 0 ? C.green : C.gray }}>{av.toFixed(1)}</td>
                      <td className="font-mono text-[11.5px]">{fmtDate(l.inAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty>还没有入库记录</Empty>}
      </Card>
    </>
  );
}
