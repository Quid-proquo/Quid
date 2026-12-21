/**
 * FE-081: theme preference.
 *
 * The preference ("system" | "light" | "dark") is stored in localStorage; the
 * resolved theme is written to `<html data-theme>` (plus `color-scheme`). An
 * inline script in the root layout applies it before first paint, so there is
 * no flash of the wrong theme on hard reload.
 */

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "quid_theme";
export const THEME_PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

export function readThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches;
}

export function resolveTheme(preference: ThemePreference, prefersDark = systemPrefersDark()): ResolvedTheme {
  if (preference === "system") return prefersDark ? "dark" : "light";
  return preference;
}

export function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((listener) => listener());
}

/** Save and apply a preference; notifies every mounted toggle. */
export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage blocked: still apply for this page view.
  }
  applyTheme(resolveTheme(preference));
  emit();
}

/** Subscribe to preference changes, other tabs, and OS theme changes. */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const media = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
  const onSystemChange = () => {
    if (readThemePreference() === "system") applyTheme(resolveTheme("system"));
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyTheme(resolveTheme(readThemePreference()));
    listener();
  };
  media?.addEventListener?.("change", onSystemChange);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener?.("change", onSystemChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Inline script for <head>. Kept tiny and dependency-free; it must match
 * `resolveTheme` above. Any failure falls back to the light theme.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(p!=="light"&&p!=="dark"){p=window.matchMedia&&window.matchMedia(${JSON.stringify(
  DARK_QUERY,
)}).matches?"dark":"light"}var r=document.documentElement;r.dataset.theme=p;r.style.colorScheme=p}catch(e){}})();`;
