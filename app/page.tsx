import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { HOME_PATH, type Role } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const u = await getSession();
  if (!u) redirect('/login');
  if (u.mustChangePassword) redirect('/change-password?first=1');
  redirect(HOME_PATH[u.role as Role] ?? '/dashboard');
}
