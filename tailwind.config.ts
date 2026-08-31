import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#1b2430', 2: '#4a5768', 3: '#7b8794' },
        line: { DEFAULT: '#dfe3e9', 2: '#eef1f5' },
        nav: { DEFAULT: '#1e2a3a', dark: '#16202c', hl: '#2b3b50', text: '#b9c4d2' },
        pri: { DEFAULT: '#1f5fa8', dark: '#17497f', soft: '#e8f0f9' },
        ok: { DEFAULT: '#2f7d4f', bg: '#e9f4ed' },
        warn: { DEFAULT: '#a76a00', bg: '#fdf3e2' },
        bad: { DEFAULT: '#b3261e', bg: '#fbeceb' },
        mute: { DEFAULT: '#6b7684', bg: '#eef0f3' },
      },
      fontFamily: {
        sans: ['"Microsoft YaHei"', '"PingFang SC"', '"Source Han Sans SC"', '"Noto Sans CJK SC"', 'system-ui', 'sans-serif'],
        mono: ['Consolas', 'Monaco', 'monospace'],
      },
    },
  },
  plugins: [],
};
export default config;
