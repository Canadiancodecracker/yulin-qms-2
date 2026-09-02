import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import {
  PERMISSIONS, ROLES, ROLE_DESC, USER_STATUS, PRIVILEGED_ROLES,
  MAX_FAILED_ATTEMPTS, LOCK_MINUTES, PASSWORD_MAX_AGE_DAYS,
  can, type Permission, type Role,
} from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, Kpi, fmtDate, fmtDateTime } from '@/components/ui';
import { SignButton } from '@/components/actions-ui';
import {
  createUserAction, updateUserAction, changeUserRoleAction,
  setUserStatusAction, resetPasswordAction, unlockUserAction,
} from '@/app/actions';
import { ManageButton, Field, Select, Area } from './forms';

export const dynamic = 'force-dynamic';

const FUNCS: [string, Permission | null][] = [
  ['输入检测结果', 'entry'], ['修改草稿', 'entry'], ['修改已提交结果', 'correct'],
  ['删除检测结果', null], ['审核结果', 'review'], ['最终放行', 'release'],
  ['OOS 调查', 'oos'], ['OOS 最终决定', 'oosFinal'], ['修改产品规格', 'specEdit'],
  ['查看趋势 / SPC', 'trend'], ['查询已放行批次', 'query'], ['下载 COA', 'coaDownload'],
  ['查看库存', 'stockView'], ['挑货下单（销售）', 'shipRequest'],
  ['确认发货（仓库）', 'shipRelease'], ['入库 / 改库位', 'stockIn'],
  ['盘点调整 / 冻结', 'stockAdjust'], ['查看全部出库单', 'stockAll'],
  ['账号管理', 'users'], ['变更岗位角色', 'userRole'], ['审计追踪', 'audit'],
];

/** 账号是否处于锁定状态（锁定期未过） */
function lockState(lockedAt: Date | null, failed: number) {
  if (!lockedAt) return { locked: false, failed };
  const passed = (Date.now() - lockedAt.getTime()) / 60000;
  return { locked: passed < LOCK_MINUTES, failed };
}

export default async function UsersPage() {
  const me = await requirePermission('users');
  const users = await prisma.user.findMany({ orderBy: [{ status: 'asc' }, { empNo: 'asc' }] });

  /* 系统管理员不能造经理和另一个管理员，界面上就不给这两个选项 */
  const creatableRoles = (me.role === '系统管理员'
    ? ROLES.filter((r) => !PRIVILEGED_ROLES.includes(r))
    : [...ROLES]) as string[];

  const active = users.filter((u) => u.status === '正常');
  const locked = users.filter((u) => lockState(u.lockedAt, u.failedAttempts).locked);
  const mustChange = users.filter((u) => u.mustChangePassword && u.status === '正常');
  const stale = active.filter((u) => {
    const t = u.passwordChangedAt ?? u.createdAt;
    return (Date.now() - t.getTime()) / 86400000 > PASSWORD_MAX_AGE_DAYS;
  });

  const canRole = can(me.role, 'userRole');

  const newUserFields = (
    <>
      <Field label="登录名" name="loginName" required hint="小写字母开头，3–20 位" placeholder="如 zhangmin" />
      <Field label="姓名" name="name" required placeholder="如 张 敏" />
      <Field label="工号" name="empNo" required placeholder="如 HK-2024-118" />
      <Field label="部门" name="dept" required placeholder="如 质量部/化验室" />
      <Field label="职务" name="post" required placeholder="如 化验员" />
      <Select label="岗位角色" name="role" required options={creatableRoles} />
      <Field label="手机" name="phone" placeholder="选填" />
      <Field label="邮箱" name="email" type="email" placeholder="选填" />
      <Area label="备注" name="remark" placeholder="如：2024-06 入职，接替李某岗位" />
    </>
  );

  return (
    <>
      <PageTitle
        title="用户与权限"
        sub="账号的建立、停用与口令重置全部留痕；岗位角色变更需 QC&QA 经理电子签名"
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="在岗账号" value={active.length} sub={`共 ${users.length} 个账号`} />
        <Kpi label="已锁定" value={locked.length} sub="连续输错密码" tone={locked.length ? 'bad' : 'pri'} />
        <Kpi label="待改初始密码" value={mustChange.length} sub="新建或刚重置" tone={mustChange.length ? 'warn' : 'pri'} />
        <Kpi label="口令超期" value={stale.length} sub={`超过 ${PASSWORD_MAX_AGE_DAYS} 天未换`} tone={stale.length ? 'warn' : 'pri'} />
      </div>

      <Card
        title={`账号列表（${users.length}）`}
        right={
          <ManageButton
            label="＋ 新建账号"
            variant="pri"
            title="新建账号"
            submitLabel="建立账号"
            hint={
              <>
                建好后系统会生成一个<b>初始密码</b>，请当面交给本人；对方首次登录必须自行更换。
                初始密码同时也是<b>电子签名 PIN</b>。
                {me.role === '系统管理员' && (
                  <div className="mt-1">
                    按职责分离原则，系统管理员<b>不能创建 QC&QA 经理和系统管理员账号</b>，这两类账号请由 QC&QA 经理建立。
                  </div>
                )}
              </>
            }
            fields={newUserFields}
            action={createUserAction}
          />
        }
        noPad
      >
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>姓名</th><th>工号</th><th>登录名</th><th>部门 / 职务</th><th>角色</th>
              <th>联系方式</th><th>状态</th><th>最后登录</th><th>口令</th><th style={{ minWidth: 230 }}>操作</th>
            </tr></thead>
            <tbody>
              {users.map((u) => {
                const st = lockState(u.lockedAt, u.failedAttempts);
                const self = u.id === me.id;
                const pwAge = u.passwordChangedAt ?? u.createdAt;
                const overdue = (Date.now() - pwAge.getTime()) / 86400000 > PASSWORD_MAX_AGE_DAYS;
                return (
                  <tr key={u.id} className={u.status === '正常' ? '' : 'opacity-60'}>
                    <td>
                      <b>{u.name}</b>
                      {self && <span className="text-ink-3 text-[11px]"> （我）</span>}
                    </td>
                    <td className="font-mono">{u.empNo}</td>
                    <td className="font-mono">{u.loginName}</td>
                    <td className="text-[11.5px]">{u.dept}<div className="text-ink-3">{u.post}</div></td>
                    <td><Tag tone={PRIVILEGED_ROLES.includes(u.role as Role) ? 'warn' : 'info'}>{u.role}</Tag></td>
                    <td className="text-[11.5px]">
                      <div className="font-mono">{u.phone ?? '—'}</div>
                      <div className="text-ink-3">{u.email ?? '—'}</div>
                    </td>
                    <td>
                      <Tag tone={u.status === '正常' ? 'ok' : 'mute'}>{u.status}</Tag>
                      {st.locked && <div className="mt-0.5"><Tag tone="bad">已锁定</Tag></div>}
                    </td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(u.lastLoginAt) || '从未登录'}</td>
                    <td className="text-[11.5px]">
                      {u.mustChangePassword
                        ? <Tag tone="warn">待更换</Tag>
                        : overdue ? <Tag tone="warn">已超期</Tag> : <Tag tone="ok">正常</Tag>}
                      <div className="text-ink-3 font-mono">{fmtDate(u.passwordChangedAt) || '未改过'}</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <ManageButton
                          label="改资料" small title={`修改资料 —— ${u.name}`}
                          hint="这里只改联系方式和岗位描述。要换岗位角色，请用「换角色」。"
                          fields={
                            <>
                              <input type="hidden" name="id" value={u.id} />
                              <Field label="姓名" name="name" required defaultValue={u.name} />
                              <Field label="部门" name="dept" required defaultValue={u.dept} />
                              <Field label="职务" name="post" required defaultValue={u.post} />
                              <Field label="手机" name="phone" defaultValue={u.phone} />
                              <Field label="邮箱" name="email" type="email" defaultValue={u.email} />
                              <Area label="备注" name="remark" defaultValue={u.remark} />
                            </>
                          }
                          action={updateUserAction}
                          submitLabel="保存"
                        />

                        {canRole && (
                          <SignButton
                            label="换角色"
                            variant="default"
                            title={`变更岗位角色 —— ${u.name}`}
                            meaning="我确认此人已完成相应岗位的培训与授权，由我承担该授权的质量责任"
                            target={`${u.name}（${u.empNo}）当前角色：${u.role}`}
                            warning={
                              <>
                                岗位角色决定这个人能审核什么、能放行什么。<b>变更立刻生效</b>，
                                对方下一次点任何按钮时就按新角色算。变更记录永久留在审计追踪里。
                              </>
                            }
                            fields={
                              <div className="mt-3">
                                <input type="hidden" name="id" value={u.id} />
                                <label className="lbl">变更为</label>
                                <select name="role" required defaultValue="" className="fi">
                                  <option value="" disabled>请选择新角色…</option>
                                  {ROLES.filter((r) => r !== u.role).map((r) => (
                                    <option key={r} value={r}>{r}</option>
                                  ))}
                                </select>
                                <label className="lbl mt-2.5">变更原因（必填）</label>
                                <textarea name="reason" required rows={2} className="fi"
                                          placeholder="如：2026-08 转岗至化验室主任，已完成上岗培训" />
                              </div>
                            }
                            action={changeUserRoleAction}
                            disabled={u.id === me.id}
                            disabledReason="不能变更自己的角色"
                          />
                        )}

                        <ManageButton
                          label="重置密码" small title={`重置密码 —— ${u.name}`}
                          hint={
                            <>
                              会生成一个新的初始密码（同时也是电子签名 PIN），
                              <b>请当面交给本人</b>，对方登录后必须立即更换。原密码立即失效。
                            </>
                          }
                          fields={
                            <>
                              <input type="hidden" name="id" value={u.id} />
                              <Area label="重置原因（必填，记入审计）" name="reason" required
                                    placeholder="如：本人遗忘密码，已电话核实身份" />
                            </>
                          }
                          action={resetPasswordAction}
                          submitLabel="重置"
                        />

                        {st.locked && (
                          <ManageButton
                            label="解锁" small variant="ok" title={`解锁账号 —— ${u.name}`}
                            hint={`该账号连续输错 ${u.failedAttempts} 次密码已被锁定。确认是本人操作失误后可立即解锁。`}
                            fields={<input type="hidden" name="id" value={u.id} />}
                            action={unlockUserAction}
                            submitLabel="立即解锁"
                          />
                        )}

                        {u.status === '正常' ? (
                          <ManageButton
                            label="停用" small variant="bad" title={`停用账号 —— ${u.name}`}
                            hint={
                              <>
                                停用后该账号<b>立即无法登录</b>，正在使用的会话也会被踢下线。
                                此人已签过的记录、已录的数据<b>全部保留</b>，不受影响。
                              </>
                            }
                            fields={
                              <>
                                <input type="hidden" name="id" value={u.id} />
                                <Select label="改为" name="status" required
                                        options={USER_STATUS.filter((s) => s !== '正常') as unknown as string[]}
                                        hint="离职用于人员离岗，禁用用于临时停权" />
                                <Area label="原因（必填，记入审计）" name="reason" required
                                      placeholder="如：2026-08-31 办理离职手续" />
                              </>
                            }
                            action={setUserStatusAction}
                            submitLabel="确认停用"
                            disabled={self}
                            disabledReason="不能停用自己的账号"
                          />
                        ) : (
                          <ManageButton
                            label="恢复" small variant="ok" title={`恢复账号 —— ${u.name}`}
                            hint="恢复后该账号可以重新登录，锁定与错误次数一并清零。"
                            fields={
                              <>
                                <input type="hidden" name="id" value={u.id} />
                                <input type="hidden" name="status" value="正常" />
                                <Area label="原因" name="reason" placeholder="如：返岗复职" />
                              </>
                            }
                            action={setUserStatusAction}
                            submitLabel="恢复在岗"
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="岗位角色说明">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {ROLES.map((r) => (
            <div key={r} className="border border-line rounded px-3 py-2.5">
              <div className="flex items-center gap-2 mb-1">
                <Tag tone={PRIVILEGED_ROLES.includes(r) ? 'warn' : 'info'}>{r}</Tag>
                <span className="text-ink-3 text-[11.5px]">
                  在岗 {users.filter((u) => u.role === r && u.status === '正常').length} 人
                </span>
              </div>
              <div className="text-[12px] text-ink-2 leading-relaxed">{ROLE_DESC[r]}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="角色权限矩阵" noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr><th>功能</th>{ROLES.map((r) => <th key={r} className="num">{r}</th>)}</tr></thead>
            <tbody>
              {FUNCS.map(([label, perm]) => (
                <tr key={label}>
                  <td><b>{label}</b></td>
                  {ROLES.map((r) => {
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
        </div>
        <div className="bd">
          <Hint tone="bad">
            <b>强制业务规则（服务端代码层校验，非仅界面隐藏）：</b><br />
            ① <b>审核人 ≠ 录入人</b> —— 主任本人录入的数据须由 QC&amp;QA 经理审核；<br />
            ② <b>放行人 ≠ 审核人</b> —— 避免自审自放；<br />
            ③ 任何角色（含 QC&amp;QA 经理）<b>不可物理删除</b> TestResult / AuditLog / WorkflowEvent / OOS / COA；<br />
            ④ 销售人员仅可读<b>已放行</b>数据，且仅见修约后的 COA 报告值，不可见内部预警值、Cpk、化验员与 OOS 调查详情；<br />
            ⑤ <b>系统管理员不看质量数据</b> —— 只管账号与审计，防止 IT 人员越权查看或篡改质量记录；<br />
            ⑥ <b>变更岗位角色只有 QC&amp;QA 经理能做</b>，且需电子签名 —— 管理员无法给自己开质量权限；<br />
            ⑦ 不能停用自己，也不能停掉<b>最后一位在岗的 QC&amp;QA 经理或系统管理员</b>；<br />
            ⑧ <b>下单人 ≠ 发货人</b> —— 销售只能提交出库申请，货由仓库核对后发出，
            没有任何岗位同时拥有这两项权限；<br />
            ⑨ 库存<b>不许超卖</b>：可用量校验与扣减在同一个数据库事务里完成，
            两个业务员同时挑同一批货时，后提交的那个会被拦下。
          </Hint>
        </div>
      </Card>

      <Card title="账号安全规则">
        <Hint tone="warn">
          ① 连续输错密码 <b>{MAX_FAILED_ATTEMPTS}</b> 次，账号自动锁定 <b>{LOCK_MINUTES}</b> 分钟；
          锁定期满自动解除，管理员也可随时手工解锁。<br />
          ② 新建账号与重置密码后，<b>首次登录必须更换初始密码</b>，不换就进不了系统。<br />
          ③ 建议每 <b>{PASSWORD_MAX_AGE_DAYS}</b> 天更换一次密码；超期账号在上表「口令」列标黄提示。<br />
          ④ <b>账号不做物理删除</b>：人员离职改为「离职」状态，其历史签名与检验记录永久保留，
          否则过去的检验报告将失去可追溯的签署人。
        </Hint>
      </Card>
    </>
  );
}
