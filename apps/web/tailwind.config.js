/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#faf7f3',
        ink: '#202a43',
        teal: { DEFAULT: '#9f2328', dark: '#752026', soft: '#f8e9e7' },
        line: '#e4dad3',
        card: '#ffffff',
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(26, 35, 50, 0.04), 0 8px 24px rgba(26, 35, 50, 0.04)',
      },
    },
  },
  plugins: [],
};
