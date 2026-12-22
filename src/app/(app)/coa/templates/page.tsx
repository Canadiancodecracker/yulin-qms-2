import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams } from '@/lib/queries';
import { Card, PageTitle, Tag, Hint } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Templates() {
  await requirePagePermission('specView');
  const [tpls, params, coas] = await Promise.all([
    prisma.cOATemplate.findMany({ orderBy: { name: 'asc' } }),
    getParams(),
    prisma.cOA.groupBy({ by: ['templateName'], _count: true }),
  ]);
  const used = Object.fromEntries(coas.map((c) => [c.templateName, c._count]));

  return (
    <>
      <PageTitle title="COA 模板管理" sub="后台配置每个模板在 COA 上显示哪些参数" />
      <Hint>销售人员不可修改模板与检测结果。模板仅控制"显示哪些项目"，不影响判定与放行逻辑。</Hint>
      <Card title="COA 模板" noPad>
        <table className="tb">
          <thead><tr><th>模板名称</th><th>说明</th><th>显示参数</th><th className="num">已使用</th><th>状态</th></tr></thead>
          <tbody>
            {tpls.map((t) => (
              <tr key={t.id}>
                <td><b>{t.name}</b></td>
                <td>{t.description}</td>
                <td className="text-[11.5px]">
                  {t.paramCodes
                    ? t.paramCodes.split(',').map((c) => params.find((p) => p.code === c)?.name ?? c).join(' / ')
                    : '全部已勾选检验项目'}
                </td>
                <td className="num">{used[t.name] ?? 0}</td>
                <td><Tag tone={t.active ? 'ok' : 'mute'}>{t.active ? '启用' : '停用'}</Tag></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
