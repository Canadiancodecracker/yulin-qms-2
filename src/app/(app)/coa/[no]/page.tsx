import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, getPlan, getSpecIndex, getReportValues } from '@/lib/queries';
import { judge, specText, getSpec, formatValue } from '@/lib/engine';
import { COMPANY, COMPANY_EN, FORM_NO } from '@/lib/constants';
import { PageTitle, Hint } from '@/components/ui';
import { QrCode } from '@/components/charts';
import { PrintButton } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function CoaView({ params: rp, searchParams }: {
  params: { no: string }; searchParams: { tpl?: string };
}) {
  await requirePagePermission('query');
  const no = decodeURIComponent(rp.no);
  const coa = await prisma.cOA.findUnique({
    where: { no },
    include: { batch: { include: { product: true, specVersion: true, samples: true } }, approvedBy: true },
  });
  if (!coa) notFound();

  const batch = coa.batch;
  const [paramDefs, plan, specIndex, values, templates] = await Promise.all([
    getParams(batch.productId), getPlan(batch.id), getSpecIndex(batch.specVersionId),
    getReportValues(batch.id), prisma.cOATemplate.findMany({ where: { active: true } }),
  ]);

  const tplName = searchParams.tpl ?? coa.templateName;
  const tpl = templates.find((t) => t.name === tplName) ?? templates[0];
  const codes = tpl?.paramCodes ? tpl.paramCodes.split(',') : null;
  const shown = paramDefs.filter((p) => plan[p.code] && p.showOnCoa && (!codes || codes.includes(p.code)));
  const sample = batch.samples.find((s) => s.type === '待检样');

  return (
    <>
      <PageTitle title={`COA 证书 · ${coa.no}`} />
      <div className="flex gap-2 items-center flex-wrap px-3.5 py-2.5 border border-line bg-white rounded-[3px] mb-3 noprint">
        <span className="text-[12px] text-ink-3">COA 模板</span>
        <div className="flex gap-1.5 flex-wrap">
          {templates.map((t) => (
            <Link key={t.id} href={`/coa/${coa.no}?tpl=${encodeURIComponent(t.name)}`}
                  className={`btn btn-sm ${t.name === tplName ? 'btn-pri' : ''}`}>{t.name}</Link>
          ))}
        </div>
        <PrintButton />
        <Link href={`/verify/${coa.no}`} className="btn btn-sm">二维码验真</Link>
        <span className="ml-auto text-[12px] text-ink-3">
          COA 仅依据已放行的正式数据生成，任何人不可手工修改检测结果
        </span>
      </div>

      <div className="bg-white border border-line px-10 py-8 text-[12px]" id="coaDoc">
        <div className="flex items-start border-b-2 border-[#333] pb-2.5 mb-3">
          <div className="flex-1">
            <div className="text-[16px] font-bold tracking-[2px]">{COMPANY}</div>
            <div className="text-[11px] text-[#555] mt-0.5">{COMPANY_EN}</div>
          </div>
          <div className="text-right text-[11px]">
            <div>COA 编号：<b>{coa.no}</b></div>
            <div>文档版本：{coa.version}</div>
            <div>表单编号：{FORM_NO}</div>
          </div>
        </div>

        <h2 className="text-center text-[19px] tracking-[3px] mb-0.5">产 品 质 量 证 明 书</h2>
        <div className="text-center text-[11px] text-[#555] tracking-[2px] mb-2">CERTIFICATE OF ANALYSIS</div>

        <table className="w-full border-collapse mt-3 [&_td]:border [&_td]:border-[#333] [&_td]:px-2 [&_td]:py-1.5
                          [&_th]:border [&_th]:border-[#333] [&_th]:px-2 [&_th]:py-1.5 [&_th]:bg-[#f2f4f7] text-[11.5px]">
          <tbody>
            <tr><th className="w-[15%]">产品名称</th><td className="w-[35%]">{batch.product.name}（{batch.product.nameEn}）</td>
                <th className="w-[15%]">产品等级</th><td>{coa.grade}</td></tr>
            <tr><th>生产批号</th><td className="font-mono">{batch.code}</td><th>数量</th><td>{batch.quantityTon} 吨</td></tr>
            <tr><th>生产日期</th><td className="font-mono">{batch.prodDate.toISOString().slice(0, 10)}</td>
                <th>复验日期 / 有效期</th><td className="font-mono">{coa.retestDate.toISOString().slice(0, 10)}（生产日期起 24 个月）</td></tr>
            <tr><th>取样日期</th><td className="font-mono">{sample ? sample.sampledAt.toISOString().replace('T', ' ').slice(0, 16) : '—'}</td>
                <th>规格版本</th><td className="font-mono">{batch.specVersion.code} {batch.specVersion.version}</td></tr>
          </tbody>
        </table>

        <table className="w-full border-collapse mt-2.5 [&_td]:border [&_td]:border-[#333] [&_td]:px-2 [&_td]:py-1.5
                          [&_th]:border [&_th]:border-[#333] [&_th]:px-2 [&_th]:py-1.5 [&_th]:bg-[#f2f4f7] text-[11.5px]">
          <thead><tr>
            <th className="w-[5%]">序号</th><th className="w-[22%]">检验项目</th><th className="w-[19%]">规格要求</th>
            <th className="w-[13%]">检测结果</th><th className="w-[8%]">单位</th><th className="w-[25%]">检验方法</th><th className="w-[8%]">结论</th>
          </tr></thead>
          <tbody>
            {shown.map((p, i) => {
              const spec = getSpec(specIndex, coa.grade, p.code);
              const j = judge(p, values[p.code], spec);
              return (
                <tr key={p.code}>
                  <td className="text-center">{i + 1}</td>
                  <td>{p.name}<div className="text-[9.5px] text-[#666]">{p.nameEn}</div></td>
                  <td className="text-center font-mono">{specText(p, spec)}</td>
                  <td className="text-center font-mono"><b>
                    {p.direction === 'text'
                      ? formatValue(p, values[p.code])
                      : j.rounded !== undefined ? j.rounded.toFixed(p.roundDigits) : '—'}
                  </b></td>
                  <td className="text-center">{p.unit || '—'}</td>
                  <td className="text-[10.5px]">{p.method}</td>
                  <td className="text-center">{j.verdict === '超标' ? '不合格' : j.verdict === '不检测' ? '—' : '合格'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <table className="w-full border-collapse mt-2.5 [&_td]:border [&_td]:border-[#333] [&_td]:px-2 [&_td]:py-1.5
                          [&_th]:border [&_th]:border-[#333] [&_th]:px-2 [&_th]:py-1.5 [&_th]:bg-[#f2f4f7] text-[11.5px]">
          <tbody><tr>
            <th className="w-[15%]">检验结论</th>
            <td>经检验，本批产品各项指标<b>符合 {coa.grade} 质量标准</b>（规格版本 {batch.specVersion.code} {batch.specVersion.version}），准予放行。</td>
          </tr></tbody>
        </table>

        <div className="flex mt-4 items-end">
          <div className="flex-1 text-[11px] leading-[1.9]">
            <div>批 准 人：<b>{coa.approvedBy.name}</b>（QC&amp;QA 经理）</div>
            <div>批准时间：<b>{coa.issuedAt.toISOString().replace('T', ' ').slice(0, 16)}</b></div>
            <div>签发单位：{COMPANY} 质量部</div>
            <div className="text-[#666] mt-1.5">
              本证书由质量管理系统自动生成，检测数据源自已放行的正式质量数据库，不可手工修改。
            </div>
          </div>
          <div className="text-center">
            <QrCode text={coa.no} size={104} />
            <div className="text-[9.5px] text-[#555] mt-1">扫码验真</div>
            <div className="text-[9px] text-[#888]">{coa.no}</div>
          </div>
        </div>
      </div>

      <Hint>
        原型说明：二维码为示意图案（由 COA 编号确定性生成）；正式部署时应编码为验真页面链接
        <span className="font-mono mx-1">/verify/{coa.no}</span>，并由服务端 Puppeteer 渲染内嵌中文字体的 PDF 输出。
      </Hint>
    </>
  );
}
