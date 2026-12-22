import { Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { rpcExt } from "@/lib/supabase-ext";
import { getClubSubdomain } from "@/lib/subdomain";

/** Club-named short link (`<club>.squashhub.co.za/courts`): opens the club's current court display. */
export default function CourtsShortLink() {
  const params = useParams<{ subdomain?: string }>();
  const subdomain = (params.subdomain || getClubSubdomain() || "").toLowerCase();
  const { data: token, isLoading } = useQuery({
    queryKey: ["court-display-short-link", subdomain],
    queryFn: async () => {
      const { data, error } = await rpcExt("court_display_link", { _subdomain: subdomain });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
    enabled: !!subdomain,
    retry: 1,
  });
  if (subdomain && isLoading) return <div className="min-h-screen bg-landing-navy" />;
  if (token) return <Navigate to={`/courts-display/${token}`} replace />;
  return (
    <div className="grid min-h-screen place-items-center bg-landing-navy p-6 text-center text-primary-foreground">
      <p className="max-w-sm text-base">
        {subdomain ? "This club's court page is not available. Please ask your club for its court link." : "Please open this link from your club's own SquashHub address."}
      </p>
    </div>
  );
}
