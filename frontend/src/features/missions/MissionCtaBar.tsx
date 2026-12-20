"use client";

import Link from "next/link";
import { useWallet } from "@/context/WalletProvider";
import type { MissionApiStatus } from "@/lib/missions-api";

function ctaFor(connected: boolean, status: MissionApiStatus) {
  if (!connected) {
    return { href: "/connect-wallet", label: "Connect wallet to join" };
  }
  if (status === "OPEN") {
    return { href: "/hunter/mission-board", label: "Start mission" };
  }
  return { href: "/hunter/my-submissions", label: "Submit report" };
}

export default function MissionCtaBar({ status }: { status: MissionApiStatus }) {
  const { connected } = useWallet();
  const cta = ctaFor(connected, status);

  return (
    <>
      <Link
        href={cta.href}
        className="mt-8 inline-block border-2 border-foreground bg-brutal-yellow px-5 py-3 text-sm font-bold"
      >
        {cta.label}
      </Link>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-foreground bg-background p-3 sm:hidden">
        <Link
          href={cta.href}
          className="flex min-h-11 w-full items-center justify-center border-2 border-foreground bg-brutal-yellow text-sm font-bold"
        >
          {cta.label}
        </Link>
      </div>
    </>
  );
}
