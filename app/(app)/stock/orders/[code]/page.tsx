import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth';
import { getOrder, orderQty, available } from '@/lib/stock';
import { can } from '@/lib/constants';
import { Card, PageTitle, InfoBar, Hint, Empty, GradeTag, fmtDate, fmtDateTime } from '@/components/ui';
import { SignButton, ReasonButton } from '@/components/actions-ui';
import { Icon, VerdictBadge, C } from '@/components/icons';
import { shipOrderAction, cancelShipmentAction, rejectShipmentAction } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: { code: string } }) {
  const u = await requirePermission('stockView');
  const o = await getOrder(decodeURIComponent(params.code));
  if (!o) notFound();

  /* 销售只看得到自己的单 */
  if (!can(u.role, 'stockAll') && o.requestedById !== u.id) {
    return (
      <>
        <PageTitle title="出库单" />
        <Hint tone="bad">
          这张出库单是别的业务员提交的，您看不到。
          业务员之间的客户与发货情况互相独立。
        </Hint>
        <Link href="/stock/orders" className="btn">← 回到我的出库单</Link>
      </>
    );
  }

  const total = orderQty(o);
  const open = o.status === '待出库';
  const canShip = can(u.role, 'shipRelease') && open && o.requestedById !== u.id;
  const canCancel = can(u.role, 'shipRequest') && open && o.requestedById === u.id;
  const canReject = can(u.role, 'shipRelease') && open;

  return (
    <>
      <div className="mb-1">
        <Link href="/stock/orders" className="text-pri text-[12.5px] hover:underline">← 出库单</Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <span className="w-[46px] h-[46px] rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: C.greenL }}>
          <Icon name="shipout" size={30} />
        </span>
        <div>
          <h1 className="text-[19px] font-semibold leading-tight font-mono">{o.code}</h1>
          <div className="text-[12.5px] text-ink-3 mt-0.5">
            {o.customerName} · {o.lines.length} 批 · {total.toFixed(3)} 吨
          </div>
        </div>
        <div className="ml-auto"><VerdictBadge verdict={o.status} size="lg" /></div>
      </div>

      <Card noPad>
        <InfoBar items={[
          ['客户', o.customerName],
          ['客户编号', o.customer?.code ?? '—'],
          ['要求等级', o.customer?.requiredGrade ?? '—'],
          ['业务员', `${o.requestedBy.name}（${o.requestedBy.empNo}）`],
          ['提交时间', fmtDateTime(o.requestedAt)],
          ['发货人', o.shippedBy ? `${o.shippedBy.name}（${o.shippedBy.empNo}）` : '—'],
          ['发货时间', fmtDateTime(o.shippedAt) || '—'],
          ['车号 / 提货人', [o.vehicleNo, o.driver].filter(Boolean).join(' / ') || '—'],
        ]} />
        {o.note && <div className="bd text-[12.5px]"><b>备注：</b>{o.note}</div>}
      </Card>

      {o.rejectReason && (
        <Hint tone={o.status === '已驳回' ? 'bad' : 'warn'}>
          <b>{o.status}：</b>{o.rejectReason}
          <div className="mt-1 text-[11.5px]">货物已释放回可选库存，可以重新下单。</div>
        </Hint>
      )}

      <Card title={
        <span className="inline-flex items-center gap-2">
          <Icon name="box" size={19} />出库明细
          <span className="text-ink-3 font-normal text-[12px]">（{o.lines.length} 批）</span>
        </span>
      } noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>库存编号</th><th>批号</th><th>等级</th><th>库位</th>
              <th>生产日期</th><th>COA</th><th className="num">本次出库</th><th className="num">该批余量</th>
            </tr></thead>
            <tbody>
              {o.lines.map((ln) => (
                <tr key={ln.id}>
                  <td className="font-mono font-semibold">{ln.stockLot.code}</td>
                  <td className="font-mono text-[12px]">{ln.stockLot.batch.code}</td>
                  <td><GradeTag grade={ln.stockLot.grade} /></td>
                  <td className="text-[12px]">{ln.stockLot.location ?? '—'}</td>
                  <td className="font-mono text-[11.5px]">{fmtDate(ln.stockLot.batch.prodDate)}</td>
                  <td className="font-mono text-[11.5px]">{ln.stockLot.batch.coas[0]?.no ?? '—'}</td>
                  <td className="num font-mono font-semibold text-[14px]">{ln.qty.toFixed(3)}</td>
                  <td className="num font-mono text-ink-3">{available(ln.stockLot).toFixed(3)}</td>
                </tr>
              ))}
              <tr className="bg-[#f7f9fb]">
                <td colSpan={6}><b>合计</b></td>
                <td className="num font-mono font-semibold text-[15px]">{total.toFixed(3)} 吨</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {open && (
        <Card title="下一步">
          <div className="flex flex-wrap gap-2.5 items-center">
            {canShip && (
              <SignButton
                label="确认发货"
                variant="ok"
                title="确认发货"
                meaning="我已按单核对货物等级、批号与数量，确认实物已装车发出"
                target={`${o.code} —— ${o.customerName} ${total.toFixed(3)} 吨`}
                warning={
                  <>
                    确认后<b>库存立即扣减</b>，流水入账，销售那边这批货就消失了。
                    发货前请核对：货物等级与单据一致、批号对得上、随车 COA 已备齐。
                  </>
                }
                fields={
                  <div className="mt-3">
                    <input type="hidden" name="code" value={o.code} />
                    <label className="lbl">车号</label>
                    <input name="vehicleNo" className="fi" placeholder="如 宁A·12345" autoComplete="off" />
                    <label className="lbl mt-2.5">司机 / 提货人</label>
                    <input name="driver" className="fi" placeholder="选填" autoComplete="off" />
                  </div>
                }
                action={shipOrderAction}
              />
            )}

            {can(u.role, 'shipRelease') && open && o.requestedById === u.id && (
              <Hint tone="warn">
                这张单是<b>您本人提交</b>的，按「下单人 ≠ 发货人」的规定不能由您自己发货。
                请由另一位仓库管理员操作。
              </Hint>
            )}

            {canReject && (
              <ReasonButton
                label="驳回"
                variant="bad"
                title="驳回出库单"
                hint={<>驳回后货物会释放回可选库存，业务员可以重新下单。请写清楚为什么。</>}
                fields={<input type="hidden" name="code" value={o.code} />}
                action={rejectShipmentAction}
                placeholder="如：客户要求医药级，单上勾的是优级品，请重新选货。"
              />
            )}

            {canCancel && (
              <ReasonButton
                label="撤回我的申请"
                title="撤回出库申请"
                hint={<>撤回后这批货会释放回可选库存，别的业务员就能挑了。</>}
                fields={<input type="hidden" name="code" value={o.code} />}
                action={cancelShipmentAction}
                placeholder="如：客户临时改期，本周先不发。"
              />
            )}
          </div>
        </Card>
      )}

      {o.status === '已出库' && (
        <Hint tone="ok">
          <b>货已发出。</b>库存已扣减，相应流水已写入
          <Link href="/stock/moves" className="text-pri mx-1">库存台账</Link>
          永久保存。这张单据本身也不会被删除，随时可以调出来查。
        </Hint>
      )}
    </>
  );
}
