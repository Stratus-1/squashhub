import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadPdfLogo, type PdfLogo } from "@/lib/meetings/pdf-header";

/** Club name and logo for the top of agendas and minutes, read for the club being administered. */
export function useClubLetterhead(clubId: string): { clubName: string; logo: PdfLogo | null; ready: boolean } {
  const { data, isFetched } = useQuery({
    queryKey: ["club-letterhead", clubId],
    enabled: !!clubId,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data: club } = await supabase.from("clubs").select("name,logo_url").eq("id", clubId).maybeSingle();
      return { clubName: (club as any)?.name ?? "", logo: await loadPdfLogo((club as any)?.logo_url) };
    },
  });
  return { clubName: data?.clubName ?? "", logo: data?.logo ?? null, ready: isFetched };
}
