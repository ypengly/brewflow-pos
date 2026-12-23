import type { Config } from 'tailwindcss';
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        espresso: { 50: '#faf6f2', 100: '#f1e8de', 200: '#e0cdb8', 300: '#c9a883', 400: '#ad7f55', 500: '#8f6038', 600: '#744a2b', 700: '#5a3823', 800: '#3d251a', 900: '#26160f' },
        cream: '#fbf7f0',
        leaf: { 500: '#2f6b4f', 600: '#25563f', 700: '#1c4231' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Noto Sans Khmer', 'sans-serif'] },
    },
  },
  plugins: [],
} satisfies Config;
