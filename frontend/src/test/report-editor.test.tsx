import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it } from "vitest";

import { ReproductionStepsEditor } from "@/components/hunter/ReproductionStepsEditor";
import {
  createEmptyReportDraft,
  readReportDraft,
  REPORT_DRAFT_PREFIX,
  toStructuredReport,
  validateReportDraft,
  writeReportDraft,
  type ReportDraft,
} from "@/features/reports/report-editor";

function validDraft(): ReportDraft {
  return {
    ...createEmptyReportDraft(),
    title: "Swap fails",
    stepsToReproduce: ["Open swap", "Click submit"],
    expected: "Confirmation appears",
    actual: "Nothing happens",
    browser: "Firefox",
    os: "Linux",
    viewport: "1280 × 720",
    wallet: "Freighter",
    linkedTransaction: "https://stellar.expert/explorer/public/tx/abc",
    attachments: ["bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"],
  };
}

function StatefulStepsEditor({
  initialSteps,
}: {
  initialSteps: string[];
}) {
  const [steps, setSteps] = useState(initialSteps);
  return <ReproductionStepsEditor steps={steps} onChange={setSteps} />;
}

describe("structured report editor rules", () => {
  it("validates the BugReportDto field limits and required content", () => {
    const empty = validateReportDraft(createEmptyReportDraft());
    expect(empty.title).toMatch(/required/);
    expect(empty.expected).toMatch(/required/);
    expect(empty["step-0"]).toMatch(/required/);

    const tooManySteps = validDraft();
    tooManySteps.stepsToReproduce = Array.from({ length: 21 }, () => "step");
    tooManySteps.actual = "a".repeat(2001);
    tooManySteps.linkedTransaction = "javascript:alert(1)";
    const errors = validateReportDraft(tooManySteps);
    expect(errors.stepsToReproduce).toMatch(/1 and 20/);
    expect(errors.actual).toMatch(/2000/);
    expect(errors.linkedTransaction).toMatch(/http or https/);
  });

  it("serializes to the existing quid.report.v1 DTO-compatible shape", () => {
    const report = toStructuredReport(validDraft());
    expect(report.schema).toBe("quid.report.v1");
    expect(report.environment).toEqual({
      device: "Linux · 1280 × 720",
      browser: "Firefox",
      wallet: "Freighter",
    });
    expect(report.stepsToReproduce).toEqual(["Open swap", "Click submit"]);
  });

  it("moves steps with keyboard-accessible controls and exposes boundaries", async () => {
    render(
      <StatefulStepsEditor
        initialSteps={["Open swap", "Click submit", "See failure"]}
      />,
    );
    const user = userEvent.setup();
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Move step 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move step 3 down" })).toBeDisabled();

    screen.getByRole("button", { name: "Move step 2 up" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Step 1")).toHaveValue("Click submit");
    expect(screen.getByRole("button", { name: "Move step 1 up" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Remove step 2" }));
    expect(screen.getByLabelText("Step 2")).toHaveValue("See failure");
  });

  it("supports dragging a step to a different position", () => {
    render(
      <StatefulStepsEditor
        initialSteps={["Open swap", "Click submit", "See failure"]}
      />,
    );
    const listItems = screen.getAllByRole("listitem");
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      getData: () => "0",
      setData: () => {},
    };

    fireEvent.dragStart(listItems[0], { dataTransfer });
    fireEvent.dragOver(listItems[2], { dataTransfer });
    fireEvent.drop(listItems[2], { dataTransfer });

    expect(screen.getByLabelText("Step 1")).toHaveValue("Click submit");
    expect(screen.getByLabelText("Step 3")).toHaveValue("Open swap");
  });

  it("passes axe accessibility checks for the reproduction step controls", async () => {
    const { container } = render(
      <ReproductionStepsEditor
        steps={["Open swap", "Click submit"]}
        onChange={() => {}}
      />,
    );

    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    expect(results.violations).toEqual([]);
  });

  it("loads and saves guarded per-mission drafts", () => {
    const key = `${REPORT_DRAFT_PREFIX}mission-1`;
    const draft = validDraft();
    expect(writeReportDraft(window.localStorage, key, draft)).toBe(true);
    expect(readReportDraft(window.localStorage, key)).toEqual(draft);
    expect(readReportDraft(window.localStorage, `${REPORT_DRAFT_PREFIX}mission-2`)).toBeNull();

    window.localStorage.setItem(key, "{bad json");
    expect(readReportDraft(window.localStorage, key)).toBeNull();
    expect(readReportDraft({ getItem: () => { throw new Error("blocked"); } }, key)).toBeNull();
    expect(writeReportDraft({ setItem: () => { throw new Error("blocked"); } }, key, draft)).toBe(false);
  });
});
