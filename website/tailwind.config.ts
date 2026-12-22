import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0A1628",
          900: "#0F1F33",
          800: "#16283F",
          700: "#1E3450",
        },
        aegis: {
          50: "#EDF3F5",
          100: "#D5E6EC",
          200: "#A9CFDB",
          300: "#6FB0C2",
          400: "#37A0B8",
          500: "#1B6B7A",
          600: "#155E6B",
          700: "#104B56",
          800: "#0C3941",
          900: "#08272E",
          glow: "#37DCF2",
        },
        amber2: { 500: "#D4875A", 600: "#B96B41" },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px rgba(55, 220, 242, 0.25)",
        card: "0 10px 30px rgba(2, 10, 22, 0.45)",
      },
      keyframes: {
        floaty: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-6px)" },
        },
      },
      animation: { floaty: "floaty 6s ease-in-out infinite" },
    },
  },
  plugins: [],
} satisfies Config;
