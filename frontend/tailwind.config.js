/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        display: ['Sora', 'Outfit', 'sans-serif'],
      },
      colors: {
        // Royal Purple Scale (Velorix Violet)
        brand: {
          50: '#faf5ff',
          100: '#f3e8ff',
          200: '#e9d5ff',
          300: '#d8b4fe',
          400: '#c084fc',
          500: '#8B3DFF',
          600: '#7e22ce',
          700: '#6b21a8',
          800: '#4c1d95',
          900: '#3B1280',
          950: '#24074d',
          glow: '#8B3DFF',
        },
        // Deep Royal Maroon & Wine Scale
        maroon: {
          50: '#fff1f2',
          100: '#ffe4e6',
          200: '#fecdd3',
          300: '#fda4af',
          400: '#fb7185',
          500: '#f43f5e',
          600: '#E11D48',
          700: '#be123c',
          800: '#7A0F2E',
          900: '#6B0F2E',
          950: '#4A0620',
        },
        // Warm Champagne Accent (Velorix Play Gold)
        champagne: {
          100: '#FEF7EB',
          200: '#FDE7C8',
          300: '#FBD29D',
        },
        // Velvet Obsidian Dark Theme Backgrounds
        velvet: {
          950: '#10030b', // Primary deepest canvas matching Velorix mark
          900: '#140511', // Navigation & elevated header
          850: '#19071a', // Card surface
          800: '#210a22', // Hover card surface
          700: '#2d0e33', // Highlighted elements
          border: 'rgba(139, 61, 255, 0.2)',
          borderHover: 'rgba(225, 29, 72, 0.4)',
        },
        glass: {
          base: 'rgba(18, 6, 24, 0.75)',
          border: 'rgba(168, 85, 247, 0.16)',
          hover: 'rgba(225, 29, 72, 0.25)',
        }
      },
      animation: {
        'pulse-subtle': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow-pulse': 'glow 2s ease-in-out infinite alternate',
      },
      keyframes: {
        glow: {
          '0%': { boxShadow: '0 0 12px rgba(168, 85, 247, 0.35)' },
          '100%': { boxShadow: '0 0 28px rgba(225, 29, 72, 0.65)' },
        }
      }
    },
  },
  plugins: [],
}
