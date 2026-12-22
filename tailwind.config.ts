import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "#1E40AF",
          primary: "#3B82F6",
          "primary-hover": "#2563EB",
          light: "#12213B",
          soft: "#1E3A5F",
        },
        surface: {
          bg: "#070B14",
          card: "#0F172A",
          elevated: "#162033",
          border: "#1E293B",
        },
        ink: {
          main: "#F1F5F9",
          secondary: "#94A3B8",
        },
        status: {
          success: "#22C55E",
          warning: "#F59E0B",
          error: "#EF4444",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.03)",
        elevated: "0 10px 30px -5px rgba(0, 0, 0, 0.65), 0 4px 10px -2px rgba(0, 0, 0, 0.45)",
      },
    },
  },
  plugins: [],
};

export default config;
