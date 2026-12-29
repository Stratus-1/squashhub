import { ClubEntry } from "@/components/ClubTheme";
import { useParams, Navigate, useSearchParams, Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, Building2, ArrowRight, ChevronDown, UserPlus } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { Button } from "@/components/ui/button";
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { useEffect } from "react";
import { SEO } from "@/components/SEO";
import { PoweredBySquashHub } from "@/components/PoweredBySquashHub";
import { getPublicClubBySubdomain } from "@/lib/public-clubs";
import { usePublicClubRules } from "@/hooks/use-club-rules";
import { ClubRulesContent } from "@/components/ClubRulesContent";
import { hasRulesContent } from "@/lib/club-rules";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { buildClubPublicUrl } from "@/lib/club-public-url";
import { useMembershipAvailability } from "@/hooks/use-membership-availability";
import { MembershipUnavailableNotice } from "@/components/auth/MembershipUnavailableNotice";
import { publicFeeTermsSummary, type PublicFeeTerm } from "@/lib/public-fee-terms";





interface ClubDelegate {
  id: string;
  name: string | null;
  office: string;
}

interface ClubData {
  id: string;
  name: string;
  subdomain: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  logo_url: string | null;
  chairman_member_id?: string | null;
  secretary_member_id?: string | null;
  club_captain_member_id?: string | null;
  treasurer_member_id?: string | null;
  show_delegates_on_landing?: boolean;
  nsa_club_id?: string | null;
}

function AnimatedCount({ value }: { value: number }) {
  const count = useMotionValue(0);
  const rounded = useTransform(count, (latest) => Math.round(latest).toString());
  useEffect(() => {
    const controls = animate(count, value, { duration: 1.8, ease: "easeOut" });
    return controls.stop;
  }, [value, count]);
  return <motion.span>{rounded}</motion.span>;
}

interface ClubLandingProps {
  hostClub?: ClubData | null;
  hostSubdomain?: string | null;
}

export default function ClubLanding({ hostClub, hostSubdomain }: ClubLandingProps = {}) {
  const { subdomain } = useParams<{ subdomain: string }>();
  const { user, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  // Signed-in admins can preview the public page with ?preview=1 — otherwise
  // signed-in users are bounced straight to their dashboard.
  const isPreview = searchParams.get("preview") === "1";

  const effectiveSubdomain = subdomain ?? hostSubdomain ?? null;
  const needsQuery = !hostClub && !!effectiveSubdomain;

  const { data: queriedClub, isLoading } = useQuery({
    queryKey: ["club-by-subdomain", effectiveSubdomain],
    queryFn: () => getPublicClubBySubdomain(effectiveSubdomain as string) as Promise<ClubData | null>,
    enabled: needsQuery,
  });

  const club = hostClub ?? queriedClub;
  const membership = useMembershipAvailability(club?.id);
  const loading = needsQuery && isLoading;
  const displaySubdomain = club?.subdomain ?? effectiveSubdomain;

  // Fetch public delegate details via safe security-definer function (no PII exposed)
  const { data: delegates = [] } = useQuery({
    queryKey: ["club-office-bearers-public", club?.id],
    queryFn: async () => {
      if (!club?.id) return [];
      const { data, error } = await supabase.rpc("get_club_office_bearers_public", { _club_id: club.id });
      if (error) throw error;
      return (data || []).map((d: any) => ({
        id: d.id,
        name: d.name || "Unknown",
        office: d.office,
      })) as ClubDelegate[];
    },
    enabled: !!club?.id,
  });

  // Fetch member count (public, no PII). Junior bodies get their junior count from the same RPC.
  const { data: memberCount = 0 } = useQuery({
    queryKey: ["club-member-count-public", club?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_club_member_count", { _club_id: club!.id });
      if (error) throw error;
      return (data as number) ?? 0;
    },
    enabled: !!club?.id,
  });

  // Junior bodies label the count "Junior members" (public, boolean only)
  const { data: isJuniorBody = false } = useQuery({
    queryKey: ["club-is-junior-body-public", club?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_club_is_junior_body", { _club_id: club!.id });
      if (error) throw error;
      return !!data;
    },
    enabled: !!club?.id,
  });

  // Fees the club admin flagged for the public page (safe, definer-backed read)
  const { data: publicFees = [] } = useQuery({
    queryKey: ["club-public-fees", club?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_club_public_fees", { _club_id: club!.id });
      if (error) throw error;
      return (data || []) as Array<{
        id: string;
        name: string;
        description: string | null;
        annual_fee: number;
        billing_period: string | null;
      }>;
    },
    enabled: !!club?.id,
  });

  // Membership rules / constitution the admin flagged for the public page
  const { data: publicFeeTerms = [] } = useQuery({
    queryKey: ["club-public-fee-terms", club?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_club_public_fee_terms", { _club_id: club!.id });
      if (error) throw error;
      return (data || []) as PublicFeeTerm[];
    },
    enabled: !!club?.id,
  });
  const feeTerms = publicFeeTermsSummary(publicFees, publicFeeTerms);

  const { data: publicRules } = usePublicClubRules(club?.id);

  const formatFee = (amount: number, period?: string | null) => {
    const value = `R${Math.round(Number(amount) || 0).toLocaleString("en-ZA")}`;
    if (!period || period === "annual" || period === "yearly") return `${value} / year`;
    if (period === "monthly") return `${value} / month`;
    if (period === "quarterly") return `${value} / quarter`;
    if (period === "once_off") return `${value} once-off`;
    return value;
  };


  const signInUrl = displaySubdomain
    ? buildClubPublicUrl(displaySubdomain, "/auth")
    : "/auth";

  const applyUrl = displaySubdomain
    ? buildClubPublicUrl(displaySubdomain, "/auth?intent=apply")
    : "/auth?intent=apply";

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!club) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4 p-4">
        <Building2 className="w-12 h-11 text-muted-foreground" />
        <h1 className="text-xl font-bold font-heading">Club not found</h1>
        <p className="text-sm text-muted-foreground text-center">
          No club with the abbreviation <span className="font-mono font-semibold text-foreground">"{displaySubdomain}"</span> exists.
        </p>
        <Button variant="outline" onClick={() => window.location.href = "/"}>Go Home</Button>
      </div>
    );
  }

  if (!authLoading && user && !isPreview) {
    return <Navigate to={displaySubdomain ? `/?club=${encodeURIComponent(displaySubdomain)}` : "/"} replace />;
  }

  const hasDelegates = delegates.length > 0;

  // The club's own colours from the first page. Associations keep SquashHub's.
  const ownColours = (club as { tenant_type?: string }).tenant_type !== "association";
  // A computer has room for the fees and the codes; a phone opens them with a tap.
  const roomy = ownColours && window.matchMedia("(min-width: 1024px)").matches;

  return (
    <div className={`${ownColours ? "member-pilot club-entry-own " : ""}club-entry-landing min-h-screen bg-background`}>
      {ownColours && <ClubEntry club={club} address={`${displaySubdomain}.squashhub.co.za`} />}
      {isPreview && user && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-full bg-amber-500 text-black text-xs font-medium px-4 py-1.5 shadow-lg">
          Preview mode — this is what visitors see
          <Link to="/" className="underline underline-offset-2 font-semibold">Back to app</Link>
        </div>
      )}
      <SEO
        title={`${club.name} | SquashHub`}
        description={`Join ${club.name} on SquashHub — book courts, track matches, and compete on the ladder.`}
        path={`/c/${displaySubdomain}`}
      />

      <section className="relative overflow-hidden">
        {!ownColours && <>
        <video
          className="absolute inset-0 w-full h-full object-cover"
          src="/videos/squash-hero.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background/80 via-background/60 to-background" />
        </>}

        <div className="relative flex flex-col items-center justify-center min-h-screen px-4 py-4">
          <motion.div
            className="w-full max-w-xl"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="club-entry-landing-card rounded-2xl bg-landing-navy/70 backdrop-blur-md border border-border shadow-2xl p-5 text-center space-y-3">
              {club.logo_url ? (
                <img src={club.logo_url} alt={`${club.name} logo`} loading="eager" fetchPriority="high" decoding="async" className="w-16 h-16 sm:w-20 sm:h-20 object-contain mx-auto rounded-xl shadow-lg" />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center mx-auto shadow-lg">
                  <Building2 className="w-10 h-10 text-primary-foreground" />
                </div>
              )}
              <h1 className="text-3xl sm:text-4xl font-extrabold font-heading tracking-tight text-foreground">
                {club.name}
              </h1>
              

              {memberCount > 0 && (
                <div className="flex items-baseline justify-center gap-2 pt-2">
                  <span className="text-3xl font-extrabold font-heading text-foreground tabular-nums"><AnimatedCount value={memberCount} /></span>
                  <span className="text-xs font-bold text-foreground/90 uppercase tracking-wide">{isJuniorBody ? "Junior Members" : "Squash Members"}</span>
                </div>
              )}

              {club.address && <p className="text-sm text-foreground/90">{club.address}</p>}
              {(club.email || club.phone) && (
                <p className="text-foreground/80 text-sm font-medium break-words">
                  {club.email}{club.email && club.phone ? " · " : ""}{club.phone}
                </p>
              )}

              {hasDelegates && club.show_delegates_on_landing !== false && (
                <Collapsible defaultOpen={false}><CollapsibleTrigger asChild><button type="button" className="group w-full flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-foreground/5 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-foreground/90 transition-colors hover:bg-foreground/10"><span>OFFICE BEARERS</span><ChevronDown className="w-4 h-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" /></button></CollapsibleTrigger><CollapsibleContent><div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-b-xl border-x border-b border-foreground/15 bg-foreground/5 p-4 -mt-2 pt-6 text-foreground">
                  {delegates.map(delegate => (
                    <div key={`${delegate.office}-${delegate.id}`} className="min-w-0 break-words">
                      <div className="font-bold text-sm">{delegate.office}:</div>
                      <div className="text-sm">{delegate.name}</div>
                    </div>
                  ))}
                </div></CollapsibleContent></Collapsible>
              )}
              {publicFees.length > 0 && (
                <div id="club-fees" className="text-left scroll-mt-8">
                  <Collapsible key={hash === "#club-fees" ? "linked-fees" : "fees"} defaultOpen={roomy || hash === "#club-fees"}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-foreground/5 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-foreground/90 transition-colors hover:bg-foreground/10"
                      >
                        <span>Membership Fees</span>
                        <ChevronDown className="w-4 h-4 shrink-0 transition-transform duration-200 data-[state=open]:rotate-180" />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="rounded-b-xl border-x border-b border-foreground/15 bg-foreground/5 p-4 -mt-2 pt-6">
                        {(feeTerms.renewal || feeTerms.proRata) && <div className="mb-3 space-y-1 text-sm text-foreground/90" data-testid="public-fee-terms">
                          {feeTerms.renewal && <p className="font-semibold">{feeTerms.renewal}</p>}
                          {feeTerms.proRata && <p>{feeTerms.proRata}</p>}
                        </div>}
                        <ul className="divide-y divide-foreground/15 rounded-xl border border-foreground/15 bg-foreground/5">
                          {publicFees.map((f) => (
                            <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
                              <span className="text-sm text-foreground">{f.name}</span>
                              <span className="text-sm font-bold text-foreground tabular-nums whitespace-nowrap">
                                {formatFee(f.annual_fee, f.billing_period)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              )}

              {hasRulesContent(publicRules) && (
                <div id="club-rules" className="text-left scroll-mt-8">
                  <Collapsible defaultOpen={false}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-foreground/5 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-foreground/90 transition-colors hover:bg-foreground/10"
                      >
                        <span>Club Rules</span>
                        <ChevronDown className="w-4 h-4 shrink-0 transition-transform duration-200 data-[state=open]:rotate-180" />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="rounded-b-xl border-x border-b border-foreground/15 bg-foreground/5 p-4 -mt-2 pt-6">
                        <ClubRulesContent
                          rulesText={publicRules?.rules_text}
                          documents={publicRules?.documents}
                          tone={ownColours ? "default" : "onDark"}
                        />
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              )}

              <div className="space-y-2">
                <Button
                  size="lg"
                  className="club-entry-login-button w-full gap-2 rounded-full h-11"
                  onClick={() => { window.location.href = signInUrl; }}
                >
                  Log in / register
                  <ArrowRight className="w-4 h-4" />
                </Button>

                {membership.allowed ? <Button
                  size="lg"
                  variant="outline"
                  className="club-entry-login-button w-full gap-2 rounded-full h-11 border-transparent"
                  onClick={() => { window.location.href = applyUrl; }}
                >
                  Sign up as a new member
                  <UserPlus className="w-4 h-4" />
                </Button> : <MembershipUnavailableNotice club={club} pending={membership.pending} failed={membership.failed} />}

                <Collapsible defaultOpen={roomy}><CollapsibleTrigger asChild><button type="button" className="group w-full flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-foreground/5 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-foreground/90 transition-colors hover:bg-foreground/10"><span>Scan to log in or register</span><ChevronDown className="w-4 h-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" /></button></CollapsibleTrigger><CollapsibleContent><div className="rounded-b-xl border-x border-b border-foreground/15 bg-foreground/5 p-4 -mt-2 pt-6"><div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Log in / register", url: signInUrl },
                    ...(membership.allowed ? [{ label: "New member sign-up", url: applyUrl }] : []),
                  ].map((q) => (
                    <div key={q.label} className="flex flex-col items-center gap-2">
                      <div className="rounded-xl bg-white p-2 shadow-sm">
                        <QRCodeSVG
                          value={q.url}
                          size={104}
                          bgColor="#ffffff"
                          fgColor="#1E3A5F"
                          level="M"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-foreground/70 text-center leading-tight">
                        {q.label}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-foreground/50 text-center">
                  Scan a code with your phone camera to go straight there.
                </p></div></CollapsibleContent></Collapsible>
              </div>

            </div>

            <div className="mt-4 flex justify-center">
              <PoweredBySquashHub showLogo />
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
