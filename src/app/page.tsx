import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const u = await getSession();
  if (!u) redirect('/login');
  redirect(u.role === '销售人员' ? '/sales' : '/dashboard');
}
