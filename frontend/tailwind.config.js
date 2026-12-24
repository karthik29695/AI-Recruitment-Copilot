/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        canvas: '#F7F9FA',
        surface: '#FFFFFF',
        cloud: '#EAF1F4',
        subtle: '#EAF1F4',
        ink: {
          DEFAULT: '#20313B',
          secondary: '#657780',
          muted: '#91A0A8',
        },
        line: {
          DEFAULT: '#DCE5E9',
          strong: '#C4D2D8',
        },
        ocean: {
          DEFAULT: '#176B87',
          hover: '#10566F',
          secondary: '#2C829C',
          light: '#EAF1F4',
          tint: '#F1F6F8',
        },
        papaya: {
          DEFAULT: '#FFAB80',
          light: '#FFF0E8',
          ink: '#8C4422',
        },
        success: {
          DEFAULT: '#25836D',
          light: '#E8F4F0',
        },
        warning: {
          DEFAULT: '#B77932',
          light: '#FBF1E4',
        },
        danger: {
          DEFAULT: '#C45D5D',
          light: '#F9EBEB',
        },
      },
      borderRadius: {
        control: '8px',
        card: '10px',
        panel: '12px',
        modal: '12px',
      },
      boxShadow: {
        subtle: '0 1px 2px 0 rgba(32, 49, 59, 0.04)',
        popover: '0 8px 24px -4px rgba(32, 49, 59, 0.08), 0 2px 6px -1px rgba(32, 49, 59, 0.04)',
      },
    },
  },
  plugins: [],
}
