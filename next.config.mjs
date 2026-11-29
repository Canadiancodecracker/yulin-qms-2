import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function shanghaiParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const map = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    stamp: `${map.year}${map.month}${map.day}.${map.hour}${map.minute}`,
  };
}

function readGit(cmd) {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

function computeBuildMeta() {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  const rawVer = String(pkg.version || '1.0.0');
  const baseVer = rawVer.split('.').slice(0, 2).join('.') || rawVer;
  const { date, stamp } = shanghaiParts();

  const commitCount = readGit('git rev-list --count HEAD');
  const gitSha = readGit('git rev-parse --short HEAD');
  const vercelSha = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);
  const sha = gitSha || vercelSha;

  let version;
  if (commitCount && sha) {
    version = `v${baseVer}.${commitCount} (${sha})`;
  } else if (sha) {
    version = `v${baseVer} (${sha})`;
  } else {
    version = `v${baseVer} · Build ${stamp}`;
  }

  return { version, buildDate: date };
}

const { version, buildDate } = computeBuildMeta();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  experimental: { serverComponentsExternalPackages: ['@prisma/client', 'bcryptjs'] },
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_BUILD_DATE: buildDate,
  },
};
export default nextConfig;
