import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReportViewer } from "@/features/reports/ReportViewer";
import { AttachmentGallery } from "@/features/reports/AttachmentGallery";
import { parseReport, summarizeReport, toAttachment } from "@/features/reports/report-schema";

const CID = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";
const CID2 = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

const v1 = {
  schema: "quid.report.v1",
  title: "Swap button does nothing",
  severity: "high",
  stepsToReproduce: ["Open the swap page", "Enter 10 XLM", "Press Swap"],
  expected: "A confirmation dialog opens",
  actual: "Nothing happens",
  environment: { device: "Pixel 7", browser: "Chrome 131", wallet: "Freighter" },
  attachments: [`${CID}/shot.png`, `${CID2}/clip.mp4`, `ipfs://${CID}`, "https://evil.example/x.png"],
  linkedTransaction: "abc123",
};

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("FE-059 report parsing", () => {
  it("parses a v1 report and drops non-IPFS attachments at render time", () => {
    const parsed = parseReport(JSON.stringify(v1));
    expect(parsed.version).toBe("v1");
    if (parsed.version === "v1") expect(parsed.report.environment.wallet).toBe("Freighter");
    expect(toAttachment("https://evil.example/x.png")).toBeNull();
  });

  it("treats plain text, bad JSON and unknown schemas as legacy", () => {
    expect(parseReport("The checkout is slow").version).toBe("legacy");
    expect(parseReport("{not json").version).toBe("legacy");
    expect(parseReport(JSON.stringify({ ...v1, schema: "quid.report.v2" })).version).toBe("legacy");
    expect(parseReport(JSON.stringify({ ...v1, severity: "urgent" })).version).toBe("legacy");
    expect(parseReport(null).version).toBe("legacy");
  });

  it("summarises for list rows", () => {
    expect(summarizeReport(JSON.stringify(v1))).toEqual({ severity: "high", text: "Swap button does nothing" });
    expect(summarizeReport("line one\nline two")).toEqual({ text: "line one" });
  });

  it("classifies attachments by extension and hint", () => {
    expect(toAttachment(`${CID}/a.mp4`)?.kind).toBe("video");
    expect(toAttachment(`${CID}?type=video`)?.kind).toBe("video");
    expect(toAttachment(`${CID}/a.pdf`)?.kind).toBe("file");
    expect(toAttachment(CID)?.url).toBe(`https://gateway.pinata.cloud/ipfs/${CID}`);
  });
});

describe("FE-059 ReportViewer", () => {
  it("renders a v1 report with severity, environment, expected and actual", () => {
    render(<ReportViewer submissionId="s1" payload={JSON.stringify(v1)} />);
    const report = screen.getByTestId("report-v1");
    expect(within(report).getByText("high")).toBeInTheDocument();
    expect(within(report).getByText("Pixel 7")).toBeInTheDocument();
    expect(within(report).getByText("A confirmation dialog opens")).toBeInTheDocument();
    expect(within(report).getByText("Nothing happens")).toBeInTheDocument();
    expect(within(report).getByText("abc123")).toBeInTheDocument();
  });

  it("loads the structured report JSON from its IPFS CID", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(v1), { status: 200 }));

    render(
      <ReportViewer
        submissionId="remote-report"
        payload={null}
        cid={CID}
        fallbackText={`IPFS: ${CID}`}
      />,
    );

    expect(await screen.findByTestId("report-v1")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `https://gateway.pinata.cloud/ipfs/${CID}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText("Swap button does nothing")).toBeInTheDocument();
  });

  it("persists the reproduction checklist per reviewer", () => {
    const { unmount } = render(<ReportViewer submissionId="s1" payload={JSON.stringify(v1)} />);
    fireEvent.click(screen.getByLabelText("Reproduced step 2"));
    expect(screen.getByTestId("repro-progress")).toHaveTextContent("1/3 reproduced");
    unmount();

    render(<ReportViewer submissionId="s1" payload={JSON.stringify(v1)} />);
    expect(screen.getByLabelText("Reproduced step 2")).toBeChecked();
    expect(screen.getByLabelText("Reproduced step 1")).not.toBeChecked();
  });

  it("keeps checklists separate per submission", () => {
    render(<ReportViewer submissionId="s1" payload={JSON.stringify(v1)} />);
    fireEvent.click(screen.getByLabelText("Reproduced step 1"));
    const other = render(<ReportViewer submissionId="s2" payload={JSON.stringify(v1)} />);
    expect(within(other.container).getByLabelText("Reproduced step 1")).not.toBeChecked();
  });

  it("renders legacy free text", () => {
    render(<ReportViewer submissionId="s3" payload={"The page is slow\non mobile"} />);
    expect(screen.getByTestId("report-legacy")).toHaveTextContent("The page is slow");
  });

  it("uses the fallback when a legacy payload is empty", () => {
    render(<ReportViewer submissionId="s4" payload={null} fallbackText={`IPFS: ${CID}`} />);
    expect(screen.getByTestId("report-legacy")).toHaveTextContent(`IPFS: ${CID}`);
  });
});

describe("FE-059 AttachmentGallery lightbox", () => {
  const attachments = [`${CID}/one.png`, `${CID2}/two.mp4`, `${CID}/three.png`];

  it("opens, navigates with the keyboard and closes with Escape", () => {
    render(<AttachmentGallery attachments={attachments} />);
    fireEvent.click(screen.getByRole("button", { name: "Open attachment 1 of 3 (image)" }));
    expect(screen.getByRole("dialog", { name: "Attachment 1 of 3" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    const dialog = screen.getByRole("dialog", { name: "Attachment 2 of 3" });
    expect(dialog.querySelector("video")?.getAttribute("src")).toBe(`https://gateway.pinata.cloud/ipfs/${CID2}/two.mp4`);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("dialog", { name: "Attachment 3 of 3" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows an empty message without attachments", () => {
    render(<AttachmentGallery attachments={[]} />);
    expect(screen.getByText("No attachments.")).toBeInTheDocument();
  });
});
