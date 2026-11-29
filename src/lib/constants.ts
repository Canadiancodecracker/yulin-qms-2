/* ============================================================
   集中常量定义（SQLite 不支持 enum，取值在此约定）
   ============================================================ */

export const APP_NAME = '煜林质量管理平台';
export const APP_SUB = '双氰胺 QC&QA 质量数据管理系统';
export const APP_EN = 'DCDA QC&QA MANAGEMENT SYSTEM';
export const COMPANY = '宁夏煜林化工有限公司';
export const COMPANY_EN = 'NINGXIA YULIN CHEMICAL CO., LTD.';
export const FORM_NO = 'QES/JL-8.5.2-01/A';

/** 产品等级，由高到低 —— rank 越小等级越高 */
export const GRADES = ['电子级', '医药级', '优+级', '优级品', '一级品', '合格品'] as const;
export type Grade = (typeof GRADES)[number];

export const ROLES = [
  '化验员', '化验室主任', 'QC&QA经理', '销售人员', '仓库管理员', '系统管理员',
] as const;
export type Role = (typeof ROLES)[number];

export const BATCH_STATUS = [
  '待取样', '已取样', '待分配', '检验中', '已退回', '检验完成',
  '待审核', '已审核', '待放行', '已放行', 'OOS', '复检中', '不合格', '已关闭',
] as const;
export type BatchStatus = (typeof BATCH_STATUS)[number];

export const RESULT_TYPES = ['首检', '复检', '更正', '重新取样检'] as const;

export const OOS_PHASES = [
  '发现', '初步调查', '实验室调查', '复检审批', '复检', '根因分析', 'QA决定', 'CAPA', '关闭',
] as const;

export const OOS_CAUSES = [
  '仪器问题', '标准液问题', '样品制备问题', '化验操作问题', '数据录入错误', '计算错误',
  '取样问题', '原料问题', '生产工艺问题', '设备问题', '原因未知',
] as const;

export const OOS_DECISIONS = [
  '放行', '不放行', '重新取样', '复检', '返工', '降级', '报废', '继续调查',
] as const;

export const SHIFTS = ['早', '中', '夜'] as const;

/* ------------------------------------------------------------
   原料检测
   ------------------------------------------------------------
   本厂自制两种原料：
     · 石灰氮（CaCN₂）—— 固体，按自制批号建检测记录
     · 二氧化碳气体   —— 连续气源，按班次监测
   与成品不同：原料不定等级、不发 COA，只判「准不准用」。
   ------------------------------------------------------------ */
export const MAT_CACN2 = 'CACN2';
export const MAT_CO2 = 'CO2';

export const RAW_STATUS = [
  '待检验', '检验中', '待审核', '已退回', '合格', '不合格',
] as const;
export type RawStatus = (typeof RAW_STATUS)[number];

/** 审核通过后对这批料的处置 */
export const RAW_DISPOSITION = ['准用', '让步使用', '退库处理', '报废'] as const;
export type RawDisposition = (typeof RAW_DISPOSITION)[number];

/** 哪些处置意味着这批料还能投产 */
export const RAW_USABLE: readonly string[] = ['准用', '让步使用'];

export const RAW_STATUS_STEP: Record<RawStatus, number> = {
  待检验: 0, 检验中: 1, 待审核: 2, 已退回: 1, 合格: 3, 不合格: 3,
};

/* ------------------------------------------------------------
   仓库
   ------------------------------------------------------------
   流向：检验放行 → 自动入库 → 销售勾选下单 → 仓库确认发货

   可用量 = 入库量 − 已出库量 − 已预留量
   销售看到的永远是可用量，所以别人下过单的、已发走的，他自然看不到。
   ------------------------------------------------------------ */
export const STOCK_STATUS = ['在库', '已出清', '冻结'] as const;
export type StockStatus = (typeof STOCK_STATUS)[number];

export const SHIPMENT_STATUS = ['待出库', '已出库', '已撤回', '已驳回'] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUS)[number];

/** 库存流水类型 —— 只增不改，仓库的永久台账 */
export const MOVE_TYPES = [
  '入库', '预留', '释放预留', '出库', '盘点调整', '冻结', '解冻',
] as const;
export type MoveType = (typeof MOVE_TYPES)[number];

/** 出库单还没发货、销售还能撤回的状态 */
export const SHIPMENT_OPEN: readonly string[] = ['待出库'];

/** 库位区，盘点和找货用 */
export const STOCK_AREAS = ['A区', 'B区', 'C区', '暂存区'] as const;

/* ------------------------------------------------------------
   账号管理
   ------------------------------------------------------------ */
export const USER_STATUS = ['正常', '禁用', '离职'] as const;
export type UserStatus = (typeof USER_STATUS)[number];

/** 连续输错几次锁定账号 */
export const MAX_FAILED_ATTEMPTS = 5;
/** 锁定后多少分钟自动解除（管理员也可手工解锁） */
export const LOCK_MINUTES = 30;
/** 口令建议多少天更换一次 */
export const PASSWORD_MAX_AGE_DAYS = 90;

/** 建账号时，系统管理员不能直接创建这两类账号（防止自我提权） */
export const PRIVILEGED_ROLES: Role[] = ['QC&QA经理', '系统管理员'];

/** 各角色登录后的落地页 —— 每个人一进来就是自己该看的那一屏 */
export const HOME_PATH: Record<Role, string> = {
  化验员: '/dashboard',
  化验室主任: '/dashboard',
  'QC&QA经理': '/dashboard',
  销售人员: '/sales',
  仓库管理员: '/stock',   // 一进来就是仓库，别的用不上
  系统管理员: '/users',   // 管理员没有质量数据可看，直接落到账号管理
};

export const ROLE_DESC: Record<Role, string> = {
  化验员: '录入检测数据、登记样品、提交审核。不能审核自己录的数据，不做放行决定。',
  化验室主任: '分配任务、审核结果、批准复检、数据更正、OOS 调查。不做最终放行。',
  'QC&QA经理': '质量最终责任人：放行、OOS 最终决定、规格修订、变更账号角色、审计追踪。',
  销售人员: '按批号查询已放行批次、下载 COA、客户规格匹配；在仓库可用库存里勾选下出库单。看不到内部检验过程，也不能自己发货。',
  仓库管理员: '成品入库、库位管理、按出库单核对发货、盘点调整。管货不管质量，看不到检验过程。',
  系统管理员: '只管账号与审计追踪。按职责分离原则，看不到任何质量数据。',
};

/* ------------------------------------------------------------
   演示账号 —— 全系统唯一一份名单

   为什么要放在这里：
     以前种子数据写一份、登录页又写一份，加了新岗位只改了种子，
     登录页那份就漏了，演示时找不到仓库账号。
     现在两边都从这里读，改一处两边同时生效，不可能再对不上。

   注意：正式上线时把 DEMO_ACCOUNTS 整个清空即可 ——
   登录页的快捷入口会自动消失，种子数据也不再建演示账号。
   ------------------------------------------------------------ */
export interface DemoAccount {
  group: '质量' | '销售' | '仓库' | '系统';
  loginName: string; name: string; role: Role;
  empNo: string; dept: string; post: string;
  phone: string; email: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { group: '质量', loginName: 'analyst',    name: '张 敏',    role: '化验员',     empNo: 'HK-2019-047', dept: '质量部/化验室', post: '化验员',    phone: '138****2041', email: 'zhangmin@yulin.com' },
  { group: '质量', loginName: 'analyst2',   name: '王 磊',    role: '化验员',     empNo: 'HK-2021-102', dept: '质量部/化验室', post: '化验员',    phone: '139****7788', email: 'wanglei@yulin.com' },
  { group: '质量', loginName: 'supervisor', name: '李建国',   role: '化验室主任', empNo: 'HK-2012-008', dept: '质量部/化验室', post: '化验室主任', phone: '137****3355', email: 'lijianguo@yulin.com' },
  { group: '质量', loginName: 'qamanager',  name: '王秀英',   role: 'QC&QA经理',  empNo: 'HK-2010-002', dept: '质量部',        post: 'QC&QA经理',  phone: '136****9012', email: 'wangxiuying@yulin.com' },

  { group: '销售', loginName: 'sales',      name: '陈 涛',    role: '销售人员',   empNo: 'HK-2020-311', dept: '销售部',        post: '销售主管',   phone: '135****4466', email: 'chentao@yulin.com' },
  { group: '销售', loginName: 'sales2',     name: '李 梅',    role: '销售人员',   empNo: 'HK-2022-415', dept: '销售部',        post: '业务员',     phone: '133****8821', email: 'limei@yulin.com' },
  { group: '销售', loginName: 'sales3',     name: '周文斌',   role: '销售人员',   empNo: 'HK-2023-508', dept: '销售部',        post: '业务员',     phone: '132****6093', email: 'zhouwenbin@yulin.com' },

  { group: '仓库', loginName: 'wh',         name: '赵国强',   role: '仓库管理员', empNo: 'HK-2015-076', dept: '仓储部',        post: '仓库主管',   phone: '138****5512', email: 'zhaoguoqiang@yulin.com' },
  { group: '仓库', loginName: 'wh2',        name: '刘建军',   role: '仓库管理员', empNo: 'HK-2019-203', dept: '仓储部',        post: '库管员',     phone: '137****7734', email: 'liujianjun@yulin.com' },

  { group: '系统', loginName: 'admin',      name: '系统管理员', role: '系统管理员', empNo: 'HK-SYS-001', dept: '信息部',       post: '系统管理员', phone: '—',           email: 'admin@yulin.com' },
];

/** 登录页按部门分组显示，别把十个账号堆成一坨 */
export const DEMO_GROUPS = ['质量', '销售', '仓库', '系统'] as const;

/* ------------------------------------------------------------
   权限矩阵 —— 服务端强制校验，非仅界面隐藏
   ------------------------------------------------------------ */
export type Permission =
  | 'entry' | 'submit' | 'myTasks' | 'allTasks' | 'assign' | 'sample'
  | 'review' | 'reject' | 'retest' | 'correct'
  | 'oos' | 'oosFinal' | 'release'
  | 'specView' | 'specEdit' | 'trend' | 'spc' | 'history'
  | 'query' | 'coaDownload' | 'coaTemplate' | 'customerMatch'
  | 'rawView'      // 查看原料检测记录
  | 'rawEntry'     // 录入原料检测数据
  | 'rawReview'    // 审核原料并判准用 / 不准用
  | 'rawNew'       // 建立原料检测记录（开批 / 开班次）
  | 'stockView'    // 查看库存
  | 'stockAll'     // 查看全部出库单（销售只看得到自己下的）
  | 'stockIn'      // 入库确认、库位调整
  | 'shipRequest'  // 提交出库申请（销售勾选下单）
  | 'shipRelease'  // 确认发货 —— 仓库的放行动作
  | 'stockAdjust'  // 盘点调整、冻结解冻
  | 'users'        // 账号管理：建账号、改资料、停用、重置密码、解锁
  | 'userRole'     // 变更角色 —— 质量责任，不归 IT
  | 'qualityReport' // 综合质量回顾与管理报告 —— 仅 QC&QA 经理可见
  | 'audit';

export const PERMISSIONS: Record<Role, Permission[]> = {
  // 化验员可登记样品：现实中取样与样品登记多由当班化验员完成（夜班主任不在岗），
  // 且登记本身不构成质量判定，全过程有审计追踪。
  化验员: [
    'entry', 'submit', 'myTasks', 'sample', 'specView', 'query', 'coaDownload',
    'rawView', 'rawEntry', 'rawNew',
  ],
  化验室主任: [
    'entry', 'submit', 'myTasks', 'allTasks', 'assign', 'sample',
    'review', 'reject', 'retest', 'correct', 'oos',
    'specView', 'trend', 'spc', 'history', 'query', 'coaDownload', 'customerMatch',
    'rawView', 'rawEntry', 'rawNew', 'rawReview',
    'stockView',   // 能看库存（知道哪批货还压在库里），但不碰出入库操作
  ],
  'QC&QA经理': [
    'entry', 'submit', 'myTasks', 'allTasks', 'assign', 'sample',
    'review', 'reject', 'retest', 'correct', 'oos', 'oosFinal', 'release',
    'specView', 'specEdit', 'trend', 'spc', 'history',
    'query', 'coaDownload', 'coaTemplate', 'customerMatch',
    'rawView', 'rawEntry', 'rawNew', 'rawReview',
    /* 经理能看全部库存与出库单，但**不发货** ——
       质量放行和货物发出是两回事，发货由仓库执行，经理只监督。 */
    'stockView', 'stockAll',
    'qualityReport',
    'users', 'userRole', 'audit',
  ],
  销售人员: [
    'query', 'coaDownload', 'customerMatch',
    /* 销售只看得到「可用」的货，并且只能提交申请，不能自己确认发货 */
    'stockView', 'shipRequest',
  ],
  /* 仓库管理员：管货不管质量。
     能看批号、下载 COA（发货要随车附证书），但看不到检验过程、
     趋势分析、原料数据 —— 那些与发货无关。 */
  仓库管理员: [
    'query', 'coaDownload',
    'stockView', 'stockAll', 'stockIn', 'shipRelease', 'stockAdjust',
  ],
  /* 职责分离：系统管理员只管账号与审计，看不到任何质量数据。
     防止 IT 人员越权查看或篡改质量记录，也防止其给自己开质量权限
     —— 变更角色需要 userRole，只有 QC&QA 经理有。 */
  系统管理员: ['users', 'audit'],
};

export function can(role: string | undefined | null, p: Permission): boolean {
  if (!role) return false;
  const list = PERMISSIONS[role as Role];
  return !!list && list.includes(p);
}

/* ------------------------------------------------------------
   判定结论
   ------------------------------------------------------------ */
export type Verdict = '合格' | '降级建议' | 'OOS' | '待检';
export type ItemVerdict = '合格' | '预警' | '超标' | '不检测' | '待检';

export const STATUS_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'info' | 'mute'> = {
  待取样: 'mute', 已取样: 'mute', 待分配: 'mute', 检验中: 'info', 已退回: 'bad',
  检验完成: 'info', 待审核: 'info', 已审核: 'info', 待放行: 'warn', 已放行: 'ok',
  OOS: 'bad', 复检中: 'warn', 不合格: 'bad', 已关闭: 'mute',
  合格: 'ok', 预警: 'warn', 超标: 'bad', 不检测: 'mute', 待检: 'mute', 降级建议: 'warn',
  待检验: 'mute', 准用: 'ok', 让步使用: 'warn', 退库处理: 'bad', 报废: 'bad',
  在库: 'ok', 已出清: 'mute', 冻结: 'bad',
  待出库: 'warn', 已出库: 'ok', 已撤回: 'mute', 已驳回: 'bad',
  正常: 'ok', 禁用: 'mute', 离职: 'mute', 已复查: 'info',
  现行有效: 'ok', 已失效: 'mute', 待调查: 'warn', 调查中: 'bad',
};
