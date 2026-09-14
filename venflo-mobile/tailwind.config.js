/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        'venflo-blue': '#1A2B6D',
        'venflo-blue-light': '#132057',
        'venflo-blue-dark': '#0E1740',
        'venflo-accent': '#E0A82E',
        'venflo-accent-light': '#FBF2E1',
        'venflo-red': '#D33B3B',
        'venflo-red-tint': '#FCEBEB',
        'venflo-green': '#1E8E5A',
        'venflo-green-tint': '#E7F5EE',
        'venflo-navy-tint': '#EEF0F9',
        'venflo-blue-tint': '#EAF0FF',
        'venflo-bg': '#F5F6FA',
        'venflo-border': '#E2E5EE',
        'venflo-text': '#1B1D29',
        'venflo-text-soft': '#6B7280',
        'venflo-gray-50': '#F5F6FA',
        'venflo-gray-100': '#EEF0F4',
        'venflo-gray-200': '#E2E5EE',
        'venflo-gray-300': '#CDD1DC',
        'venflo-gray-500': '#6B7280',
        'venflo-gray-700': '#4B5160',
        'venflo-gray-900': '#1B1D29',
      },
    },
  },
  plugins: [],
};
