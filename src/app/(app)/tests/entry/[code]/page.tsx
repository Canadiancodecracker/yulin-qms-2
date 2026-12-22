import { notFound } from 'next/navigation';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, getPlan, getReportValues, getCurrentSpecVersion } from '@/lib/queries';
import { computeTat } from '@/lib/engine';
import { GRADES, FORM_NO } from '@/lib/constants';
import { PageTitle, InfoBar, Card } from '@/components/ui';
import { ResultEntry } from '@/components/ResultEntry';
import {
  submitResultsAction, saveDraftAction, togglePlanItemAction, requestCorrectionAction,
} from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function EntryPage({ params: rp }: { params: { code: string } }) {
  await requirePagePermission('entry');
  const code = decodeURIComponent(rp.code);
  const batch = await prisma.batch.findUnique({
    where: { code },
    include: { product: true, specVersion: true, samples: true },
  });
  if (!batch) notFound();

  const [paramDefs, plan, values, specs] = await Promise.all([
    getParams(batch.productId),
    getPlan(batch.id),
    getReportValues(batch.id),
    prisma.specification.findMany({ where: { versionId: batch.specVersionId } }),
  ]);

  const locked = !['检验中', '已退回', '复检中'].includes(batch.status);
  const sample = batch.samples.find((s) => s.type === '待检样');
  const tat = computeTat(paramDefs, plan);
  const specLabel = `${batch.specVersion.code} ${batch.specVersion.version}`;

  return (
    <>
      <PageTitle title="检测结果录入" sub={`${batch.code} · ${sample?.code ?? '—'} · 记录表单 ${FORM_NO}`} />
      <div className="card">
        <InfoBar items={[
          ['产品名称', batch.product.name],
          ['目标等级', batch.targetGrade],
          ['生产批号', batch.code],
          ['样品编号', sample?.code ?? '—'],
          ['生产日期', batch.prodDate.toISOString().slice(0, 10)],
          ['车间 / 线别', `${batch.workshop} ${batch.line}`],
          ['班次 / 班组', `${batch.shift}班 · ${batch.team}`],
          ['数量', `${batch.quantityTon} 吨`],
          ['取样时间', sample ? sample.sampledAt.toISOString().replace('T', ' ').slice(0, 16) : '—'],
          ['规格版本', specLabel],
          ['当前状态', batch.status],
          ['预计完成', `${tat.parallelH} h`],
        ]} />
      </div>

      <ResultEntry
        batchCode={batch.code}
        sampleCode={sample?.code ?? '—'}
        targetGrade={batch.targetGrade}
        specLabel={specLabel}
        params={paramDefs}
        specs={specs as never}
        plan={plan}
        values={values}
        locked={locked}
        grades={[...GRADES]}
        onSubmit={submitResultsAction}
        onSaveDraft={saveDraftAction}
        onTogglePlan={togglePlanItemAction}
        onRequestCorrection={requestCorrectionAction}
      />

      <div className="flex justify-end -mt-4 mb-8">
        <Link href={`/batches/${batch.code}`} className="btn">查看批次详情</Link>
      </div>
    </>
  );
}
