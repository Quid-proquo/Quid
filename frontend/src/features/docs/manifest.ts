/**
 * FE-093: docs navigation. The order here is the sidebar order. Each slug
 * maps to `content/docs/<slug>.mdx`.
 */
export type DocsSection = "Start here" | "Builder guide" | "Hunter guide";

export interface DocsPage {
  slug: string;
  title: string;
  section: DocsSection;
  description: string;
}

export const DOCS_PAGES: readonly DocsPage[] = [
  { slug: "getting-started", title: "Getting started", section: "Start here", description: "How Quid works and which guide to read." },
  { slug: "create-a-mission", title: "Create a mission", section: "Builder guide", description: "Write a mission, fund its escrow and publish it." },
  { slug: "proof-of-test", title: "Proof-of-Test", section: "Builder guide", description: "Require on-chain evidence before paying." },
  { slug: "probes", title: "Probes", section: "Builder guide", description: "Automated checks during testing (planned)." },
  { slug: "ci-with-the-cli", title: "CI with the CLI", section: "Builder guide", description: "Run missions from your CI pipeline." },
  { slug: "webhooks", title: "Webhooks", section: "Builder guide", description: "Subscribe your systems to mission events." },
  { slug: "api", title: "API", section: "Builder guide", description: "Authentication, routes and error codes." },
  { slug: "writing-reports", title: "Writing great reports", section: "Hunter guide", description: "Reports creators can reproduce and pay." },
  { slug: "proofs", title: "Proofs", section: "Hunter guide", description: "Get your testing proof recorded." },
  { slug: "cashout", title: "Cashout", section: "Hunter guide", description: "Claim rewards and move funds off Stellar." },
  { slug: "disputes", title: "Disputes", section: "Hunter guide", description: "Contest a rejection or a missing payout." },
  { slug: "reputation", title: "Reputation", section: "Hunter guide", description: "Attestations, your passport and the leaderboard." },
];

export const DOCS_SECTIONS: readonly DocsSection[] = ["Start here", "Builder guide", "Hunter guide"];

export function getDocsPage(slug: string): DocsPage | undefined {
  return DOCS_PAGES.find((page) => page.slug === slug);
}

export function neighbours(slug: string): { prev?: DocsPage; next?: DocsPage } {
  const index = DOCS_PAGES.findIndex((page) => page.slug === slug);
  if (index < 0) return {};
  return { prev: DOCS_PAGES[index - 1], next: DOCS_PAGES[index + 1] };
}
