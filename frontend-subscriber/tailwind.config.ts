import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      // ── Brand & design tokens ────────────────────────────────────
      // Direction: confident emerald + warm neutrals + one disciplined
      // accent. Keep the WhatsApp green association but deepen it (the
      // old #00D4AA reads neon at scale); warm the page background
      // off-white so cards float without heavy shadows; slate text for
      // better legibility than near-black.
      colors: {
        primary: {
          DEFAULT: "#0F9B6E",   // deeper emerald (was #00D4AA)
          dark: "#0B7C58",
          light: "#D1F4E5",     // 15% tint, for badges / bg-primary-light
        },
        secondary: "#6C5CE7",   // kept — used in a few existing spots
        accent: "#F59E0B",      // warm amber — the only non-green warm
                                // colour in the palette, used sparingly
        background: "#FAFAF9",  // warm off-white page bg (was #F8F9FA)
        surface: "#FFFFFF",     // cards
        "surface-elev": "#F8FAFC", // subtle alt bg for nested sections
        "text-primary": "#0F172A",   // slate-900 (was #2D3436)
        "text-secondary": "#475569", // slate-600
        "text-muted": "#94A3B8",     // slate-400
        success: "#059669",   // coherent with primary family
        warning: "#D97706",   // amber-600 (was #FDCB6E — too pale)
        danger: "#DC2626",    // refined red (was terra-cotta #E17055)
        info: "#0369A1",      // deep blue, used sparingly
        border: "#E7E5E4",    // warm soft gray (was #DFE6E9)
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
