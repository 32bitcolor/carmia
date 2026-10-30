/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#fff1f2", 500: "#e11d48", 600: "#be123c", DEFAULT: "#e11d48" },
        ink: "#1f2937",
        'sun-glow': '#facc15',
      },
      fontFamily: {
        display: ["Outfit", "sans-serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: { DEFAULT: "2px" },
    },
  },
  plugins: [],
};
