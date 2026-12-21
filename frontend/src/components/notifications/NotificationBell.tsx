"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useWallet } from "@/context/WalletProvider";
import { CursorListControls } from "@/components/ui/CursorListControls";
import { useNotifications } from "@/lib/query/missions";

export function NotificationBell() {
  const { publicKey } = useWallet();
  const [open, setOpen] = useState(false);
  const notifications = useNotifications(publicKey);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Toggle notifications"
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center brutal-border bg-card text-foreground hover:bg-muted"
      >
        <Bell className="size-5" aria-hidden="true" />
      </button>
      {open && (
        <section
          id="notification-panel"
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-full z-50 mt-2 max-h-[75vh] w-[min(90vw,24rem)] overflow-y-auto brutal-border brutal-shadow bg-card p-4 text-foreground"
        >
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-foreground/20 pb-3">
            <h2 className="font-black uppercase">Notifications</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-11 px-2 text-xs font-bold uppercase underline underline-offset-4"
            >
              Close
            </button>
          </div>

          {!publicKey ? (
            <p className="py-4 text-sm text-muted-foreground">
              Connect your wallet to view notifications.
            </p>
          ) : notifications.isPending ? (
            <p className="py-4 text-sm text-muted-foreground" role="status">
              Loading notifications…
            </p>
          ) : notifications.isError && notifications.items.length === 0 ? (
            <div className="py-4 text-sm text-red-300" role="alert">
              <p>{notifications.error.message}</p>
              <button
                type="button"
                onClick={() => void notifications.refetch()}
                className="mt-2 min-h-11 brutal-border px-3 text-xs font-bold uppercase"
              >
                Try again
              </button>
            </div>
          ) : notifications.items.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              You do not have any notifications yet.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-foreground/15">
                {notifications.items.map((notification) => {
                  const content = (
                    <>
                      <p className="font-bold">{notification.subject}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {notification.body}
                      </p>
                      <time
                        dateTime={notification.createdAt}
                        className="mt-2 block text-[11px] uppercase text-muted-foreground"
                      >
                        {new Date(notification.createdAt).toLocaleString()}
                      </time>
                    </>
                  );
                  return (
                    <li key={notification.id} className="py-3 first:pt-1">
                      {notification.missionId ? (
                        <Link
                          href={`/missions/${encodeURIComponent(notification.missionId)}`}
                          onClick={() => setOpen(false)}
                          className="block rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          {content}
                        </Link>
                      ) : (
                        <article>{content}</article>
                      )}
                    </li>
                  );
                })}
              </ul>
              <CursorListControls
                hasNextPage={Boolean(notifications.hasNextPage)}
                isFetchingNextPage={notifications.isFetchingNextPage}
                isFetchNextPageError={notifications.isFetchNextPageError}
                error={notifications.error}
                fetchNextPage={notifications.fetchNextPage}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
