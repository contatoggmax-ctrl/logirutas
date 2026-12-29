import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif'
        ],
        mono: [
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace'
        ]
      },
      colors: {
        carrier: {
          navy: '#0C1726',
          slate: '#1E2D40',
          surface: '#F4F5F7',
          line: '#E2E8F0'
        }
      },
      boxShadow: {
        '2xs': '0 1px 2px rgba(12, 23, 38, 0.04)',
        carrier: '0 1px 2px rgba(12, 23, 38, 0.04), 0 4px 12px rgba(12, 23, 38, 0.03)',
        'carrier-lg': '0 2px 6px rgba(12, 23, 38, 0.05), 0 12px 28px rgba(12, 23, 38, 0.06)'
      }
    }
  },
  plugins: []
};

export default config;
