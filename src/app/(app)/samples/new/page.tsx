import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { getParams } from '@/lib/queries';
import { GRADES } from '@/lib/constants';
import { PageTitle } from '@/components/ui';
import { createSampleAction } from '@/app/actions';
import { SampleForm } from './SampleForm';

export const dynamic = 'force-dynamic';

export default async function NewSample() {
  await requirePermission('sample');
  const params = await getParams();
  const count = await prisma.batch.count();
  const nextCode = `NX-2026-S1-P${String(count + 1).padStart(3, '0')}`;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageTitle title="样品登记" sub="生产批次取样后登记样品，并按客户要求生成检验方案" />
      <SampleForm params={params} grades={[...GRADES]} nextCode={nextCode} today={today} action={createSampleAction} />
    </>
  );
}
