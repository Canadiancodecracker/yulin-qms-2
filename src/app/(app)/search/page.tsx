import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { can } from '@/lib/constants';
import { Card, PageTitle, Empty, Tag } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: { searchParams: { q?: string } }) {
  const user = await requirePagePermission('query');
  const quality = can(user.role, 'specView');   // 非质量岗位只搜得到已放行批次
  const q = (searchParams.q ?? '').trim();
  if (!q) return <><PageTitle title="全局搜索" /><Empty>请输入搜索关键词</Empty></>;

  const [batches, coas, oos, customers] = await Promise.all([
    prisma.batch.findMany({ where: { code: { contains: q }, ...(quality ? {} : { status: '已放行' }) }, take: 20, include: { samples: true } }),
    prisma.cOA.findMany({ where: { no: { contains: q } }, take: 10, include: { batch: true } }),
    quality ? prisma.oOS.findMany({ where: { no: { contains: q } }, take: 10, include: { batch: true } }) : [],
    prisma.customer.findMany({ where: { OR: [{ name: { contains: q } }, { shortName: { contains: q } }] }, take: 10 }),
  ]);
  const samples = quality
    ? await prisma.sample.findMany({ where: { code: { contains: q } }, take: 10, include: { batch: true } })
    : [];
  const total = batches.length + coas.length + oos.length + customers.length + samples.length;

  return (
    <>
      <PageTitle title="全局搜索" sub={`关键词「${q}」· 共 ${total} 条结果`} />
      {!total && <Empty>未找到匹配结果</Empty>}
      {!!batches.length && (
        <Card title={`批次（${batches.length}）`} noPad>
          <table className="tb"><tbody>
            {batches.map((b) => (
              <tr key={b.id}>
                <td className="font-mono w-[180px]">
                  <Link href={`/batches/${b.code}`} className="text-pri hover:underline">{b.code}</Link>
                </td>
                <td>{b.targetGrade}</td><td><Tag tone="info">{b.status}</Tag></td>
                <td className="font-mono">{b.prodDate.toISOString().slice(0, 10)}</td>
              </tr>
            ))}
          </tbody></table>
        </Card>
      )}
      {!!samples.length && (
        <Card title={`样品（${samples.length}）`} noPad>
          <table className="tb"><tbody>
            {samples.map((s) => (
              <tr key={s.id}>
                <td className="font-mono w-[200px]">{s.code}</td><td>{s.type}</td>
                <td className="font-mono">
                  <Link href={`/batches/${s.batch.code}`} className="text-pri hover:underline">{s.batch.code}</Link>
                </td>
              </tr>
            ))}
          </tbody></table>
        </Card>
      )}
      {!!coas.length && (
        <Card title={`COA（${coas.length}）`} noPad>
          <table className="tb"><tbody>
            {coas.map((c) => (
              <tr key={c.id}>
                <td className="font-mono w-[240px]">
                  <Link href={`/coa/${c.no}`} className="text-pri hover:underline">{c.no}</Link>
                </td>
                <td className="font-mono">{c.batch.code}</td><td>{c.grade}</td>
              </tr>
            ))}
          </tbody></table>
        </Card>
      )}
      {!!oos.length && (
        <Card title={`OOS（${oos.length}）`} noPad>
          <table className="tb"><tbody>
            {oos.map((o) => (
              <tr key={o.id}>
                <td className="font-mono w-[240px]">
                  <Link href={`/oos/${o.no}`} className="text-pri hover:underline">{o.no}</Link>
                </td>
                <td className="font-mono">{o.batch.code}</td><td>{o.paramName}</td><td>{o.status}</td>
              </tr>
            ))}
          </tbody></table>
        </Card>
      )}
      {!!customers.length && (
        <Card title={`客户（${customers.length}）`} noPad>
          <table className="tb"><tbody>
            {customers.map((c) => (
              <tr key={c.id}><td className="w-[240px]"><b>{c.name}</b></td>
                <td>{c.requiredGrade}</td><td className="font-mono">{c.specVersion}</td></tr>
            ))}
          </tbody></table>
        </Card>
      )}
    </>
  );
}
