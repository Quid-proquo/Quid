import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CursorListControls } from "@/components/ui/CursorListControls";
import {
  useCursorList,
  useCursorScrollRestoration,
} from "@/hooks/useCursorList";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface FixtureItem {
  id: number;
}

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, Wrapper };
}

describe("useCursorList", () => {
  it("loads 200 records through cursor pages without gaps or duplicates", async () => {
    const records = Array.from({ length: 200 }, (_, id) => ({ id }));
    const fetchPage = vi.fn(async (cursor: string | null) => {
      const start = cursor ? Number(cursor) : 0;
      const items = records.slice(start, start + 25);
      const next = start + items.length;
      return {
        items,
        nextCursor: next < records.length ? String(next) : null,
        hasMore: next < records.length,
      };
    });
    const { Wrapper } = makeWrapper();
    const { result } = renderHook(
      () => useCursorList<FixtureItem>({ queryKey: ["fixture"], fetchPage }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.items).toHaveLength(25));
    while (result.current.hasNextPage) {
      await act(async () => {
        await result.current.fetchNextPage();
      });
    }

    expect(result.current.items).toHaveLength(200);
    expect(result.current.items.map((item) => item.id)).toEqual(
      Array.from({ length: 200 }, (_, id) => id),
    );
    expect(fetchPage).toHaveBeenCalledTimes(8);
  });
});

describe("CursorListControls", () => {
  it("shows a retry row when loading a cursor page fails", () => {
    const fetchNextPage = vi.fn().mockResolvedValue(undefined);
    render(
      <CursorListControls
        hasNextPage
        isFetchingNextPage={false}
        isFetchNextPageError
        error={new Error("Page unavailable")}
        fetchNextPage={fetchNextPage}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Page unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry loading" }));
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("does not automatically retry a failed page through the observer", () => {
    const observer = vi.fn();
    vi.stubGlobal("IntersectionObserver", observer);

    render(
      <CursorListControls
        hasNextPage
        isFetchingNextPage={false}
        isFetchNextPageError
        error={new Error("Page unavailable")}
        fetchNextPage={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(observer).not.toHaveBeenCalled();
  });
});

describe("useCursorScrollRestoration", () => {
  it("restores scroll when the list key changes", () => {
    window.sessionStorage.setItem("first-list", "120");
    window.sessionStorage.setItem("second-list", "340");
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 0;
    });

    const { rerender } = renderHook(
      ({ key }) => useCursorScrollRestoration(key, true),
      { initialProps: { key: "first-list" } },
    );
    expect(scrollTo).toHaveBeenLastCalledWith(0, 120);

    rerender({ key: "second-list" });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 340);
  });
});
