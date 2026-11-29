/* ============================================================
   岗位权限与账号管理规则 —— 单元测试

   权限表是这套系统里最容易被「顺手改一下」的地方。
   把「谁能做什么」写成断言，任何一次放宽都会立刻红灯。
   ============================================================ */
import { describe, it, expect } from 'vitest';
import {
  ROLES, PERMISSIONS, HOME_PATH, ROLE_DESC, USER_STATUS,
  PRIVILEGED_ROLES, MAX_FAILED_ATTEMPTS, LOCK_MINUTES, PASSWORD_MAX_AGE_DAYS,
  can, type Permission, type Role,
} from '../src/lib/constants';

describe('权限表基本完整性', () => {
  it('五个角色都有权限配置、落地页和岗位说明', () => {
    for (const r of ROLES) {
      expect(PERMISSIONS[r], r).toBeDefined();
      expect(HOME_PATH[r], r).toBeTruthy();
      expect(ROLE_DESC[r], r).toBeTruthy();
    }
  });
  it('同一个权限不重复授予', () => {
    for (const r of ROLES) {
      expect(new Set(PERMISSIONS[r]).size, r).toBe(PERMISSIONS[r].length);
    }
  });
  it('没有角色可以删除质量数据（系统根本没有这个权限）', () => {
    const all = Object.values(PERMISSIONS).flat() as string[];
    for (const dead of ['delete', 'deleteResult', 'purge', 'root']) {
      expect(all, dead).not.toContain(dead);
    }
  });
});

describe('化验员：只录数据，不判定', () => {
  const R: Role = '化验员';
  it('能录入、提交、登记样品', () => {
    for (const p of ['entry', 'submit', 'sample'] as Permission[]) expect(can(R, p), p).toBe(true);
  });
  it.each<Permission>(['review', 'reject', 'correct', 'release', 'oos', 'oosFinal', 'specEdit', 'users', 'userRole', 'audit'])(
    '做不了：%s', (p) => { expect(can(R, p)).toBe(false); },
  );
});

describe('化验室主任：实验室内部全权，但不做放行', () => {
  const R: Role = '化验室主任';
  it('能审核、退回、复检、更正、超标调查', () => {
    for (const p of ['review', 'reject', 'retest', 'correct', 'oos'] as Permission[]) {
      expect(can(R, p), p).toBe(true);
    }
  });
  it('不能放行、不能下超标最终结论、不能改规格', () => {
    for (const p of ['release', 'oosFinal', 'specEdit'] as Permission[]) {
      expect(can(R, p), p).toBe(false);
    }
  });
  it('不管账号', () => {
    expect(can(R, 'users')).toBe(false);
    expect(can(R, 'userRole')).toBe(false);
  });
});

describe('QC&QA 经理：质量最终责任人', () => {
  const R: Role = 'QC&QA经理';
  it('有最终决定权与规格修订权', () => {
    for (const p of ['release', 'oosFinal', 'specEdit', 'audit'] as Permission[]) {
      expect(can(R, p), p).toBe(true);
    }
  });
  it('是唯一能变更岗位角色的人', () => {
    expect(can(R, 'userRole')).toBe(true);
    for (const r of ROLES.filter((x) => x !== R)) {
      expect(can(r, 'userRole'), r).toBe(false);
    }
  });
  it('是唯一能访问综合质量回顾与管理报告的人', () => {
    expect(can(R, 'qualityReport')).toBe(true);
    for (const r of ROLES.filter((x) => x !== R)) {
      expect(can(r, 'qualityReport'), r).toBe(false);
    }
  });
});

describe('销售人员：只对外，看不到内部过程', () => {
  const R: Role = '销售人员';
  it('能查已放行批次、下载 COA、做客户适配', () => {
    for (const p of ['query', 'coaDownload', 'customerMatch'] as Permission[]) {
      expect(can(R, p), p).toBe(true);
    }
  });
  it.each<Permission>(['entry', 'submit', 'review', 'release', 'oos', 'trend', 'spc', 'specEdit', 'users', 'audit'])(
    '看不到 / 做不了：%s', (p) => { expect(can(R, p)).toBe(false); },
  );
  it('落地页是销售查询', () => {
    expect(HOME_PATH[R]).toBe('/sales');
  });
});

describe('系统管理员：职责分离，只管账号与审计', () => {
  const R: Role = '系统管理员';
  it('能管账号、能查审计', () => {
    expect(can(R, 'users')).toBe(true);
    expect(can(R, 'audit')).toBe(true);
  });
  it.each<Permission>([
    'entry', 'submit', 'review', 'reject', 'correct', 'release',
    'oos', 'oosFinal', 'query', 'coaDownload', 'specView', 'specEdit', 'trend', 'spc',
  ])('碰不到质量数据：%s', (p) => { expect(can(R, p)).toBe(false); });

  it('不能变更岗位角色 —— 防止 IT 给自己开质量权限', () => {
    expect(can(R, 'userRole')).toBe(false);
  });
  it('落地页是账号管理，不是质量驾驶舱', () => {
    expect(HOME_PATH[R]).toBe('/users');
  });
  it('权限清单恰好只有这两项', () => {
    expect([...PERMISSIONS[R]].sort()).toEqual(['audit', 'users']);
  });
});

describe('账号管理的防越权设定', () => {
  it('受限角色包含 QC&QA 经理与系统管理员', () => {
    expect(PRIVILEGED_ROLES).toContain('QC&QA经理');
    expect(PRIVILEGED_ROLES).toContain('系统管理员');
  });
  it('管账号的权（users）与改角色的权（userRole）是分开的两项', () => {
    const usersHolders = ROLES.filter((r) => can(r, 'users'));
    const roleHolders = ROLES.filter((r) => can(r, 'userRole'));
    expect(usersHolders).toContain('系统管理员');
    expect(roleHolders).not.toContain('系统管理员');
    /* 改角色的人必然也能管账号，反过来不成立 */
    for (const r of roleHolders) expect(can(r, 'users'), r).toBe(true);
  });
  it('账号状态只有三种，且不含「删除」', () => {
    expect([...USER_STATUS]).toEqual(['正常', '禁用', '离职']);
    expect(USER_STATUS as readonly string[]).not.toContain('删除');
  });
});

describe('账号安全参数取值合理', () => {
  it('锁定阈值与时长在可用范围内', () => {
    expect(MAX_FAILED_ATTEMPTS).toBeGreaterThanOrEqual(3);
    expect(MAX_FAILED_ATTEMPTS).toBeLessThanOrEqual(10);
    expect(LOCK_MINUTES).toBeGreaterThanOrEqual(5);
  });
  it('口令有效期不超过一年', () => {
    expect(PASSWORD_MAX_AGE_DAYS).toBeGreaterThan(0);
    expect(PASSWORD_MAX_AGE_DAYS).toBeLessThanOrEqual(365);
  });
});

describe('空角色与伪造角色一律拒绝', () => {
  it('没有角色 → 什么都不能做', () => {
    expect(can(null, 'query')).toBe(false);
    expect(can(undefined, 'users')).toBe(false);
    expect(can('', 'entry')).toBe(false);
  });
  it('伪造的角色名 → 什么都不能做', () => {
    expect(can('超级管理员', 'release')).toBe(false);
    expect(can('admin', 'users')).toBe(false);
    expect(can('root', 'audit')).toBe(false);
  });
});
