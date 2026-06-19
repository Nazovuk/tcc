import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: "#07100d",
        graphite: "#101916",
        iron: "#17231f",
        moss: "#9fd356",
        ember: "#ff7a59",
        aqua: "#55d6be",
        chalk: "#f4f7f2"
      },
      boxShadow: {
        glow: "0 0 40px rgba(159, 211, 86, 0.16)"
      }
    }
  },
  plugins: []
};

export default config;
