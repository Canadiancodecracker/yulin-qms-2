import Link from 'next/link';
import { prisma } from '@/lib/db';
import { COMPANY, APP_NAME } from '@/lib/constants';

export const dynamic = 'force-dynamic';

/** COA 真伪验证 —— 公开页面，无需登录；不展示内部敏感数据 */
export default async function VerifyPage({ params, searchParams }: {
  params: { no?: string[] }; searchParams: { q?: string };
}) {
  const no = (searchParams.q ?? (params.no?.[0] ? decodeURIComponent(params.no[0]) : '')).trim();
  const coa = no
    ? await prisma.cOA.findUnique({ where: { no }, include: { batch: { include: { product: true } } } })
    : null;

  return (
    <div className="min-h-screen bg-[#f2f4f7] py-10 px-4">
      <div className="max-w-[680px] mx-auto">
        <div className="text-center mb-7">
          <div className="inline-flex w-[46px] h-[46px] border-2 border-pri rounded items-center justify-center
                          text-[19px] font-bold text-pri mb-3">YL</div>
          <h1 className="text-[22px] font-semibold tracking-wide">COA 真伪验证</h1>
          <p className="text-ink-3 text-[13px] mt-1.5">{COMPANY} · {APP_NAME}</p>
        </div>

        <form action="/verify" method="get" className="flex gap-2 mb-6">
          <input name="q" defaultValue={no} placeholder="请输入 COA 编号，例如 COA-DCDA-2026-000239"
                 className="flex-1 px-4 py-3 border border-line rounded-[3px] text-[14px] outline-none bg-white
                            focus:border-pri focus:ring-2 focus:ring-pri-soft" />
          <button className="btn btn-pri px-7 py-3 text-[14px]">验 证</button>
        </form>

        {no && (coa ? (
          <div className="card">
            <h4 className="bg-ok-bg text-ok">✓ 证书状态：真实有效</h4>
            <div className="bd">
              <table className="w-full text-[13px]">
                <tbody>
                  {([
                    ['产品名称', coa.batch.product.name],
                    ['产品等级', coa.grade],
                    ['生产批号', coa.batch.code],
                    ['COA 编号', coa.no],
                    ['签发日期', coa.issuedAt.toISOString().slice(0, 10)],
                    ['复验日期', coa.retestDate.toISOString().slice(0, 10)],
                    ['签发单位', `${COMPANY} 质量部`],
                    ['批次状态', coa.batch.status],
                  ] as [string, string][]).map(([k, v]) => (
                    <tr key={k}>
                      <td className="text-ink-3 py-2 border-b border-line-2 w-[120px]">{k}</td>
                      <td className="py-2 border-b border-line-2 font-semibold">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="hint hint-g mt-3">
                本证书由 {COMPANY} 质量管理系统签发，编号唯一且与放行批次一一对应。<br />
                出于数据保密，验真页面不展示具体检测数值、化验员信息与内部控制限。
              </div>
            </div>
          </div>
        ) : (
          <div className="card">
            <h4 className="bg-bad-bg text-bad">✕ 未查询到该证书</h4>
            <div className="bd">
              <div className="hint hint-d">
                编号 <b className="font-mono">{no}</b> 在系统中不存在。<br />
                请核对编号后重试；若确认编号无误，请联系 {COMPANY} 质量部核实。
              </div>
            </div>
          </div>
        ))}

        <div className="text-center mt-6">
          <Link href="/login" className="text-pri text-[12px] hover:underline">内部人员登录 ›</Link>
        </div>
      </div>
    </div>
  );
}
