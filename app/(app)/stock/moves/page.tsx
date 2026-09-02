import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { listMoves } from '@/lib/stock';
import { MOVE_TYPES } from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, Empty, fmtDateTime } from '@/components/ui';
import { Icon, C } from '@/components/icons';

export const dynamic = 'force-dynamic';

const TONE: Record<string, string> = {
  入库: C.green, 出库: C.red, 预留: C.yellow, 释放预留: C.blue,
  盘点调整: C.purple, 冻结: C.red, 解冻: C.green,
};

export default async function MovesPage({
  searchParams,
}: { searchParams: { lot?: string; type?: string } }) {
  await requirePermission('stockView');
  const moves = await listMoves({ lotCode: searchParams.lot, type: searchParams.type, take: 400 });

  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-[4px] border text-[12.5px] whitespace-nowrap ${
      on ? 'border-pri bg-pri-soft text-pri font-semibold' : 'border-line bg-white hover:border-pri'}`;
  const link = (t?: string) => {
    const q = new URLSearchParams();
    if (searchParams.lot) q.set('lot', searchParams.lot);
    if (t) q.set('type', t);
    const s = q.toString();
    return `/stock/moves${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <div className="mb-1">
        <Link href="/stock" className="text-pri text-[12.5px] hover:underline">← 仓库</Link>
      </div>
      <PageTitle title="库存流水台账" sub="只增不改不删 · 永久保存" />

      <Hint tone="bad">
        <b>这本账是仓库数据的权威来源。</b>
        库存明细上的余额只是为了查询快而存的冗余值，真正的账在这里 ——
        任何一次入库、预留、出库、盘点调整都留一条，含操作人、岗位、时间、关联单据。
        系统<b>没有提供任何修改或删除接口</b>，账面对不上时以本流水为准。
      </Hint>

      <Card noPad>
        <div className="bd flex flex-wrap gap-2 items-center">
          <span className="text-[12px] text-ink-3 mr-1">类型</span>
          <Link href={link()} className={chip(!searchParams.type)}>全部</Link>
          {MOVE_TYPES.map((t) => (
            <Link key={t} href={link(t)} className={chip(searchParams.type === t)}>{t}</Link>
          ))}
          {searchParams.lot && (
            <span className="ml-auto text-[12px] text-ink-3">
              仅看 <b className="font-mono">{searchParams.lot}</b>
              <Link href="/stock/moves" className="text-pri ml-2">清除</Link>
            </span>
          )}
        </div>
      </Card>

      <Card title={
        <span className="inline-flex items-center gap-2">
          <Icon name="list" size={19} />流水记录
          <span className="text-ink-3 font-normal text-[12px]">（{moves.length}）</span>
        </span>
      } noPad>
        {moves.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>时间</th><th>库存编号</th><th>批号</th><th>等级</th>
                <th>类型</th><th className="num">变动</th><th className="num">变动后可用</th>
                <th>关联单据</th><th>操作人</th><th>说明</th>
              </tr></thead>
              <tbody>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(m.at)}</td>
                    <td className="font-mono text-[12px]">{m.stockLot.code}</td>
                    <td className="font-mono text-[11.5px]">{m.stockLot.batch.code}</td>
                    <td className="text-[12px]">{m.stockLot.grade}</td>
                    <td>
                      <span className="text-[12px] font-semibold" style={{ color: TONE[m.type] ?? C.gray }}>
                        {m.type}
                      </span>
                    </td>
                    <td className="num font-mono font-semibold"
                        style={{ color: m.qty > 0 ? C.green : m.qty < 0 ? C.red : C.gray }}>
                      {m.qty > 0 ? '+' : ''}{m.qty.toFixed(3)}
                    </td>
                    <td className="num font-mono">{m.balance.toFixed(3)}</td>
                    <td className="text-[11.5px] font-mono">
                      {m.refCode ? <>{m.refType} {m.refCode}</> : '—'}
                    </td>
                    <td className="text-[11.5px]">
                      {m.actorName}<div className="text-ink-3">{m.actorRole}</div>
                    </td>
                    <td className="text-[11.5px] text-ink-2">{m.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>这个条件下还没有流水</Empty>}
      </Card>
    </>
  );
}
