import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { listLots, available, onHand } from '@/lib/stock';
import { can, STOCK_STATUS, GRADES, STOCK_AREAS } from '@/lib/constants';
import { Card, PageTitle, Empty, Hint, GradeTag, fmtDate } from '@/components/ui';
import { SignButton, ReasonButton } from '@/components/actions-ui';
import { Icon, VerdictBadge, C } from '@/components/icons';
import { setLocationAction, adjustStockAction, freezeStockAction } from '@/app/actions';
import { ManageButton, Field, Select, Area } from '../../users/forms';

export const dynamic = 'force-dynamic';

export default async function StockListPage({
  searchParams,
}: { searchParams: { s?: string; g?: string; q?: string } }) {
  const u = await requirePermission('stockView');
  const status = STOCK_STATUS.includes(searchParams.s as never) ? searchParams.s : undefined;
  const grade = GRADES.includes(searchParams.g as never) ? searchParams.g : undefined;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (grade) where.grade = grade;
  if (searchParams.q) where.code = { contains: searchParams.q };
  const lots = await listLots(where, 500);

  const canIn = can(u.role, 'stockIn');
  const canAdj = can(u.role, 'stockAdjust');

  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-[4px] border text-[12.5px] whitespace-nowrap ${
      on ? 'border-pri bg-pri-soft text-pri font-semibold' : 'border-line bg-white hover:border-pri'}`;
  const link = (s?: string, g?: string) => {
    const q = new URLSearchParams();
    if (s) q.set('s', s);
    if (g) q.set('g', g);
    const t = q.toString();
    return `/stock/list${t ? `?${t}` : ''}`;
  };

  return (
    <>
      <div className="mb-1">
        <Link href="/stock" className="text-pri text-[12.5px] hover:underline">← 仓库</Link>
      </div>
      <PageTitle title="库存明细" sub={`共 ${lots.length} 批（含已出清）`} />

      <Hint>
        <b>可挑量 = 入库量 − 已出库量 − 已被下单占用量。</b>
        销售那边看到的就是这个「可挑」数字 ——
        所以被别人下过单的、已发出的、被冻结的，销售自然就看不见了。
      </Hint>

      <Card noPad>
        <div className="bd flex flex-wrap gap-2 items-center border-b border-line-2">
          <span className="text-[12px] text-ink-3 mr-1">状态</span>
          <Link href={link(undefined, grade)} className={chip(!status)}>全部</Link>
          {STOCK_STATUS.map((s) => (
            <Link key={s} href={link(s, grade)} className={chip(status === s)}>{s}</Link>
          ))}
        </div>
        <div className="bd flex flex-wrap gap-2 items-center">
          <span className="text-[12px] text-ink-3 mr-1">等级</span>
          <Link href={link(status, undefined)} className={chip(!grade)}>全部</Link>
          {GRADES.map((g) => (
            <Link key={g} href={link(status, g)} className={chip(grade === g)}>{g}</Link>
          ))}
        </div>
      </Card>

      <Card title={
        <span className="inline-flex items-center gap-2"><Icon name="warehouse" size={19} />库存批次</span>
      } noPad>
        {lots.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>库存编号</th><th>批号</th><th>等级</th><th>库位</th>
                <th className="num">入库</th><th className="num">已出</th>
                <th className="num">占用</th><th className="num">在库</th><th className="num">可挑</th>
                <th>状态</th><th>入库日期</th>
                {(canIn || canAdj) && <th style={{ minWidth: 190 }}>操作</th>}
              </tr></thead>
              <tbody>
                {lots.map((l) => {
                  const av = available(l);
                  const oh = onHand(l);
                  return (
                    <tr key={l.id} className={l.status === '已出清' ? 'opacity-60' : ''}>
                      <td>
                        <Link href={`/stock/moves?lot=${l.code}`}
                              className="text-pri font-mono font-semibold hover:underline">{l.code}</Link>
                      </td>
                      <td className="font-mono text-[12px]">{l.batch.code}</td>
                      <td><GradeTag grade={l.grade} /></td>
                      <td className="text-[12px]">{l.location ?? '—'}</td>
                      <td className="num font-mono">{l.qtyIn.toFixed(3)}</td>
                      <td className="num font-mono">{l.qtyOut.toFixed(3)}</td>
                      <td className="num font-mono" style={{ color: l.qtyLock > 0 ? C.yellow : undefined }}>
                        {l.qtyLock.toFixed(3)}
                      </td>
                      <td className="num font-mono">{oh.toFixed(3)}</td>
                      <td className="num font-mono font-semibold"
                          style={{ color: av > 0 ? C.green : C.gray }}>{av.toFixed(3)}</td>
                      <td><VerdictBadge verdict={l.status} size="sm" /></td>
                      <td className="font-mono text-[11.5px]">{fmtDate(l.inAt)}</td>
                      {(canIn || canAdj) && (
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {canIn && l.status !== '已出清' && (
                              <ManageButton
                                label="改库位" small title={`调整库位 —— ${l.code}`}
                                hint="库位改了，找货的人才不会跑冤枉路。"
                                fields={
                                  <>
                                    <input type="hidden" name="code" value={l.code} />
                                    <Field label="库位" name="location" required
                                           defaultValue={l.location} placeholder="如 A区-03垛" />
                                  </>
                                }
                                action={setLocationAction}
                                submitLabel="保存"
                              />
                            )}
                            {canAdj && l.status !== '已出清' && (
                              <>
                                <SignButton
                                  label="盘点" variant="default"
                                  title={`盘点调整 —— ${l.code}`}
                                  meaning="我确认实盘数量属实，差异原因如实填写"
                                  target={`${l.code}（${l.grade}）账面在库 ${oh.toFixed(3)} 吨`}
                                  warning={
                                    <>
                                      盘点调整会改变库存账面数量，属于重要操作，
                                      调整前后的数字与原因都会永久记入流水台账。
                                    </>
                                  }
                                  fields={
                                    <div className="mt-3">
                                      <input type="hidden" name="code" value={l.code} />
                                      <label className="lbl">实盘数量（吨）</label>
                                      <input name="actual" type="number" step="0.001" min="0" required
                                             defaultValue={oh.toFixed(3)} className="fi font-mono" />
                                      <label className="lbl mt-2.5">差异原因（必填）</label>
                                      <textarea name="reason" required rows={2} className="fi"
                                                placeholder="如：装车过磅比账面少 0.12 吨，系包装袋残留，已核实。" />
                                    </div>
                                  }
                                  action={adjustStockAction}
                                />
                                <ReasonButton
                                  label={l.status === '冻结' ? '解冻' : '冻结'}
                                  variant={l.status === '冻结' ? 'default' : 'bad'}
                                  title={`${l.status === '冻结' ? '解冻' : '冻结'} —— ${l.code}`}
                                  hint={
                                    l.status === '冻结'
                                      ? <>解冻后这批货恢复可售，销售又能挑到它。</>
                                      : <>冻结后销售<b>立刻看不到</b>这批货。用于质量复查、客诉留样、货物受潮等情况。</>
                                  }
                                  fields={
                                    <>
                                      <input type="hidden" name="code" value={l.code} />
                                      <input type="hidden" name="to" value={l.status === '冻结' ? '在库' : '冻结'} />
                                    </>
                                  }
                                  action={freezeStockAction}
                                  placeholder={l.status === '冻结' ? '如：复查合格，恢复销售。' : '如：客户投诉同批货结块，暂停发货待复查。'}
                                />
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty>这个条件下还没有库存记录</Empty>}
      </Card>
    </>
  );
}
