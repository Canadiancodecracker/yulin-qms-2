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

export const ROLES = ['化验员', '化验室主任', 'QC&QA经理', '销售人员', '系统管理员'] as const;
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
   权限矩阵 —— 服务端强制校验，非仅界面隐藏
   ------------------------------------------------------------ */
export type Permission =
  | 'entry' | 'submit' | 'myTasks' | 'allTasks' | 'assign' | 'sample'
  | 'review' | 'reject' | 'retest' | 'correct'
  | 'oos' | 'oosFinal' | 'release'
  | 'specView' | 'specEdit' | 'trend' | 'spc' | 'history'
  | 'query' | 'coaDownload' | 'coaTemplate' | 'customerMatch'
  | 'users' | 'audit';

export const PERMISSIONS: Record<Role, Permission[]> = {
  // 化验员可登记样品：现实中取样与样品登记多由当班化验员完成（夜班主任不在岗），
  // 且登记本身不构成质量判定，全过程有审计追踪。
  化验员: ['entry', 'submit', 'myTasks', 'sample', 'specView', 'query', 'coaDownload'],
  化验室主任: [
    'entry', 'submit', 'myTasks', 'allTasks', 'assign', 'sample',
    'review', 'reject', 'retest', 'correct', 'oos',
    'specView', 'trend', 'spc', 'history', 'query', 'coaDownload', 'customerMatch',
  ],
  'QC&QA经理': [
    'entry', 'submit', 'myTasks', 'allTasks', 'assign', 'sample',
    'review', 'reject', 'retest', 'correct', 'oos', 'oosFinal', 'release',
    'specView', 'specEdit', 'trend', 'spc', 'history',
    'query', 'coaDownload', 'coaTemplate', 'customerMatch', 'users', 'audit',
  ],
  销售人员: ['query', 'coaDownload', 'customerMatch'],
  系统管理员: ['users', 'audit', 'specView', 'query', 'coaDownload'],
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
  正常: 'ok', 禁用: 'mute', 离职: 'mute', 在库: 'ok', 已复查: 'info',
  现行有效: 'ok', 已失效: 'mute', 待调查: 'warn', 调查中: 'bad',
};
