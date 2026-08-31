import { requireUser } from '@/lib/auth';
import { Card, PageTitle, Hint } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Help() {
  await requireUser();
  return (
    <>
      <PageTitle title="使用说明" sub="销售人员" />
      <Card title="销售模块使用说明">
        <Hint>销售模块遵循核心原则：<b>销售只能看到已经正式放行的数据。</b></Hint>
        <table className="tb">
          <thead><tr><th className="w-[160px]">功能</th><th>说明</th></tr></thead>
          <tbody>
            <tr><td><b>批号查询</b></td><td>输入生产批号（如 NX-2026-S1-P020），查看该批次的产品等级、检测结果与结论。未放行批次查询不到。</td></tr>
            <tr><td><b>COA 查看 / 打印</b></td><td>已放行批次自动生成唯一编号的 COA，可直接查看与打印，无需联系质量部。</td></tr>
            <tr><td><b>客户适配查询</b></td><td>选择客户后，系统按该客户的专用规格自动比对全部已放行批次，直接列出「可供货」批号。</td></tr>
            <tr><td><b>COA 验真</b></td><td>客户可通过 COA 上的二维码或编号自助验证证书真伪（验真页面无需登录）。</td></tr>
          </tbody>
        </table>
        <Hint tone="warn">
          销售人员<b>不可</b>：查看未放行批次的检测结果、修改任何质量数据或 COA、
          查看 OOS 调查详情与内部控制限、执行产品放行、删除任何数据。
        </Hint>
      </Card>
    </>
  );
}
