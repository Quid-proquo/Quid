import Image from "next/image";
import Link from "next/link";
import { Copy, SquarePen, Trash2 } from "lucide-react";
import stellarIcon from "../../../../public/mission-detail/stellar-icon.png";
import MissionRowMenu from "./MissionRowMenu";
import type { MissionRowData } from "./types";

const TAG_STYLES: Record<MissionRowData["tagVariant"], string> = {
  active: "bg-brutal-violet/20 text-foreground",
  draft: "bg-white/10 text-muted-foreground",
  completed: "bg-emerald-500/15 text-emerald-400",
};

const PRIMARY_ACTION: Record<
  MissionRowData["tab"],
  { label: string; href: (id: string) => string }
> = {
  active: {
    label: "Review responses",
    href: (id) => `/creator/missions/${id}`,
  },
  drafted: {
    label: "Edit mission",
    href: (id) => `/creator/missions/${id}/edit`,
  },
  completed: {
    label: "View mission",
    href: (id) => `/creator/missions/${id}`,
  },
};

export default function MissionRow({ mission }: { mission: MissionRowData }) {
  const primaryAction = PRIMARY_ACTION[mission.tab];

  const menuOptions =
    mission.tab === "completed"
      ? null
      : mission.tab === "drafted"
        ? [
            { label: "Edit mission", icon: SquarePen },
            { label: "Duplicate mission", icon: Copy },
            { label: "Delete draft", icon: Trash2, danger: true },
          ]
        : [
            { label: "View mission", icon: SquarePen },
            { label: "Duplicate mission", icon: Copy },
            { label: "Cancel mission", icon: Trash2, danger: true },
          ];

  return (
    <div className="flex items-start gap-4 py-4 sm:items-center">
      <Link
        href={`/creator/missions/${mission.id}`}
        className="flex min-w-0 flex-1 items-start gap-4  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brutal-violet sm:items-center"
      >
        <Image
          src="/namelogo.png"
          alt=""
          width={56}
          height={56}
          className="size-12 shrink-0  object-cover sm:size-14"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-semibold text-foreground">
              {mission.title}
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${TAG_STYLES[mission.tagVariant]}`}
            >
              <span className="size-1.5 rounded-full bg-current" />
              {mission.tagLabel}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {mission.category} • {mission.tagLabel}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Image
                src={stellarIcon}
                alt=""
                width={14}
                height={14}
                className="h-3.5 w-3.5"
              />
              <span className="font-medium text-muted-foreground">
                {mission.pool} XLM
              </span>{" "}
              Pool
            </span>
            <span className="flex items-center gap-1.5">
              <Image
                src={stellarIcon}
                alt=""
                width={14}
                height={14}
                className="h-3.5 w-3.5"
              />
              <span className="font-medium text-muted-foreground">
                {mission.perWinner} XLM
              </span>{" "}
              Per winner
            </span>
            <span>{mission.responses} responses</span>
            <span>{mission.meta}</span>
          </div>
        </div>
      </Link>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={primaryAction.href(mission.id)}
          className="rounded-md border border-white/15 px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-white/5"
        >
          {primaryAction.label}
        </Link>
        {menuOptions ? <MissionRowMenu options={menuOptions} /> : null}
      </div>
    </div>
  );
}
