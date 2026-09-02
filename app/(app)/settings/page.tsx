import { requireUser } from '@/lib/auth';
import { getCurrentSpecVersion } from '@/lib/queries';
import { APP_NAME, APP_SUB, FORM_NO } from '@/lib/constants';
import { Card, PageTitle, KV, Tag, Hint } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  await requireUser();
  const v = await getCurrentSpecVersion();

  return (
    <>
      <PageTitle title="系统设置" />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="判定与修约规则">
          <KV rows={[
            ['判定方法', <b key="a">GB/T 8170 修约值比较法</b>],
            ['修约方式', '四舍六入五成双'],
            ['修约位数', '按检验项目逐项配置（见检验项目主数据）'],
            ['COA 显示值', '修约后判定值'],
            ['趋势 / SPC 用值', '原始录入值（不修约）'],
          ]} />
          <Hint>
            示例：双氰胺含量规格 ≥99.70%，实测 99.6951% → 修约至 2 位为 <b>99.70</b> → <b>判定合格</b>。
            系统同时保存原始值与修约值，两者互不覆盖。
          </Hint>
        </Card>

        <Card title="SPC 与统计设置">
          <KV rows={[
            ['控制图类型', 'I-MR（每批单一终值）；有平行样时可切换 X̄-R'],
            ['控制限', 'UCL / LCL = x̄ ± 2.66 × MR̄'],
            ['σ 估计', 'σ̂ = MR̄ / 1.128（d₂, n=2）'],
            ['判异准则', 'Nelson 规则 1–8'],
            ['过程能力', '单侧规格仅算 CPU 或 CPL；双侧规格才算 Cp'],
            ['移动平均窗口', '5 点'],
          ]} />
        </Card>

        <Card title="OOS 判定规则" noPad>
          <table className="tb">
            <thead><tr><th>情形</th><th>系统响应</th></tr></thead>
            <tbody>
              <tr><td>达到目标等级</td><td><Tag tone="ok">合格</Tag> 正常放行</td></tr>
              <tr><td>未达目标等级但满足更低等级</td><td><Tag tone="warn">降级建议</Tag> 非 OOS，走降级审批</td></tr>
              <tr><td>在合格范围内但超内部预警线</td><td><Tag tone="warn">预警</Tag> 不阻断流程，进趋势告警</td></tr>
              <tr><td>未达最低等级「合格品」或客户专用规格</td><td><Tag tone="bad">真 OOS</Tag> 触发调查流程</td></tr>
            </tbody>
          </table>
        </Card>

        <Card title="系统信息">
          <KV rows={[
            ['系统名称', APP_NAME],
            ['子系统', APP_SUB],
            ['版本', 'V1.0（第一期）'],
            ['记录表单', <span key="f" className="font-mono">{FORM_NO}</span>],
            ['当前规格版本', `${v.code} ${v.version}`],
            ['产品', '双氰胺 Dicyandiamide（数据模型支持扩展其他产品）'],
            ['数据留存', '质量数据禁止物理删除，仅支持 Soft Delete / Archived'],
            ['会话有效期', `${process.env.SESSION_HOURS ?? 12} 小时`],
          ]} />
          <Hint tone="warn">
            若需满足 GMP / 21 CFR Part 11 等法规要求，上线前还需补充：服务器时间同步（NTP）、
            密码复杂度与定期更换策略、账号锁定、数据库定期备份与恢复演练、系统验证（IQ/OQ/PQ）文件。
          </Hint>
        </Card>
      </div>
    </>
  );
}
