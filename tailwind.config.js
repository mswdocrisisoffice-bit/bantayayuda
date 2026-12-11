/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Base
        cream: '#F5F4F0',
        ink: '#2C2C2A',
        muted: '#5F5E5A',
        faint: '#888780',
        line: '#EDEBE4',
        'line-soft': '#F1EFE8',

        // Brand navy-green (header, primary brand)
        navy: {
          DEFAULT: '#0B2545',
        },

        // Role-aware primary. Each portal root sets --primary-* (see index.css),
        // so bg-primary / text-primary / border-primary follow the signed-in role.
        primary: {
          DEFAULT: 'rgb(var(--primary-rgb) / <alpha-value>)',
          dark: 'rgb(var(--primary-dark-rgb) / <alpha-value>)',
          light: 'rgb(var(--primary-light-rgb) / <alpha-value>)',
          border: 'rgb(var(--primary-border-rgb) / <alpha-value>)',
        },

        // Donor — green (identity colour: #639922)
        donor: {
          DEFAULT: '#639922',
          dark: '#3B6D11',
          light: '#EAF3DE',
          border: '#D6E8BC',
          50: '#F4F9EA',
          100: '#EAF3DE',
          200: '#D6E8BC',
          300: '#BBD98F',
          400: '#9CCB5A',
          500: '#639922',
          600: '#4D7C0F',
          700: '#3B6D11',
          800: '#2F5417',
          900: '#1C3D12',
        },
        // Administrator — red (identity colour: #A32D2D)
        admin: {
          DEFAULT: '#A32D2D',
          dark: '#501313',
          light: '#FCEBEB',
          border: '#F8D5D5',
          50: '#FDF2F2',
          100: '#FCEBEB',
          200: '#F8D5D5',
          300: '#F2B4B4',
          400: '#E68080',
          500: '#A32D2D',
          600: '#8B2626',
          700: '#6E1D1D',
          800: '#501313',
          900: '#3A0D0D',
        },
        // Beneficiary — blue (these follow the accent colour chosen in Appearance)
        beneficiary: {
          DEFAULT: 'rgb(var(--beneficiary-rgb) / <alpha-value>)',
          dark: 'rgb(var(--beneficiary-dark-rgb) / <alpha-value>)',
          light: 'rgb(var(--beneficiary-light-rgb) / <alpha-value>)',
          border: 'rgb(var(--beneficiary-border-rgb) / <alpha-value>)',
        },
        // Alerts / notices
        warn: {
          bg: '#FAEEDA',
          border: '#F3DFB0',
          text: '#6B4E12',
        },
      },
      fontFamily: {
        sans: ['Inter', '"Segoe UI"', 'Arial', 'Helvetica', 'sans-serif'],
        display: ['Sora', 'Inter', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        card: '14px',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(16, 24, 40, 0.05)',
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 4px 12px -2px rgba(16, 24, 40, 0.08)',
        'card-hover': '0 2px 4px rgba(16, 24, 40, 0.05), 0 12px 28px -6px rgba(16, 24, 40, 0.14)',
        pop: '0 12px 40px -8px rgba(16, 24, 40, 0.22)',
        inset: 'inset 0 1px 2px rgba(16, 24, 40, 0.06)',
      },
      letterSpacing: {
        label: '0.08em',
      },
      transitionTimingFunction: {
        'out-soft': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.4s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
}
