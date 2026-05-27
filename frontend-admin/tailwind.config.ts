import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Synced with frontend-subscriber's palette (May 2026 redesign):
        // deeper emerald + warm neutrals. Keeps the admin visually
        // consistent with the subscriber app Janete sees every day.
        // Spacing scale + typography stay unchanged — dozens of admin
        // pages reference those tokens.
        primary: {
          DEFAULT: '#0F9B6E',       // deep emerald
          dark: '#0B7C58',
          light: '#D1F4E5',
        },
        secondary: {
          DEFAULT: '#6C5CE7',
        },
        accent: '#F59E0B',          // warm amber
        background: '#FAFAF9',      // warm off-white
        surface: '#FFFFFF',
        'surface-elev': '#F8FAFC',
        'text-primary': '#0F172A',  // slate-900
        'text-secondary': '#475569', // slate-600
        'text-muted': '#94A3B8',    // slate-400
        success: '#059669',
        warning: '#D97706',
        danger: '#DC2626',
        info: '#0369A1',
        border: '#E7E5E4',
      },
      fontFamily: {
        sans: ['Inter', 'SF Pro Display', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'SF Mono', 'monospace'],
      },
      fontSize: {
        h1: '28px',
        h2: '22px',
        h3: '18px',
        h4: '16px',
        body: '14px',
        small: '12px',
        caption: '11px',
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        '2xl': '48px',
        '3xl': '64px',
      },
      borderRadius: {
        card: '12px',
        button: '8px',
      },
      boxShadow: {
        card: '0 1px 3px rgba(0, 0, 0, 0.08)',
        'card-hover': '0 4px 12px rgba(0, 0, 0, 0.1)',
      },
    },
  },
  plugins: [],
};

export default config;
