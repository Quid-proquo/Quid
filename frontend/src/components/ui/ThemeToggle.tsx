"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  THEME_PREFERENCES,
  readThemePreference,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from "@/lib/theme";

const LABELS: Record<ThemePreference, string> = { system: "System", light: "Light", dark: "Dark" };
const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribeTheme, readThemePreference, () => "system");
}

/**
 * FE-081: theme switch. `segmented` shows System / Light / Dark (for menus);
 * `compact` is one icon button that cycles through them (for tight headers).
 */
export function ThemeToggle({ variant = "segmented", className }: { variant?: "segmented" | "compact"; className?: string }) {
  const preference = useThemePreference();

  if (variant === "compact") {
    const next = THEME_PREFERENCES[(THEME_PREFERENCES.indexOf(preference) + 1) % THEME_PREFERENCES.length];
    const Icon = ICONS[preference];
    return (
      <button
        type="button"
        onClick={() => setThemePreference(next)}
        aria-label={`Theme: ${LABELS[preference]}. Switch to ${LABELS[next]}`}
        title={`Theme: ${LABELS[preference]}`}
        className={cn("inline-flex size-9 items-center justify-center brutal-border bg-card text-foreground", className)}
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex brutal-border bg-card", className)}>
      {THEME_PREFERENCES.map((option) => {
        const Icon = ICONS[option];
        const active = option === preference;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setThemePreference(option)}
            className={cn(
              "inline-flex items-center gap-1 px-2 py-1 text-xs font-bold",
              active ? "bg-foreground text-background" : "text-foreground hover:bg-foreground/10",
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {LABELS[option]}
          </button>
        );
      })}
    </div>
  );
}
