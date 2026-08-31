import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { PERMISSIONS, type Permission, type Role } from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, fmtDate, fmtDateTime } from '@/components/ui';

export const dynamic = 'force-dynamic';

const FUNCS: [string, Permission | null][] = [
  ['输入检测结果', 'entry'], ['修改草稿', 'entry'], ['修改已提交结果', 'correct'],
  ['删除检测结果', null], ['审核结果', 'review'], ['最终放行', 'release'],
  ['OOS 调查', 'oos'], ['OOS 最终决定', 'oosFinal'], ['修改产品规格', 'specEdit'],
  ['查看趋势 / SPC', 'trend'], ['查询已放行批次', 'query'], ['下载 COA', 'coaDownload'],
  ['用户管理', 'users'], ['审计追踪', 'audit'],
];
const ROLE_COLS: Role[] = ['化验员', '化验室主任', 'QC&QA经理', '销售人员'];

export default async function UsersPage() {
  await requirePermission('users');
  const users = await prisma.user.findMany({ orderBy: { empNo: 'asc' } });

  return (
    <>
      <PageTitle title="用户与权限" />
      <Card title={`用户列表（${users.length}）`} noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>姓名</th><th>工号</th><th>登录名</th><th>部门</th><th>职务</th><th>角色</th>
              <th>手机</th><th>邮箱</th><th>状态</th><th>创建日期</th><th>最后登录</th>
            </tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.name}</b></td>
                  <td className="font-mono">{u.empNo}</td>
                  <td className="font-mono">{u.loginName}</td>
                  <td>{u.dept}</td><td>{u.post}</td>
                  <td><Tag tone="info">{u.role}</Tag></td>
                  <td className="font-mono text-[11.5px]">{u.phone ?? '—'}</td>
                  <td className="text-[11.5px]">{u.email ?? '—'}</td>
                  <td><Tag tone={u.status === '正常' ? 'ok' : 'mute'}>{u.status}</Tag></td>
                  <td className="font-mono">{fmtDate(u.createdAt)}</td>
                  <td className="font-mono text-[11.5px]">{fmtDateTime(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="角色权限矩阵" noPad>
        <table className="tb">
          <thead><tr><th>功能</th>{ROLE_COLS.map((r) => <th key={r} className="num">{r}</th>)}</tr></thead>
          <tbody>
            {FUNCS.map(([label, perm]) => (
              <tr key={label}>
                <td><b>{label}</b></td>
                {ROLE_COLS.map((r) => {
                  const yes = perm ? PERMISSIONS[r].includes(perm) : false;
                  return (
                    <td key={r} className="num font-semibold" style={{ color: yes ? '#2f7d4f' : '#b9c0c9' }}>
                      {yes ? '是' : '否'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="bd">
          <Hint tone="bad">
            <b>强制业务规则（服务端代码层校验，非仅界面隐藏）：</b><br />
            ① <b>审核人 ≠ 录入人</b> —— 主任本人录入的数据须由 QC&amp;QA 经理审核；<br />
            ② <b>放行人 ≠ 审核人</b> —— 避免自审自放；<br />
            ③ 任何角色（含 QC&amp;QA 经理）<b>不可物理删除</b> TestResult / AuditLog / WorkflowEvent / OOS / COA；<br />
            ④ 销售人员仅可读<b>已放行</b>数据，且仅见修约后的 COA 报告值，不可见内部预警值、Cpk、化验员与 OOS 调查详情。
          </Hint>
        </div>
      </Card>
    </>
  );
}
