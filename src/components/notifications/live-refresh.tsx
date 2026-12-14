"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useNotifications } from "./provider";

/** Re-renders the current page (server data) when a notification arrives live. */
export function LiveRefresh({ message }: { message?: string }) {
  const router = useRouter();
  const tick = useNotifications()?.liveTick ?? 0;
  const [first] = useState(tick);
  useEffect(() => {
    if (tick !== first) router.refresh();
  }, [tick, first, router]);
  return message && tick !== first ? (
    <p role="status" className="m-0 rounded-[10px] bg-green-100 px-3.5 py-2.5 font-semibold text-green-900">
      {message}
    </p>
  ) : null;
}
