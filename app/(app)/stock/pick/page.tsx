import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { listAvailableLots, available, onHand } from '@/lib/stock';
import { Card, PageTitle, Hint } from '@/components/ui';
import { Icon } from '@/components/icons';
import { Picker, type PickLot, type PickCustomer } from './picker';

export const dynamic = 'force-dynamic';

const d = (x: Date) => x.toISOString().slice(0, 10);

export default async function PickPage() {
  await requirePermission('shipRequest');
  const lots = await listAvailableLots();
  const customers = await prisma.customer.findMany({
    where: { active: true }, orderBy: { code: 'asc' },
  });

  const rows: PickLot[] = lots.map((l) => ({
    code: l.code, batchCode: l.batch.code, grade: l.grade,
    avail: available(l), onHand: onHand(l), location: l.location,
    inAt: d(l.inAt), prodDate: d(l.batch.prodDate),
    coa: l.batch.coas[0]?.no ?? null,
  }));

  const cs: PickCustomer[] = customers.map((c) => ({
    id: c.id, name: c.name, requiredGrade: c.requiredGrade,
  }));

  return (
    <>
      <div className="mb-1">
        <Link href="/stock" className="text-pri text-[12.5px] hover:underline">← 仓库</Link>
      </div>
      <PageTitle title="挑货下单" sub={`当前可挑 ${rows.length} 批`} />

      <Hint>
        这里只列<b>还挑得动的货</b>。已经被别的业务员下单占用的、已经发出的、
        被仓库冻结的，都不会出现 —— 所以勾了就基本能拿到。
        提交后货会被<b>预留</b>住，等仓库核对发货；发货前您随时可以撤回。
      </Hint>

      <Card title={
        <span className="inline-flex items-center gap-2"><Icon name="box" size={19} />可挑库存</span>
      }>
        <Picker lots={rows} customers={cs} />
      </Card>
    </>
  );
}
