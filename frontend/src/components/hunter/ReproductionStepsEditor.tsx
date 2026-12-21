"use client";

import { useState } from "react";
import { moveReportStep, reorderReportStep } from "@/features/reports/report-editor";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";

interface ReproductionStepsEditorProps {
  steps: string[];
  onChange: (steps: string[]) => void;
  errors?: Record<string, string | undefined>;
}

export function ReproductionStepsEditor({ steps, onChange, errors = {} }: ReproductionStepsEditorProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  return (
    <fieldset className="space-y-2">
      <legend className="block text-sm font-medium text-foreground">
        Steps to reproduce <span className="text-red-400">*</span>
      </legend>
      <ol className="space-y-3">
        {steps.map((step, index) => {
          const error = errors[`step-${index}`];
          const stepId = `report-step-${index}`;
          const errorId = `${stepId}-error`;
          return (
            <li
              key={`${index}`}
              draggable={steps.length > 1}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", String(index));
                setDraggedIndex(index);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                const sourceIndex =
                  draggedIndex ?? Number(event.dataTransfer.getData("text/plain"));
                if (Number.isInteger(sourceIndex)) {
                  onChange(reorderReportStep(steps, sourceIndex, index));
                }
                setDraggedIndex(null);
              }}
              onDragEnd={() => setDraggedIndex(null)}
              className={`border border-white/15 bg-white/[0.03] p-3 ${
                draggedIndex === index ? "opacity-50" : ""
              }`}
            >
              <label htmlFor={stepId} className="mb-1 block text-xs font-semibold">
                Step {index + 1}
              </label>
              <textarea
                id={stepId}
                rows={2}
                maxLength={500}
                value={step}
                onChange={(event) => onChange(steps.map((value, i) => i === index ? event.target.value : value))}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                className="w-full border border-white/15 bg-black/20 p-2 text-sm focus:border-brutal-violet focus:outline-none"
              />
              {error && <p id={errorId} className="mt-1 text-xs text-red-300">{error}</p>}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  aria-label={`Move step ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => onChange(moveReportStep(steps, index, -1))}
                  className="inline-flex items-center gap-1 border border-white/20 px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ArrowUp className="size-3" aria-hidden="true" /> Move up
                </button>
                <button
                  type="button"
                  aria-label={`Move step ${index + 1} down`}
                  disabled={index === steps.length - 1}
                  onClick={() => onChange(moveReportStep(steps, index, 1))}
                  className="inline-flex items-center gap-1 border border-white/20 px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ArrowDown className="size-3" aria-hidden="true" /> Move down
                </button>
                <button
                  type="button"
                  aria-label={`Remove step ${index + 1}`}
                  disabled={steps.length === 1}
                  onClick={() => onChange(steps.filter((_, i) => i !== index))}
                  className="ml-auto inline-flex items-center gap-1 border border-white/20 px-2 py-1 text-xs disabled:opacity-40"
                >
                  <X className="size-3" aria-hidden="true" /> Remove
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...steps, ""])}
        disabled={steps.length >= 20}
        className="inline-flex items-center gap-1 border border-white/20 px-3 py-2 text-xs disabled:opacity-40"
      >
        <Plus className="size-3" aria-hidden="true" /> Add step ({steps.length}/20)
      </button>
      {errors.stepsToReproduce && <p role="alert" className="text-xs text-red-300">{errors.stepsToReproduce}</p>}
      <span className="sr-only">Use the Move up and Move down buttons to change step order.</span>
    </fieldset>
  );
}
