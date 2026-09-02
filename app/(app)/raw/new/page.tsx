import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { getMaterials, rawSpecText, type RawParamRow } from '@/lib/raw';
import { SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Hint } from '@/components/ui';
import { ParamIcon, Icon } from '@/components/icons';
import { createRawLotAction } from '@/app/actions';
import { NewLotForm } from './form';

export const dynamic = 'force-dynamic';

export default async function NewRawLotPage({
  searchParams,
}: { searchParams: { m?: string } }) {
  await requirePermission('rawNew');
  const materials = await getMaterials();
  const picked = materials.find((m) => m.code === searchParams.m) ?? materials[0];

  return (
    <>
      <div className="mb-1">
        <Link href="/raw" className="text-pri text-[12.5px] hover:underline">← 原料检测</Link>
      </div>
      <PageTitle title="新建原料检测记录" sub="登记一批要检的料，登记完就可以开始录数据" />

      {/* ---- 先选料：两个大图标，点哪个是哪个 ---- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        {materials.map((m) => {
          const on = m.code === picked?.code;
          return (
            <Link key={m.id} href={`/raw/new?m=${m.code}`}
                  className={`flex items-center gap-3.5 px-4 py-3.5 rounded-[5px] border-2 transition
                              ${on ? 'border-pri bg-pri-soft' : 'border-line bg-white hover:border-pri'}`}>
              <ParamIcon shape={m.code === 'CO2' ? 'gas' : 'carbide'} size={38} />
              <span className="flex-1">
                <span className="block text-[16px] font-semibold leading-tight">{m.name}</span>
                <span className="block text-[12px] text-ink-3 mt-0.5">
                  按{m.lotBy}建记录 · {m.params.length} 个检验项目
                </span>
              </span>
              {on && <Icon name="check" size={24} />}
            </Link>
          );
        })}
      </div>

      {picked && (
        <>
          <Card title={
            <span className="inline-flex items-center gap-2">
              <Icon name="spec" size={19} />{picked.name} 的检验标准
            </span>
          }>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {picked.params.map((p) => (
                <div key={p.id} className="flex items-center gap-2.5 border border-line rounded px-3 py-2.5">
                  <ParamIcon code={p.code} size={28} />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold leading-tight">{p.name}</div>
                    <div className="font-mono text-[13px] text-ink-2">{rawSpecText(p as RawParamRow)}</div>
                    {p.note && <div className="text-[11px] text-ink-3">{p.note}</div>}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="填写这批料的基本信息">
            <Hint>
              {picked.lotBy === '批号'
                ? '石灰氮是本厂自制的，按生产批号建记录。同一个批号只建一次，重复建会被拦下。'
                : '二氧化碳是连续气源，按班次监测。每个班次一条记录，早、中、夜各一条。'}
            </Hint>
            <NewLotForm
              materialCode={picked.code}
              materialName={picked.name}
              lotBy={picked.lotBy}
              unit={picked.unit}
              shifts={[...SHIFTS]}
              action={createRawLotAction}
            />
          </Card>
        </>
      )}
    </>
  );
}
