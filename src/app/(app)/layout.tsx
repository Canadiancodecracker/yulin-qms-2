import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { can } from '@/lib/constants';
import { Shell } from '@/components/Shell';
import { AiAssistant } from '@/components/AiAssistant';
import { logoutAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  /* 新账号 / 刚被重置密码的：先改密码，别的哪儿都去不了 */
  if (user.mustChangePassword) redirect('/change-password?first=1');

  /* 系统管理员看不到质量数据，连待办角标都不该查 —— 职责分离 */
  const seesQuality = can(user.role, 'query');

  const [review, release, oos, myTasks, raw, ship, notifRows] = seesQuality
    ? await Promise.all([
        prisma.batch.count({ where: { status: '待审核' } }),
        prisma.batch.count({ where: { status: '待放行' } }),
        prisma.oOS.count({ where: { status: { not: '已关闭' } } }),
        prisma.batch.count({ where: { status: { in: ['检验中', '已退回', '复检中'] } } }),
        prisma.rawLot.count({ where: { status: { in: ['待检验', '检验中', '待审核', '已退回'] } } }),
        prisma.shipmentOrder.count({ where: { status: '待出库' } }),
        prisma.notification.findMany({ orderBy: { at: 'desc' }, take: 30 }),
      ])
    : [0, 0, 0, 0, 0, 0, await prisma.notification.findMany({ orderBy: { at: 'desc' }, take: 30 })] as const;

  const notifications = notifRows
    .filter((n) => n.roles.split(',').includes(user.role))
    .slice(0, 12)
    .map((n) => ({
      id: n.id, at: n.at.toISOString().replace('T', ' ').slice(0, 16),
      type: n.type, level: n.level, message: n.message, link: n.link,
    }));

  return (
    <Shell
      user={{ name: user.name, role: user.role, dept: user.dept, post: user.post, empNo: user.empNo }}
      badges={{ review, release, oos, myTasks, raw, ship }}
      notifications={notifications}
      logout={logoutAction}
    >
      {children}
      <AiAssistant role={user.role} userName={user.name} />
    </Shell>
  );
}
