import type { Metadata, Viewport } from 'next';
import './globals.css';
import { APP_NAME, APP_SUB } from '@/lib/constants';

export const metadata: Metadata = {
  title: `${APP_NAME} — ${APP_SUB}`,
  description: '双氰胺 QC&QA 质量数据管理系统：检验数据、审核放行、OOS、SPC 趋势分析与 COA 管理',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
