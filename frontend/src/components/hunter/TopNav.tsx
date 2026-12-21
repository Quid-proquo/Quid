"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NotificationBell } from "@/components/notifications/NotificationBell";

const topNavItems = [
  {
    href: "/hunter/mission-board",
    label: "Missions",
  },
  {
    href: "/hunter/my-submissions",
    label: "My Submissions",
  },
  {
    href: "/hunter",
    label: "Overview",
  },
];

export default function TopNav() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || (href !== "/hunter" && pathname.startsWith(href));

  return (
    <header className="shrink-0 border-b-[3px] border-foreground bg-card">
      <div className="flex h-20 items-center justify-between px-5 sm:px-8 lg:px-12">
        <nav className="hidden items-center gap-10 text-sm text-muted-foreground lg:flex">
          {topNavItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`transition-colors hover:text-foreground ${
                isActive(item.href) ? "text-foreground" : ""
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-4 text-sm font-semibold">
          <ThemeToggle variant="compact" />
          <NotificationBell />
          <span className="flex items-center gap-1">
            <Image
              src="/dashboard/Star.svg"
              alt=""
              width={18}
              height={18}
              className="h-[18px] w-[18px]"
            />
            5
          </span>
          <span className="hidden items-center gap-1 sm:flex">
            <Image
              src="/dashboard/wallet.svg"
              alt=""
              width={18}
              height={18}
              className="h-[18px] w-[18px]"
            />
            $0
          </span>
          <span className="flex items-center gap-2">
            <Image
              src="/dashboard/avatar.png"
              alt="Samuel"
              width={34}
              height={34}
              className="size-[34px] rounded-full"
            />
            <span className="hidden sm:inline">Samuel</span>
            <ChevronDown className="hidden size-4 sm:block" />
          </span>
        </div>
      </div>
    </header>
  );
}
