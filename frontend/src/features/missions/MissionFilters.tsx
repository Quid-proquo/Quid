"use client";

import { useState } from "react";

export interface MissionFilterValues {
  category: string;
  token: string;
  minReward: string;
  maxReward: string;
  network: string;
  requiresProof: boolean;
  sort: "relevance" | "newest" | "oldest" | "reward";
}

interface MissionFiltersProps {
  values: MissionFilterValues;
  onChange: (values: Partial<MissionFilterValues>) => void;
  onClear: () => void;
  activeCount: number;
}

function FilterFields({
  values,
  onChange,
}: Pick<MissionFiltersProps, "values" | "onChange">) {
  return (
    <div className="space-y-4">
      <label className="block text-xs font-bold uppercase tracking-wide">
        Category
        <input
          value={values.category}
          onChange={(event) => onChange({ category: event.target.value })}
          placeholder="e.g. DeFi"
          className="mt-1 min-h-11 w-full brutal-border bg-background px-3 text-sm font-normal normal-case"
        />
      </label>
      <label className="block text-xs font-bold uppercase tracking-wide">
        Reward token
        <input
          value={values.token}
          onChange={(event) => onChange({ token: event.target.value })}
          placeholder="e.g. XLM"
          className="mt-1 min-h-11 w-full brutal-border bg-background px-3 text-sm font-normal normal-case"
        />
      </label>
      <fieldset>
        <legend className="text-xs font-bold uppercase tracking-wide">
          Reward range
        </legend>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <label className="sr-only" htmlFor="mission-min-reward">
            Minimum reward
          </label>
          <input
            id="mission-min-reward"
            type="number"
            min="0"
            step="any"
            value={values.minReward}
            onChange={(event) => onChange({ minReward: event.target.value })}
            placeholder="Min"
            className="min-h-11 min-w-0 brutal-border bg-background px-3 text-sm"
          />
          <label className="sr-only" htmlFor="mission-max-reward">
            Maximum reward
          </label>
          <input
            id="mission-max-reward"
            type="number"
            min="0"
            step="any"
            value={values.maxReward}
            onChange={(event) => onChange({ maxReward: event.target.value })}
            placeholder="Max"
            className="min-h-11 min-w-0 brutal-border bg-background px-3 text-sm"
          />
        </div>
      </fieldset>
      <label className="block text-xs font-bold uppercase tracking-wide">
        Network
        <input
          value={values.network}
          onChange={(event) => onChange({ network: event.target.value })}
          placeholder="e.g. testnet"
          className="mt-1 min-h-11 w-full brutal-border bg-background px-3 text-sm font-normal normal-case"
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={values.requiresProof}
          onChange={(event) =>
            onChange({ requiresProof: event.target.checked })
          }
          className="size-4 accent-primary"
        />
        Requires proof
      </label>
      <label className="block text-xs font-bold uppercase tracking-wide">
        Sort by
        <select
          value={values.sort}
          onChange={(event) =>
            onChange({
              sort: event.target.value as MissionFilterValues["sort"],
            })
          }
          className="mt-1 min-h-11 w-full brutal-border bg-background px-3 text-sm font-normal normal-case"
        >
          <option value="relevance">Relevance</option>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="reward">Highest reward</option>
        </select>
      </label>
    </div>
  );
}

export function MissionFilters({
  values,
  onChange,
  onClear,
  activeCount,
}: MissionFiltersProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <aside className="hidden h-fit brutal-border brutal-shadow bg-card p-4 md:block">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-black uppercase">Filters</h2>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs font-bold uppercase underline underline-offset-4"
            >
              Clear all
            </button>
          )}
        </div>
        <FilterFields values={values} onChange={onChange} />
      </aside>

      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-haspopup="dialog"
          onClick={() => setMobileOpen(true)}
          className="min-h-11 w-full brutal-border brutal-shadow bg-card px-4 text-sm font-bold uppercase"
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
      </div>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setMobileOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mission-filter-title"
            className="max-h-[85vh] w-full overflow-y-auto brutal-border bg-card p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id="mission-filter-title" className="text-lg font-black uppercase">
                Mission filters
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() => setMobileOpen(false)}
                className="min-h-11 brutal-border px-3 text-xs font-bold uppercase"
              >
                Close
              </button>
            </div>
            <FilterFields values={values} onChange={onChange} />
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setMobileOpen(false);
                }}
                className="min-h-11 flex-1 brutal-border px-3 text-xs font-bold uppercase"
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="min-h-11 flex-1 brutal-border brutal-shadow bg-primary px-3 text-xs font-bold uppercase text-primary-foreground"
              >
                Show missions
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
