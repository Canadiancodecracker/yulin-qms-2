/* ============================================================
   仓库 —— 单元测试

   重点验三件事：
     ① 可用量的算法 —— 整个模块的正确性都压在这个公式上；
     ② 超卖拦不拦得住 —— 多个业务员抢同一批货是最容易出事故的地方；
     ③ 岗位隔离 —— 销售不能自己发货，仓库不能碰质量数据。
   ============================================================ */
import { describe, it, expect } from 'vitest';
import { available, onHand, canTake, isCleared, EPS, type QtyLike } from '../src/lib/stock-calc';
import {
  ROLES, PERMISSIONS, HOME_PATH, ROLE_DESC,
  STOCK_STATUS, SHIPMENT_STATUS, MOVE_TYPES, SHIPMENT_OPEN,
  DEMO_ACCOUNTS, DEMO_GROUPS,
  can, type Permission, type Role,
} from '../src/lib/constants';

const lot = (qtyIn: number, qtyOut = 0, qtyLock = 0): QtyLike => ({ qtyIn, qtyOut, qtyLock });

describe('库存算术', () => {
  it('刚入库时，全部可挑', () => {
    const l = lot(30);
    expect(onHand(l)).toBe(30);
    expect(available(l)).toBe(30);
  });

  it('被下单占用后，在库不变但可挑减少 —— 货还在垛上，只是名花有主', () => {
    const l = lot(30, 0, 12);
    expect(onHand(l)).toBe(30);
    expect(available(l)).toBe(18);
  });

  it('发货后在库与可挑同时减少', () => {
    const l = lot(30, 12, 0);
    expect(onHand(l)).toBe(18);
    expect(available(l)).toBe(18);
  });

  it('部分发货 + 部分占用，两个数字各算各的', () => {
    const l = lot(30, 10, 8);
    expect(onHand(l)).toBe(20);   // 垛上还有 20
    expect(available(l)).toBe(12); // 但只能再卖 12
  });

  it('全部发完 → 可挑归零，标记已出清', () => {
    const l = lot(30, 30, 0);
    expect(available(l)).toBe(0);
    expect(isCleared(l)).toBe(true);
  });

  it('还剩一点点就不算出清', () => {
    expect(isCleared(lot(30, 29.9))).toBe(false);
  });

  it('吨位保留三位小数 —— 过磅单精度是公斤级', () => {
    expect(available(lot(0.1 + 0.2, 0, 0))).toBe(0.3);
    expect(available(lot(28.4567, 3.1234, 1.0001))).toBe(24.333);
  });
});

describe('超卖拦截', () => {
  const l = lot(30, 0, 25);   // 30 吨入库，25 吨已被别人占，只剩 5 吨

  it('要的量在可用范围内 → 放行', () => {
    expect(canTake(l, 5)).toBe(true);
    expect(canTake(l, 3.5)).toBe(true);
  });

  it('要的量超过可用 → 拦下，这就是防止两个业务员卖同一批货', () => {
    expect(canTake(l, 5.01)).toBe(false);
    expect(canTake(l, 30)).toBe(false);
  });

  it('刚好等于可用量 → 放行（正好清空）', () => {
    expect(canTake(l, 5)).toBe(true);
  });

  it('容差之内的浮点误差不算超卖', () => {
    expect(canTake(l, 5 + EPS / 2)).toBe(true);
  });

  it('零和负数一律拒绝 —— 出库单上不该出现 0 吨或负数', () => {
    expect(canTake(l, 0)).toBe(false);
    expect(canTake(l, -1)).toBe(false);
  });

  it('已经被占满的批次一点都挑不动', () => {
    const full = lot(30, 0, 30);
    expect(available(full)).toBe(0);
    expect(canTake(full, 0.001)).toBe(false);
  });

  it('已发完的批次也挑不动', () => {
    expect(canTake(lot(30, 30, 0), 1)).toBe(false);
  });
});

describe('销售看不到已出库的货 —— 靠公式保证，不靠界面过滤', () => {
  it('发货后可用量归零，自然从可挑列表消失', () => {
    const before = lot(20, 0, 0);
    const afterOrder = lot(20, 0, 20);   // 下单：预留
    const afterShip = lot(20, 20, 0);    // 发货：扣减

    expect(available(before)).toBe(20);   // 挑得到
    expect(available(afterOrder)).toBe(0); // 别人下单后，挑不到了
    expect(available(afterShip)).toBe(0);  // 发货后，还是挑不到
  });

  it('但仓库那边看得出区别：预留时货还在，发货后货没了', () => {
    expect(onHand(lot(20, 0, 20))).toBe(20);  // 预留：垛上还有
    expect(onHand(lot(20, 20, 0))).toBe(0);   // 发货：垛上没了
  });

  it('撤单后货回到可挑池 —— 预留是可逆的，出库不可逆', () => {
    expect(available(lot(20, 0, 20))).toBe(0);
    expect(available(lot(20, 0, 0))).toBe(20);
  });
});

describe('仓库管理员岗位', () => {
  const R: Role = '仓库管理员';

  it('在角色清单里，有落地页和岗位说明', () => {
    expect([...ROLES]).toContain(R);
    expect(HOME_PATH[R]).toBe('/stock');
    expect(ROLE_DESC[R]).toBeTruthy();
  });

  it('能入库、发货、盘点、看全部出库单', () => {
    for (const p of ['stockView', 'stockAll', 'stockIn', 'shipRelease', 'stockAdjust'] as Permission[]) {
      expect(can(R, p), p).toBe(true);
    }
  });

  it('能查批号、下载 COA —— 发货要随车附证书', () => {
    expect(can(R, 'query')).toBe(true);
    expect(can(R, 'coaDownload')).toBe(true);
  });

  it.each<Permission>([
    'entry', 'submit', 'review', 'release', 'oos', 'oosFinal',
    'specView', 'specEdit', 'trend', 'spc',
    'rawView', 'rawEntry', 'rawReview',
    'users', 'audit',
  ])('管货不管质量，碰不到：%s', (p) => {
    expect(can('仓库管理员', p)).toBe(false);
  });

  it('不能自己下单 —— 下单是销售的事', () => {
    expect(can(R, 'shipRequest')).toBe(false);
  });
});

describe('销售人员在仓库里的边界', () => {
  const R: Role = '销售人员';

  it('能看库存、能下单', () => {
    expect(can(R, 'stockView')).toBe(true);
    expect(can(R, 'shipRequest')).toBe(true);
  });

  it('不能自己确认发货 —— 这是最要紧的一条职责分离', () => {
    expect(can(R, 'shipRelease')).toBe(false);
  });

  it('不能入库、不能盘点、不能冻结', () => {
    for (const p of ['stockIn', 'stockAdjust'] as Permission[]) {
      expect(can(R, p), p).toBe(false);
    }
  });

  it('看不到别人的出库单（没有 stockAll）', () => {
    expect(can(R, 'stockAll')).toBe(false);
  });
});

describe('岗位之间的分工', () => {
  it('下单的人和发货的人是两拨人 —— 没有任何角色同时具备', () => {
    const both = ROLES.filter((r) => can(r, 'shipRequest') && can(r, 'shipRelease'));
    expect(both).toEqual([]);
  });

  it('QC&QA 经理看得到全部库存，但不发货 —— 质量放行 ≠ 货物发出', () => {
    expect(can('QC&QA经理', 'stockView')).toBe(true);
    expect(can('QC&QA经理', 'stockAll')).toBe(true);
    expect(can('QC&QA经理', 'shipRelease')).toBe(false);
    expect(can('QC&QA经理', 'shipRequest')).toBe(false);
  });

  it('化验室主任能看库存（知道哪批压着），但不碰出入库', () => {
    expect(can('化验室主任', 'stockView')).toBe(true);
    expect(can('化验室主任', 'stockIn')).toBe(false);
    expect(can('化验室主任', 'shipRelease')).toBe(false);
  });

  it('化验员和系统管理员完全不涉及仓库', () => {
    for (const r of ['化验员', '系统管理员'] as Role[]) {
      for (const p of ['stockView', 'stockIn', 'shipRequest', 'shipRelease', 'stockAdjust'] as Permission[]) {
        expect(can(r, p), `${r}-${p}`).toBe(false);
      }
    }
  });

  it('能发货的人必然看得到全部出库单', () => {
    for (const r of ROLES) {
      if (can(r, 'shipRelease')) expect(can(r, 'stockAll'), r).toBe(true);
    }
  });
});

describe('状态与流水类型', () => {
  it('库存状态三种，不含「删除」', () => {
    expect([...STOCK_STATUS]).toEqual(['在库', '已出清', '冻结']);
    expect(STOCK_STATUS as readonly string[]).not.toContain('删除');
  });

  it('出库单状态四种，撤回与驳回都保留单据而不是抹掉', () => {
    expect([...SHIPMENT_STATUS]).toEqual(['待出库', '已出库', '已撤回', '已驳回']);
  });

  it('只有「待出库」的单还能撤回或驳回', () => {
    expect([...SHIPMENT_OPEN]).toEqual(['待出库']);
    expect(SHIPMENT_OPEN).not.toContain('已出库');
  });

  it('流水类型覆盖全部数量变动场景', () => {
    for (const t of ['入库', '预留', '释放预留', '出库', '盘点调整']) {
      expect(MOVE_TYPES as readonly string[]).toContain(t);
    }
  });
});

describe('权限表整体自洽（含新角色）', () => {
  it('六个角色都有权限、落地页、岗位说明', () => {
    expect(ROLES.length).toBe(6);
    for (const r of ROLES) {
      expect(PERMISSIONS[r], r).toBeDefined();
      expect(HOME_PATH[r], r).toBeTruthy();
      expect(ROLE_DESC[r], r).toBeTruthy();
    }
  });
  it('没有角色重复授予同一个权限', () => {
    for (const r of ROLES) {
      expect(new Set(PERMISSIONS[r]).size, r).toBe(PERMISSIONS[r].length);
    }
  });
});

/* ============================================================
   演示账号名单

   加过一次教训：种子数据和登录页各写一份名单，新增仓库岗位时
   只改了种子，登录页那份漏了 —— 演示当场找不到仓库账号。
   现在两边都读 DEMO_ACCOUNTS，这组断言保证它不会再退化。
   ============================================================ */
describe('演示账号名单（单一来源）', () => {
  it('每个角色至少有一个演示账号 —— 演示时不会有哪个岗位登不进去', () => {
    for (const r of ROLES) {
      const has = DEMO_ACCOUNTS.some((a) => a.role === r);
      expect(has, `缺少 ${r} 的演示账号`).toBe(true);
    }
  });

  it('销售和仓库各有多个账号 —— 演示"互相看不到"和"不能自己发货"要用', () => {
    expect(DEMO_ACCOUNTS.filter((a) => a.role === '销售人员').length).toBeGreaterThanOrEqual(2);
    expect(DEMO_ACCOUNTS.filter((a) => a.role === '仓库管理员').length).toBeGreaterThanOrEqual(2);
  });

  it('登录名和工号都不重复', () => {
    const logins = DEMO_ACCOUNTS.map((a) => a.loginName);
    const empNos = DEMO_ACCOUNTS.map((a) => a.empNo);
    expect(new Set(logins).size).toBe(logins.length);
    expect(new Set(empNos).size).toBe(empNos.length);
  });

  it('每个账号的分组都在 DEMO_GROUPS 里 —— 否则登录页会漏显示', () => {
    for (const a of DEMO_ACCOUNTS) {
      expect(DEMO_GROUPS as readonly string[], `${a.loginName} 的分组 ${a.group} 不在分组列表里`)
        .toContain(a.group);
    }
  });

  it('每个分组都有账号 —— 空分组会在登录页留一个孤零零的标题', () => {
    for (const g of DEMO_GROUPS) {
      expect(DEMO_ACCOUNTS.some((a) => a.group === g), `分组 ${g} 是空的`).toBe(true);
    }
  });

  it('角色与分组对得上 —— 仓库管理员不该被归到销售组', () => {
    const EXPECT: Record<string, string> = {
      化验员: '质量', 化验室主任: '质量', 'QC&QA经理': '质量',
      销售人员: '销售', 仓库管理员: '仓库', 系统管理员: '系统',
    };
    for (const a of DEMO_ACCOUNTS) {
      expect(a.group, `${a.loginName}（${a.role}）分组不对`).toBe(EXPECT[a.role]);
    }
  });
});
