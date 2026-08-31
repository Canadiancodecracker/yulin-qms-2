import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { getMaterials, listLots } from '@/lib/raw';
import { RAW_STATUS } from '@/lib/constants';
import { Card, PageTitle, Empty, fmtDate } from '@/components/ui';
import { ParamIcon, VerdictBadge, DotProgress, Icon } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function RawListPage({
  searchParams,
}: { searchParams: { m?: string; s?: string } }) {
  await requirePermission('rawView');
  const materials = await getMaterials();
  const mat = materials.find((m) => m.code === searchParams.m);
  const status = RAW_STATUS.includes(searchParams.s as never) ? searchParams.s : undefined;

  const where: Record<string, unknown> = {};
  if (mat) where.materialId = mat.id;
  if (status) where.status = status;
  const rows = await listLots(where, 300);

  const link = (m?: string, s?: string) => {
    const q = new URLSearchParams();
    if (m) q.set('m', m);
    if (s) q.set('s', s);
    const qs = q.toString();
    return `/raw/list${qs ? `?${qs}` : ''}`;
  };

  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-[4px] border text-[12.5px] whitespace-nowrap ${
      on ? 'border-pri bg-pri-soft text-pri font-semibold' : 'border-line bg-white hover:border-pri'
    }`;

  return (
    <>
      <div className="mb-1">
        <Link href="/raw" className="text-pri text-[12.5px] hover:underline">← 原料检测</Link>
      </div>
      <PageTitle title="原料检测记录" sub={`共 ${rows.length} 条`} />

      <Card noPad>
        <div className="bd flex flex-wrap gap-2 items-center border-b border-line-2">
          <span className="text-[12px] text-ink-3 mr-1">原料</span>
          <Link href={link(undefined, status)} className={chip(!mat)}>全部</Link>
          {materials.map((m) => (
            <Link key={m.id} href={link(m.code, status)} className={chip(mat?.code === m.code)}>
              <span className="inline-flex items-center gap-1.5">
                <ParamIcon shape={m.code === 'CO2' ? 'gas' : 'carbide'} size={17} />
                {m.name}
              </span>
            </Link>
          ))}
        </div>
        <div className="bd flex flex-wrap gap-2 items-center">
          <span className="text-[12px] text-ink-3 mr-1">状态</span>
          <Link href={link(mat?.code, undefined)} className={chip(!status)}>全部</Link>
          {RAW_STATUS.map((s) => (
            <Link key={s} href={link(mat?.code, s)} className={chip(status === s)}>{s}</Link>
          ))}
        </div>
      </Card>

      <Card title={
        <span className="inline-flex items-center gap-2"><Icon name="list" size={19} />检测记录</span>
      } noPad>
        {rows.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>记录编号</th><th>原料</th><th>批号 / 班次</th><th>生产日期</th>
                <th>数量</th><th>已测</th><th>状态</th><th>处置</th><th>录入 / 审核</th>
              </tr></thead>
              <tbody>
                {rows.map(({ lot, ev }) => (
                  <tr key={lot.id}>
                    <td>
                      <Link href={`/raw/${lot.code}`}
                            className="text-pri font-mono font-semibold hover:underline">
                        {lot.code}
                      </Link>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-1.5">
                        <ParamIcon shape={lot.material.code === 'CO2' ? 'gas' : 'carbide'} size={20} />
                        {lot.material.name}
                      </span>
                    </td>
                    <td className="font-mono text-[12px]">
                      {lot.lotNo}{lot.shift ? ` · ${lot.shift}班` : ''}
                    </td>
                    <td className="font-mono text-[12px]">{fmtDate(lot.prodDate)}</td>
                    <td className="num font-mono text-[12px]">
                      {lot.qty ? `${lot.qty} ${lot.material.unit}` : '—'}
                    </td>
                    <td><DotProgress done={ev.done} total={ev.total} /></td>
                    <td><VerdictBadge verdict={lot.status} size="sm" /></td>
                    <td>{lot.disposition ? <VerdictBadge verdict={lot.disposition} size="sm" /> : '—'}</td>
                    <td className="text-[11.5px] text-ink-3">
                      {lot.enteredBy?.name ?? '—'}
                      {lot.reviewedBy ? ` → ${lot.reviewedBy.name}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>这个条件下还没有记录</Empty>}
      </Card>
    </>
  );
}
