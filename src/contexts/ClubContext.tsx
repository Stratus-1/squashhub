import { createContext, useContext, ReactNode, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { fromExt } from "@/lib/supabase-ext";
import { getClubSubdomain } from "@/lib/subdomain";
import { useAuth } from "@/contexts/AuthContext";
import { getPublicClubBySubdomain } from "@/lib/public-clubs";

interface ClubContextType {
  /** The subdomain detected from hostname, or null if on root */
  subdomain: string | null;
  /** The resolved club row, if any */
  club: {
    id: string;
    name: string;
    subdomain: string | null;
    address: string | null;
    email: string | null;
    phone: string | null;
    payment_gateway?: string | null;
    payment_gateways?: string[] | null;
    payment_gateway_public_key?: string | null;
    logo_url: string | null;
    chairman_member_id: string | null;
    secretary_member_id: string | null;
    club_captain_member_id: string | null;
    treasurer_member_id: string | null;
    contact_person_name?: string | null;
    show_delegates_on_landing?: boolean | null;
    currency_code?: string | null;
    currency_symbol?: string | null;
    participation_active?: boolean | null;
    visitors_can_book?: boolean | null;
    visitor_booking_fee?: number | null;
    visitor_self_booking_fee?: number | null;
    visitor_fee_prepay_required?: boolean | null;
    require_visitor_for_member_booking?: boolean | null;
    allow_solo_bookings?: boolean | null;
    external_booking_provider?: string | null;
    external_booking_url?: string | null;
    external_booking_label?: string | null;
    uses_gobook?: boolean | null;
    gobook_url?: string | null;
    honesty_bar_enabled?: boolean | null;
    face_enrolment_required?: boolean | null;
    max_member_events_per_month?: number | null;
    max_member_event_occurrences?: number | null;
    tenant_type: string;
  } | null;
  isLoading: boolean;
  /** The club could not be fetched, which is not the same as no club: the app must not go on without it. */
  unreachable?: boolean;
}

const ClubContext = createContext<ClubContextType>({
  subdomain: null,
  club: null,
  isLoading: false,
});

// Restricted columns (payments, honesty bar, face enrolment) — only granted to
// authenticated users. Fetched separately and merged into the club object.
const RESTRICTED_CLUB_COLS =
  "id, sla_accepted_at, contact_person_name, currency_code, currency_symbol, participation_active, visitors_can_book, visitor_booking_fee, visitor_self_booking_fee, visitor_fee_prepay_required, require_visitor_for_member_booking, allow_solo_bookings, external_booking_provider, external_booking_url, external_booking_label, uses_gobook, gobook_url, payment_gateway, payment_gateways, payment_gateway_public_key, payment_gateway_fee_percent, gateway_fee_pct_card_local, gateway_fee_pct_card_intl, gateway_fee_pct_wallet, gateway_fee_pct_capitec, bar_card_provider, honesty_bar_enabled, bar_account_tab_enabled, bar_pay_online_enabled, bar_card_swipe_enabled, bar_cash_enabled, face_enrolment_required, booking_slot_minutes, booking_open_time, booking_last_slot_time, booking_days_ahead, peak_weekday_start, peak_weekday_end, peak_weekend_start, peak_weekend_end, peak_day_overrides, max_peak_bookings_per_day, peak_limit_off_same_day, attendance_observation_started_at, attendance_observation_until, max_bookings_per_day, block_back_to_back_bookings, max_member_events_per_month, max_member_event_occurrences, lights_integration_enabled, light_fee_per_hour, sms_enabled, whatsapp_enabled, booking_confirm_enabled, booking_confirm_channels, booking_reminder_enabled, booking_reminder_channels, booking_reminder_hours, member_number_prefix, member_number_length, member_number_start, member_number_plain";

export function ClubProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { user } = useAuth();
  const subdomain = useMemo(
    () => getClubSubdomain(),
    [location.pathname, location.search, location.hash]
  );

  const { data: fetchedClub, isLoading, isPaused, errorUpdateCount } = useQuery({
    queryKey: ["club-by-subdomain", subdomain],
    queryFn: () => getPublicClubBySubdomain(subdomain as string),
    enabled: !!subdomain,
    staleTime: 5 * 60 * 1000,
    refetchInterval: (query) => (query.state.status === "error" && !query.state.data ? 10_000 : false),
  });

  const publicClub = fetchedClub ?? null;
  // Also while it tries again, or the page would come and go. Never once the club is there: a later check that fails leaves the page alone.
  const unreachable = !!subdomain && fetchedClub === undefined && (errorUpdateCount > 0 || isPaused);

  const { data: restrictedClub = null } = useQuery({
    queryKey: ["club-by-subdomain-restricted", (publicClub as any)?.id, user?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("clubs")
        .select(RESTRICTED_CLUB_COLS)
        .eq("id", (publicClub as any).id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user && !!(publicClub as any)?.id,
    staleTime: 5 * 60 * 1000,
  });

  const club = useMemo(() => {
    if (!publicClub) return null;
    return { ...(publicClub as any), ...((restrictedClub as any) || {}) };
  }, [publicClub, restrictedClub]);

  return (
    <ClubContext.Provider value={{ subdomain, club, isLoading, unreachable }}>
      {children}
    </ClubContext.Provider>
  );
}

export function useClubContext() {
  return useContext(ClubContext);
}

