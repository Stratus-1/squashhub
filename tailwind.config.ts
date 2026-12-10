import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        heading: ["var(--font-heading)"],
        body: ["var(--font-body)"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        tournament: {
          canvas: "hsl(var(--tournament-canvas))",
          panel: "hsl(var(--tournament-panel))",
          inset: "hsl(var(--tournament-inset))",
          border: "hsl(var(--tournament-border))",
          current: "hsl(var(--tournament-current))",
          "current-foreground": "hsl(var(--tournament-current-foreground))",
          complete: "hsl(var(--tournament-complete))",
          "complete-foreground": "hsl(var(--tournament-complete-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        "member-home": "hsl(var(--member-home))",
        "member-courts": "hsl(var(--member-courts))",
        "member-account": "hsl(var(--member-account))",
        "member-profile": "hsl(var(--member-profile))",
        "member-events": "hsl(var(--member-events))",
        "member-leagues": "hsl(var(--member-leagues))",
        "member-bar": "hsl(var(--member-bar))",
        "member-ladder": "hsl(var(--member-ladder))",
        "member-admin": "hsl(var(--member-admin))",
        "landing-navy": "hsl(var(--landing-navy))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        court: "hsl(var(--court))",
        "court-line": "hsl(var(--court-line))",
        "peak-indicator": "hsl(var(--peak-indicator))",
        "peak-indicator-foreground": "hsl(var(--peak-indicator-foreground))",
        win: "hsl(var(--win))",
        "seed-top": "hsl(var(--seed-top))",
        "seed-lower": "hsl(var(--seed-lower))",
        "seed-out": "hsl(var(--seed-out))",
        "pool-survivor": "hsl(var(--pool-survivor))",
        "pool-eliminated": "hsl(var(--pool-eliminated))",
        loss: "hsl(var(--loss))",
        reschedule: {
          DEFAULT: "hsl(var(--reschedule))",
          foreground: "hsl(var(--reschedule-foreground))",
        },
        "door-action": {
          DEFAULT: "hsl(var(--door-action))",
          foreground: "hsl(var(--door-action-foreground))",
          border: "hsl(var(--door-action-border))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
        "slide-up": {
          from: {
            opacity: "0",
            transform: "translateY(10px)",
          },
          to: {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
        "rank-pulse": {
          "0%, 100%": {
            transform: "scale(1)",
          },
          "50%": {
            transform: "scale(1.05)",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "slide-up": "slide-up 0.3s ease-out",
        "rank-pulse": "rank-pulse 0.6s ease-in-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
