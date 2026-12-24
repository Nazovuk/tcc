import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: "#0a0a0c",
        graphite: "#111114",
        iron: "#18181c",
        moss: "#34d399",
        ember: "#f87171",
        aqua: "#60a5fa",
        chalk: "#f4f4f5"
      },
      boxShadow: {
        glow: "none"
      }
    }
  },
  plugins: []
};

export default config;
