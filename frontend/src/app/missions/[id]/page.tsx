import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import TestPlanView from "@/features/missions/TestPlanView";
import RewardSummary from "@/features/missions/RewardSummary";
import MissionCtaBar from "@/features/missions/MissionCtaBar";
import {
  fetchPublicMission,
  getMissionQuestData,
  getMissionVisibility,
  type PublicMission,
} from "@/lib/missions-api";
import { getAbsoluteUrl } from "@/lib/site-url";

export const revalidate = 3600;

interface MissionPageProps {
  params: Promise<{ id: string }>;
}

type MissionLookup =
  | { state: "not-found" }
  | { state: "private" }
  | { state: "ok"; mission: PublicMission };

async function loadMission(id: string): Promise<MissionLookup> {
  try {
    const mission = await fetchPublicMission(id);
    if (!mission) return { state: "not-found" };
    if (getMissionVisibility(mission) === "private") return { state: "private" };
    return { state: "ok", mission };
  } catch {
    return { state: "not-found" };
  }
}

export async function generateMetadata({ params }: MissionPageProps): Promise<Metadata> {
  const { id } = await params;
  const lookup = await loadMission(id);
  const url = getAbsoluteUrl(`/missions/${encodeURIComponent(id)}`);

  if (lookup.state !== "ok") {
    return {
      title:
        lookup.state === "private"
          ? "Private mission | Quid"
          : "Mission unavailable | Quid",
      robots: { index: false, follow: false },
      alternates: { canonical: url },
    };
  }

  const { mission } = lookup;
  const ogImage = getAbsoluteUrl(
    `/api/og/mission?id=${encodeURIComponent(mission.id)}`,
  );

  return {
    title: `${mission.title} | Quid missions`,
    description:
      mission.aiSummary ||
      "Join a public on-chain QA and UX testing mission on Quid.",
    alternates: { canonical: url },
    openGraph: {
      title: mission.title,
      description: mission.aiSummary || "Public Quid testing mission",
      url,
      type: "article",
      siteName: "Quid",
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    robots:
      mission.status === "OPEN" || mission.status === "STARTED"
        ? { index: true, follow: true }
        : { index: false, follow: true },
  };
}

export default async function MissionDetailPage({ params }: MissionPageProps) {
  const { id } = await params;
  const lookup = await loadMission(id);

  if (lookup.state === "not-found") {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-center">
        <h1 className="text-2xl font-black uppercase">Mission not found</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          This mission does not exist or has been removed.
        </p>
        <Link
          href="/leaderboard"
          className="mt-6 inline-block border-2 border-foreground bg-brutal-yellow px-4 py-2 text-sm font-bold"
        >
          View public activity
        </Link>
      </main>
    );
  }

  if (lookup.state === "private") {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-center">
        <h1 className="text-2xl font-black uppercase">This mission is private</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Only hunters the creator has invited directly can view this mission.
        </p>
        <Link
          href="/leaderboard"
          className="mt-6 inline-block border-2 border-foreground bg-brutal-yellow px-4 py-2 text-sm font-bold"
        >
          View public activity
        </Link>
      </main>
    );
  }

  const { mission } = lookup;
  const quest = getMissionQuestData(mission);
  const url = getAbsoluteUrl(`/missions/${encodeURIComponent(mission.id)}`);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Quid", item: getAbsoluteUrl("/") },
          { "@type": "ListItem", position: 2, name: "Leaderboard", item: getAbsoluteUrl("/leaderboard") },
          { "@type": "ListItem", position: 3, name: mission.title, item: url },
        ],
      },
      {
        "@type": "JobPosting",
        title: mission.title,
        description: mission.aiSummary || "On-chain QA and UX testing mission.",
        datePosted: mission.createdAt,
        employmentType: "PART_TIME",
        hiringOrganization: {
          "@type": "Organization",
          name: mission.owner?.displayName || "Quid creator",
        },
        jobLocation: {
          "@type": "Place",
          address: { "@type": "PostalAddress", addressLocality: "Remote" },
        },
        applicantLocationRequirements: { "@type": "Country", name: "Any" },
      },
    ],
  };

  return (
    <main className="mx-auto max-w-4xl px-6 py-12 pb-24 sm:pb-12">
      <JsonLd value={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-6 text-xs text-muted-foreground">
        <Link href="/" className="underline">Home</Link>
        <span aria-hidden="true"> / </span>
        <Link href="/leaderboard" className="underline">Leaderboard</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{mission.title}</span>
      </nav>

      <article className="brutal-border brutal-shadow bg-card p-6">
        <p className="text-xs font-black uppercase tracking-widest text-brutal-pink">
          {mission.status} · {getMissionVisibility(mission)}
        </p>
        <h1 className="mt-2 text-3xl font-black uppercase">{mission.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          By {mission.owner?.displayName || "A Quid creator"}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          {mission.aiSummary || "No public summary has been provided for this mission."}
        </p>

        <div className="mt-8">
          <RewardSummary mission={mission} />
        </div>

        {quest ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {quest.testPlan ? (
              <div>
                <h2 className="mb-3 text-sm font-black uppercase tracking-wide">
                  Test plan
                </h2>
                <TestPlanView testPlan={quest.testPlan} />
              </div>
            ) : null}
            <div>
              <h2 className="mb-3 text-sm font-black uppercase tracking-wide">
                Eligibility
              </h2>
              <dl className="flex flex-col gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Who can participate</dt>
                  <dd className="mt-0.5">{quest.eligibility.whoCanParticipate}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Regions</dt>
                  <dd className="mt-0.5">{quest.eligibility.eligibleRegions}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Deadline</dt>
                  <dd className="mt-0.5">
                    {new Date(quest.schedule.closingDateTime).toLocaleString()}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        ) : null}

        <MissionCtaBar status={mission.status} />
      </article>
    </main>
  );
}
