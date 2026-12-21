import { afterEach, describe, expect, it, vi } from "vitest";

import { uploadFeedbackToIpfs } from "@/lib/upload-api";
import { parseReport } from "@/features/reports/report-schema";

vi.mock("@/lib/api-base", () => ({
  getApiBaseUrl: () => "https://api.example.test",
}));

vi.mock("@/lib/api/client", () => ({
  ApiSessionExpiredError: class ApiSessionExpiredError extends Error {},
  authenticate: vi.fn(),
  clearStoredSession: vi.fn(),
  getStoredSession: vi.fn(() => null),
}));

afterEach(() => vi.restoreAllMocks());

describe("uploadFeedbackToIpfs", () => {
  it("pins the structured report as the JSON root", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            cid: "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
          }),
          { status: 201 },
        ),
      );

    await uploadFeedbackToIpfs({
      missionId: "mission-42",
      hunterAddress: "GABC",
      report: {
        schema: "quid.report.v1",
        title: "Swap button does nothing",
        severity: "high",
        stepsToReproduce: ["Open swap", "Press Swap"],
        expected: "Confirmation appears",
        actual: "Nothing happens",
        environment: { device: "Pixel 7", browser: "Chrome", wallet: "Freighter" },
        attachments: [],
      },
    });

    const requestBody = fetchMock.mock.calls[0]?.[1]?.body;
    if (typeof requestBody !== "string") throw new Error("Upload body must be JSON text.");
    const parsedBody = JSON.parse(requestBody);
    expect(parseReport(JSON.stringify(parsedBody)).version).toBe("v1");
    expect(parsedBody).toMatchObject({
      missionId: "mission-42",
      hunterAddress: "GABC",
      schema: "quid.report.v1",
    });
    expect(parsedBody).not.toHaveProperty("feedbackText");
  });
});
