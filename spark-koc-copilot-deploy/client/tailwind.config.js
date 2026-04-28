/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          '"Segoe UI"',
          'sans-serif'
        ]
      },
      boxShadow: {
        panel: '0 20px 60px rgba(15, 23, 42, 0.25)'
      },
      colors: {
        ink: '#081120',
        mist: '#eef6ff',
        brand: '#22c55e',
        cyan: '#22d3ee',
        gold: '#fbbf24'
      }
    }
  },
  plugins: []
};
