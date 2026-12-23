import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  readThemePreference,
  resolveTheme,
  setThemePreference,
} from "@/lib/theme";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function stubSystemDark(dark: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("dark") ? dark : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = "";
  stubSystemDark(false);
});
afterEach(() => vi.restoreAllMocks());

describe("FE-081 theme resolution", () => {
  it("follows the system by default", () => {
    expect(readThemePreference()).toBe("system");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("ignores junk in storage", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "purple");
    expect(readThemePreference()).toBe("system");
  });

  it("persists a manual choice and applies it to <html>", () => {
    setThemePreference("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");

    setThemePreference("system");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("FE-081 no-flash init script", () => {
  const run = () => new Function(THEME_INIT_SCRIPT)();

  it("applies the saved theme before React renders", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    run();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("falls back to the system preference", () => {
    stubSystemDark(true);
    run();
    expect(document.documentElement.dataset.theme).toBe("dark");
    stubSystemDark(false);
    run();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("never throws, even when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(run).not.toThrow();
  });
});

describe("FE-081 ThemeToggle", () => {
  it("switches theme from the segmented control", () => {
    render(<ThemeToggle />);
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("cycles with the compact button and keeps toggles in sync", () => {
    render(
      <>
        <ThemeToggle variant="compact" />
        <ThemeToggle />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Switch to Light/ }));
    expect(screen.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: /Switch to Dark/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
