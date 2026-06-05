import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0b0d12",
        panel: "#12151e",
        panel2: "#191d29",
        line: "#262c3b",
        muted: "#838ba3",
        accent: "#3df2b3",     // signal green — cash in motion
        accentdim: "#16573f",
        warn: "#ffb454",
        danger: "#ff5d6c",
        info: "#5db4ff",
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', "sans-serif"],
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
