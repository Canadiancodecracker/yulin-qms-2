import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { Shell } from '@/components/Shell';
import { logoutAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  const [review, release, oos, myTasks, notifRows] = await Promise.all([
    prisma.batch.count({ where: { status: '待审核' } }),
    prisma.batch.count({ where: { status: '待放行' } }),
    prisma.oOS.count({ where: { status: { not: '已关闭' } } }),
    prisma.batch.count({ where: { status: { in: ['检验中', '已退回', '复检中'] } } }),
    prisma.notification.findMany({ orderBy: { at: 'desc' }, take: 30 }),
  ]);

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
      badges={{ review, release, oos, myTasks }}
      notifications={notifications}
      logout={logoutAction}
    >
      {children}
    </Shell>
  );
}
