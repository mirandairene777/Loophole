"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { collabTopic, votesTopic } from "@/lib/collaboration";
import { createClient } from "@/utils/supabase/client";

export default function SystemLiveUpdates({ systemId, viewerId }: { systemId: string; viewerId?: string }) {
  const router = useRouter();

  useEffect(() => {
    const client = createClient();
    const channels: ReturnType<typeof client.channel>[] = [];
    let mounted = true;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;

    function refreshSoon() {
      if (!mounted || refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        router.refresh();
      }, 180);
    }

    function subscribe(topic: string, isPrivate: boolean) {
      if (!mounted) return;
      const channel = client.channel(topic, { config: { private: isPrivate } });
      channels.push(channel);
      channel.on("broadcast", { event: "changed" }, refreshSoon).subscribe((status) => {
        // Refresh after reconnecting to catch any changes made while offline.
        if (status === "SUBSCRIBED") refreshSoon();
      });
    }

    queueMicrotask(() => subscribe(votesTopic(systemId), false));
    if (viewerId) {
      client.realtime.setAuth()
        .then(() => subscribe(collabTopic(viewerId, systemId), true))
        .catch((error: unknown) => { console.warn("Collaboration live updates could not connect.", error); });
    }

    return () => {
      mounted = false;
      clearTimeout(refreshTimer);
      channels.forEach((channel) => { void client.removeChannel(channel); });
    };
  }, [router, systemId, viewerId]);

  return null;
}
