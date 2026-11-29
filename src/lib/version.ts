/* ============================================================
   自动构建版本号（由 next.config.mjs 在每次启动/构建时自动注入）
   - Git / Vercel 环境：v{major}.{minor}.{commitCount} ({shortSha})
   - 非 Git 本地环境：v{major}.{minor} · Build {YYYYMMDD.HHmm}（Asia/Shanghai）
   ============================================================ */

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || 'v1.0';
export const BUILD_DATE = process.env.NEXT_PUBLIC_BUILD_DATE || '';
export const APP_VERSION_LABEL = BUILD_DATE
  ? `版本 ${APP_VERSION} · 更新于 ${BUILD_DATE}`
  : `版本 ${APP_VERSION}`;
