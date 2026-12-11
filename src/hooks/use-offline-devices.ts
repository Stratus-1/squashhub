import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { OfflineDevice } from "@/lib/offline-devices";

/** Devices the connection watcher reports as offline for this club (read-only). */
export function useOfflineDevices(clubId: string | undefined) {
  return useQuery({
    queryKey: ["club-offline-devices", clubId],
    enabled: !!clubId,
    refetchInterval: 60_000,
    queryFn: async (): Promise<OfflineDevice[]> => {
      const { data, error } = await (supabase.rpc as any)("club_offline_devices", { _club_id: clubId });
      if (error) return [];
      return (data ?? []) as OfflineDevice[];
    },
  });
}
