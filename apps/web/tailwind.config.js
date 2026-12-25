/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f5f7f8',
        ink: '#172833',
        teal: { DEFAULT: '#116458', dark: '#09473e', soft: '#e6f4ef' },
        line: '#d7e1e5',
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
