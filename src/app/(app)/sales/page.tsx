import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { can } from '@/lib/constants';
import { getParams, getPlan, getSpecIndex, getReportValues } from '@/lib/queries';
import { judge, specText, getSpec, formatValue } from '@/lib/engine';
import { Card, PageTitle, Tag, GradeTag, Hint, InfoBar, fmtDate } from '@/components/ui';
import { SalesSearch } from './SalesSearch';

export const dynamic = 'force-dynamic';

export default async function SalesQuery({ searchParams }: { searchParams: { code?: string } }) {
  const user = await requirePagePermission('query');
  /* 销售与仓库都不参与检验，只能查已放行批次 */
  const isSales = !can(user.role, 'specView');
  const code = (searchParams.code ?? '').trim();

  const recent = await prisma.batch.findMany({
    where: { status: '已放行' }, orderBy: { prodDate: 'desc' }, take: 10, select: { code: true },
  });

  let batch = code
    ? await prisma.batch.findFirst({
        where: { code: { equals: code } },
        include: { product: true, specVersion: true, coas: true, samples: true },
      })
    : null;

  // 核心原则：销售只能看到已经正式放行的数据
  const denied = !!batch && isSales && batch.status !== '已放行';
  if (denied) batch = null;

  let body: React.ReactNode = null;
  if (code && !batch) {
    body = (
      <Card>
        <Hint tone="bad">
          未查询到批号 <b className="font-mono">{code}</b> 的{isSales ? '已放行' : ''}记录。<br />
          可能原因：① 批号输入有误；② 该批次尚未完成质量放行。<br />
          {isSales && <>您的岗位仅可查询<b>已放行</b>批次。</>}
        </Hint>
      </Card>
    );
  } else if (batch) {
    const [params, plan, specIndex, values] = await Promise.all([
      getParams(batch.productId), getPlan(batch.id), getSpecIndex(batch.specVersionId), getReportValues(batch.id),
    ]);
    const grade = batch.finalGrade ?? batch.targetGrade;
    const coa = batch.coas[0];
    const shown = params.filter((p) => plan[p.code] && p.showOnCoa);

    body = (
      <Card noPad>
        <InfoBar items={[
          ['产品', batch.product.name], ['批号', batch.code],
          ['产品等级', <GradeTag key="g" grade={grade} />],
          ['生产日期', fmtDate(batch.prodDate)], ['数量', `${batch.quantityTon} 吨`],
          ['状态', <Tag key="s" tone="ok">{batch.status}</Tag>],
          ['COA 编号', coa?.no ?? '—'], ['复验日期', coa ? fmtDate(coa.retestDate) : '—'],
        ]} />
        <div className="overflow-auto">
          <table className="tb">
            <thead><tr><th>序号</th><th>检验项目</th><th>规格要求</th><th className="num">检测结果</th>
              <th>单位</th><th>检验方法</th><th>结论</th></tr></thead>
            <tbody>
              {shown.map((p, i) => {
                const spec = getSpec(specIndex, grade, p.code);
                const j = judge(p, values[p.code], spec);
                return (
                  <tr key={p.code}>
                    <td className="num">{i + 1}</td>
                    <td><b>{p.name}</b><div className="text-[10.5px] text-ink-3">{p.nameEn}</div></td>
                    <td className="font-mono">{specText(p, spec)}</td>
                    <td className="num"><b>
                      {p.direction === 'text' ? formatValue(p, values[p.code])
                        : j.rounded !== undefined ? j.rounded.toFixed(p.roundDigits) : '—'}
                    </b></td>
                    <td>{p.unit || '—'}</td>
                    <td className="text-[11.5px]">{p.method}</td>
                    <td><Tag tone={j.verdict === '超标' ? 'bad' : 'ok'}>{j.verdict === '超标' ? '不合格' : '合格'}</Tag></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="bd flex gap-2 justify-end border-t border-line-2">
          {coa ? (
            <>
              <Link href={`/coa/${coa.no}`} className="btn">查看 COA</Link>
              <Link href={`/coa/${coa.no}`} className="btn btn-pri">打印 / 下载 COA</Link>
              <Link href={`/verify/${coa.no}`} className="btn">验真</Link>
            </>
          ) : <span className="text-ink-3">该批次暂无 COA</span>}
        </div>
      </Card>
    );
  }

  return (
    <>
      <PageTitle title="批号查询" sub={isSales ? '仅可查询已放行批次' : '质量数据追溯查询'} />
      <SalesSearch initial={code} recent={recent.map((r) => r.code)} />
      {body}
      {batch && (
        <Hint>显示的检测结果为<b>修约后的 COA 报告值</b>，与正式质量证明书一致。本页只读，不可修改任何质量数据。</Hint>
      )}
    </>
  );
}
