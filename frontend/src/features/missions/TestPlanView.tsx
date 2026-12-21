import { ExternalLink } from "lucide-react";
import type { TestPlanData } from "@/components/creator/missions/wizard/types";

const NETWORK_LABELS: Record<TestPlanData["network"], string> = {
  mainnet: "Mainnet",
  testnet: "Testnet",
  futurenet: "Futurenet",
};

export default function TestPlanView({ testPlan }: { testPlan: TestPlanData }) {
  const hasTarget = testPlan.appUrl || testPlan.contractAddress;

  return (
    <div className="flex flex-col gap-4">
      {hasTarget ? (
        <div className="flex flex-wrap items-center gap-3 border border-foreground/30 bg-card/60 p-3 text-sm">
          {testPlan.appUrl ? (
            <a
              href={testPlan.appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-foreground underline underline-offset-2"
            >
              {testPlan.appUrl}
              <ExternalLink className="size-3.5" />
            </a>
          ) : null}
          <span className="border border-foreground/30 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {NETWORK_LABELS[testPlan.network]}
          </span>
          {testPlan.contractAddress ? (
            <span className="truncate font-mono text-xs text-muted-foreground">
              {testPlan.contractAddress}
            </span>
          ) : null}
        </div>
      ) : null}

      <ol className="flex flex-col gap-3">
        {testPlan.steps.map((step, index) => (
          <li key={step.id} className="flex gap-3">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brutal-violet/20 text-xs font-semibold text-foreground">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm text-foreground">
                {step.action || "Untitled step"}
              </p>
              {step.expectedResult ? (
                <p className="text-xs text-muted-foreground">
                  Expected: {step.expectedResult}
                </p>
              ) : null}
            </div>
          </li>
        ))}
        {testPlan.steps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No test steps have been added yet.
          </p>
        ) : null}
      </ol>
    </div>
  );
}
