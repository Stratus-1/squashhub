import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { BirthDateInput } from "@/components/BirthDateInput";
import { dobFromSaId } from "@/lib/sa-id-dob";
import { feeCategoryAgeWarning, suggestFeeCategoryForAge } from "@/lib/fee-age-rules";
import { toTitleCase, formatPhoneNumber } from "@/lib/input-formatting";
import {
  isSelfApplication,
  buildApplicationProgress,
  parseApplicationProgress,
  resumeStepIndex,
  type ApplicationProgress,
} from "@/lib/membership-application";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useDuplicateGuard } from "@/components/auth/DuplicateAccountGuard";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub, useFeeCategories, useLeagueAssociations, useNationalBodyFees, MemberFeeCategory, SKILL_LEVELS, CLUB_MEMBER_COLUMNS } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { LeagueParticipationPicker, applyLeagueSelections, LeagueSelection } from "@/components/LeagueParticipationPicker";
import { fromExt } from "@/lib/supabase-ext";
import { computeJoinFee, nextRenewalDate } from "@/lib/fee-proration";
import { termsPatch, termsPendingFromMetadata } from "@/lib/terms-acceptance";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Checkbox } from "@/components/ui/checkbox";
import { useMemberClubRules, recordRuleAcceptance } from "@/hooks/use-club-rules";
import { ClubRulesContent } from "@/components/ClubRulesContent";
import { hasRulesContent, DEFAULT_ACCEPTANCE_STATEMENT } from "@/lib/club-rules";
import { ScrollText } from "lucide-react";
import { useHasCapability } from "@/hooks/use-club-capabilities";
import { FamilyMembersStep } from "@/components/family/FamilyMembersStep";
import { familyDraftError, familyDraftPayload, type FamilyDraft } from "@/lib/family/family-draft";
import { familyPackageName, type FamilyCategory } from "@/lib/family/family-package";
import {
  SkillsExpertiseFields,
  emptySkillsDraft,
  skillsPatch,
  type SkillsDraft,
} from "@/components/SkillsExpertiseFields";
import { User, ChevronRight, ChevronLeft, Check, Loader2, CreditCard, Users, FileText, Trophy, Camera, ScanFace, LogOut } from "lucide-react";
import { Link } from "react-router-dom";

interface StepDef {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
}

const BASE_STEPS: StepDef[] = [
  { id: "welcome", label: "Welcome", icon: User },
  { id: "personal", label: "Personal Details", icon: FileText },
  { id: "membership", label: "Membership", icon: Users },
  { id: "fees", label: "Fees & Payment", icon: CreditCard },
];

const RULES_STEP: StepDef = { id: "rules", label: "Club Rules", icon: ScrollText };
const FAMILY_STEP: StepDef = { id: "family", label: "Family Members", icon: Users };
const FACE_STEP: StepDef = { id: "face", label: "Face Enrolment", icon: ScanFace };
const DONE_STEP: StepDef = { id: "done", label: "Complete", icon: Check };
const TERMS_STEP: StepDef = { id: "terms", label: "Terms & Privacy", icon: FileText };

/** Extract date of birth from SA ID number (first 6 digits = YYMMDD) */
function getAgeFromSAId(idNumber: string): number | null {
  if (!idNumber || idNumber.length < 6) return null;
  const yy = parseInt(idNumber.substring(0, 2), 10);
  const mm = parseInt(idNumber.substring(2, 4), 10);
  const dd = parseInt(idNumber.substring(4, 6), 10);
  if (isNaN(yy) || isNaN(mm) || isNaN(dd)) return null;
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const year = yy >= 0 && yy <= 30 ? 2000 + yy : 1900 + yy;
  const dob = new Date(year, mm - 1, dd);
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

/** Detect gender from SA ID (digit at position 6: 0-4 = female, 5-9 = male) */
function getGenderFromSAId(idNumber: string): string | null {
  if (!idNumber || idNumber.length < 7) return null;
  const genderDigit = parseInt(idNumber[6], 10);
  if (isNaN(genderDigit)) return null;
  return genderDigit >= 5 ? "Men" : "Ladies";
}

/** Generate next member number based on club settings */
function generateMemberNumber(
  prefix: string,
  length: number,
  start: number,
  existingNumbers: string[]
): string {
  // Find the highest existing number
  let maxNum = start - 1;
  for (const num of existingNumbers) {
    const stripped = num.replace(prefix, "");
    const parsed = parseInt(stripped, 10);
    if (!isNaN(parsed) && parsed > maxNum) maxNum = parsed;
  }
  const nextNum = maxNum + 1;
  const padded = String(nextNum).padStart(length, "0");
  return `${prefix}${padded}`;
}

// Pro-rata rules live in src/lib/fee-proration.ts (computeJoinFee).


export function MemberOnboardingWizard({
  open,
  onComplete,
}: {
  open: boolean;
  onComplete: () => void;
}) {
  const { user } = useAuth();
  const { club: ctxClub } = useClubContext();
  const { data: clubData } = useMyClub();
  const queryClient = useQueryClient();
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  // Every signup path records terms acceptance on the auth account: the email
  // form ticks it, the visitor and league flows write it server-side. A Google
  // sign-in has none, so the wizard collects the tick and writes the same keys.
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsPending, setTermsPending] = useState(false);

  useEffect(() => {
    if (!open || !user?.id) return;
    setTermsPending(termsPendingFromMetadata(user.user_metadata));
  }, [open, user?.id]);

  const club = clubData?.club;
  const clubId = club?.id || ctxClub?.id;
  // Check face_enrolment_required from useMyClub data OR fetch directly from ClubContext
  const faceRequired = !!(club as any)?.face_enrolment_required || !!(ctxClub as any)?.face_enrolment_required;

  const { data: clubRules } = useMemberClubRules(clubId);
  const rulesApply = hasRulesContent(clubRules);
  const rulesRequireAcceptance = rulesApply && clubRules?.require_acceptance !== false;
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const acceptanceStatement = clubRules?.acceptance_statement || DEFAULT_ACCEPTANCE_STATEMENT;

  // Family membership: only shown once the joiner picks the club's family
  // package. Set from the chosen fee category further down.
  const [isFamilyPrimary, setIsFamilyPrimary] = useState(false);
  const [familyDrafts, setFamilyDrafts] = useState<FamilyDraft[]>([]);

  const STEPS = useMemo(() => {
    const steps = [...BASE_STEPS];
    // Rules sit between "Membership" and "Fees & Payment" so members read them
    // before anything is charged.
    if (rulesApply) steps.splice(3, 0, RULES_STEP);
    // Family members come straight after the fees they relate to.
    if (isFamilyPrimary) {
      const feesAt = steps.findIndex((s) => s.id === "fees");
      steps.splice(feesAt + 1, 0, FAMILY_STEP);
    }
    if (faceRequired) steps.push(FACE_STEP);
    if (termsPending) steps.push(TERMS_STEP);
    steps.push(DONE_STEP);
    return steps;
  }, [faceRequired, rulesApply, isFamilyPrimary, termsPending]);

  // Face enrolment state
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const currentStepId = STEPS[step]?.id;

  // Start camera when entering face step
  useEffect(() => {
    if (currentStepId === "face" && !capturedPhoto) {
      startCamera();
    }
    return () => {
      if (currentStepId !== "face") stopCamera();
    };
  }, [currentStepId, capturedPhoto]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      console.error("Camera error:", err);
      setCameraError("Could not access your camera. Please grant camera permissions and try again.");
    }
  };

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(t => t.stop());
      setCameraStream(null);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setCapturedPhoto(dataUrl);
    stopCamera();
  };

  const retakePhoto = () => {
    setCapturedPhoto(null);
    startCamera();
  };

  const { data: feeCategories = [] } = useFeeCategories(clubId);
  const { data: leagueAssocs = [] } = useLeagueAssociations(clubId);
  const { data: nationalFees = [] } = useNationalBodyFees(clubId);

  // Personal details
  // Note: user_metadata.name may contain a lookup hint (phone or member number)
  // from the existing-member signup flow. Strip it if it looks like a code
  // so the user enters their real name instead of seeing their phone prefilled.
  const initialMetaName = (user?.user_metadata?.name || "").trim();
  const initialNameLooksLikeCode =
    !!initialMetaName &&
    (/^[A-Z]{2,5}\d{2,8}$/i.test(initialMetaName) || /^\+?\d[\d\s-]{6,}$/.test(initialMetaName));
  const [name, setName] = useState(initialNameLooksLikeCode ? "" : initialMetaName);
  // Guard against bad signup data: only pre-fill phone when it looks phone-shaped
  // (digits, spaces, +, -, parens). Reject email-like or alphabetic values.
  const initialMetaPhone = (user?.user_metadata?.phone || "").trim();
  const initialPhoneLooksValid =
    !!initialMetaPhone && !initialMetaPhone.includes("@") && !/[a-zA-Z]/.test(initialMetaPhone);
  const [phone, setPhone] = useState(initialPhoneLooksValid ? initialMetaPhone : "");
  const [idNumber, setIdNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState("");
  const [address, setAddress] = useState("");
  const [skillLevel, setSkillLevel] = useState("");

  // Membership
  const [feeCategoryId, setFeeCategoryId] = useState("");
  const [playsLeague, setPlaysLeague] = useState(false);
  const [leagueSelections, setLeagueSelections] = useState<Record<string, LeagueSelection>>({});
  const [memberNumber, setMemberNumber] = useState("");
  const [skillsDraft, setSkillsDraft] = useState<SkillsDraft>(emptySkillsDraft());
  const skillsEnabled = useHasCapability("skills");
  const [suggestedCategory, setSuggestedCategory] = useState<string>("");
  const [detectedAge, setDetectedAge] = useState<number | null>(null);
  const [categoryAutoSet, setCategoryAutoSet] = useState(false);
  // True when the member's record already has a fee category (e.g. imported
  // members activating their account) — the category is locked, not selectable.
  const [categoryLocked, setCategoryLocked] = useState(false);
  /** True when the wizard found an existing club_members row for this user
   *  (admin-created, CSV-imported, or matched via the trigger on signup).
   *  Pre-existing members keep their assigned numbers and are NEVER auto-numbered. */
  const [isExistingMember, setIsExistingMember] = useState(false);
  const dup = useDuplicateGuard({ onUseEmail: () => supabase.auth.signOut() });
  /** Set only for a genuine self-application: its row receives step progress. */
  const [applicationRowId, setApplicationRowId] = useState<string | null>(null);
  const pendingResume = useRef<ApplicationProgress | null>(null);
  const [resumeApplied, setResumeApplied] = useState(false);

  // Pre-populate fields from existing member record (for pre-existing / imported members)
  useEffect(() => {
    if (!open || !clubId || !user?.id) return;
    (async () => {
      // Try by user_id first, then email
      let member: any = null;
      const { data: byUserId } = await fromExt("club_members")
        .select(CLUB_MEMBER_COLUMNS)
        .eq("club_id", clubId)
        .eq("user_id", user.id)
        .maybeSingle();
      member = byUserId;

      // Detect if the prefilled name is actually a league/member lookup code
      // (e.g. "NSF6916" or "0834603007" stored as user_metadata.name during existing-member signup)
      const looksLikeLookupCode = (val: string) =>
        !!val && (/^[A-Z]{2,5}\d{2,8}$/i.test(val.trim()) || /^\+?\d[\d\s-]{6,}$/.test(val.trim()) || !val.includes(" "));
      const currentNameIsLookup = looksLikeLookupCode(name);

      if (!member && user.email) {
        // Fetch ALL rows matching this email (there can be duplicates from prior signups)
        // and prefer the one with a real (non-code) name so we don't pre-fill the form with a phone number.
        const { data: byEmailRows } = await fromExt("club_members")
          .select(CLUB_MEMBER_COLUMNS)
          .eq("club_id", clubId)
          .eq("email", user.email.toLowerCase());
        if (byEmailRows && byEmailRows.length > 0) {
          const withRealName = byEmailRows.find((r: any) => r.name && !looksLikeLookupCode(r.name));
          member = withRealName || byEmailRows[0];
        }
      }

      // Third strategy: signup token in user_metadata.name may be a league
      // affiliation number (e.g. "NSF7155"). Existing member rows imported
      // from a league sync often have NULL email/user_id but DO have a row
      // in member_association_affiliations. Match through that table so
      // returning league players get linked to their pre-existing record
      // (and their NSA league shows pre-ticked with their number).
      if (!member) {
        const lookup = (user.user_metadata?.name || "").trim();
        if (lookup && /^[A-Z]{2,5}\d{2,8}$/i.test(lookup)) {
          const { data: affRows } = await fromExt("member_association_affiliations")
            .select("club_member_id")
            .ilike("league_association_number", lookup)
            .eq("active", true)
            .limit(5);
          const affMemberIds = (affRows || []).map((r: any) => r.club_member_id).filter(Boolean);
          if (affMemberIds.length > 0) {
            const { data: candidateRows } = await fromExt("club_members")
              .select(CLUB_MEMBER_COLUMNS)
              .eq("club_id", clubId)
              .in("id", affMemberIds);
            if (candidateRows && candidateRows.length > 0) {
              member = candidateRows.find((r: any) => r.name && !looksLikeLookupCode(r.name)) || candidateRows[0];
              // Link the new auth user to this existing member record so
              // future loads find it by user_id and admin tools see the link.
              if (member && !member.user_id) {
                try {
                  await fromExt("club_members")
                    .update({ user_id: user.id, email: user.email?.toLowerCase() || member.email })
                    .eq("id", member.id);
                  member.user_id = user.id;
                } catch (e) {
                  console.warn("[Wizard] could not link existing member to auth user", e);
                }
              }
            }
          }
        }
      }

      if (member) {
        // A row created by this person's own sign-up moments ago is a NEW
        // applicant (once-off registration fee applies), unless joining fees
        // were already raised on it (resume / re-login never charges twice).
        let freshApplicant = false;
        if (member.user_id === user.id && !member.billing_exempt && isSelfApplication(member, (user as any)?.created_at)) {
          const { count } = await fromExt("club_member_fee_payments")
            .select("id", { count: "exact", head: true })
            .eq("club_member_id", member.id)
            .in("fee_type", ["club", "registration", "opening_balance"]);
          freshApplicant = !count;
        }
        setIsExistingMember(!freshApplicant);
        if (freshApplicant) {
          // Resume an unfinished application where it stopped (any device).
          try {
            const { data: saved } = await (supabase as any).rpc("get_my_application_progress", { _club_member_id: member.id });
            const restored = parseApplicationProgress(saved);
            if (restored) pendingResume.current = restored;
          } catch (e) {
            console.warn("[Wizard] could not load saved application progress", e);
          }
          setApplicationRowId(member.id);
        }
        // Always use the member's real name when one exists and the current value is empty or a lookup code
        if (member.name && !looksLikeLookupCode(member.name) && (!name || currentNameIsLookup)) setName(member.name);
        if (member.phone && !phone) setPhone(member.phone);
        if (member.id_number) setIdNumber(member.id_number);
        if (member.gender) setGender(member.gender);
        if (member.address) setAddress(member.address);
        if (member.skill_level) setSkillLevel(member.skill_level);
        // A club member number is authoritative here. Regional/federation systems
        // can legitimately use the same code, so do not blank it merely because it
        // also exists in platform_league_members — that caused completed members to
        // be sent through onboarding on every login.
        if (member.club_member_number) {
          setMemberNumber(member.club_member_number);
        }
        if (member.fee_category_id) {
          setFeeCategoryId(member.fee_category_id);
          setCategoryAutoSet(true);
          setCategoryLocked(true);
        }
        if (member.plays_league) setPlaysLeague(member.plays_league);

        // Pre-populate league selections from member_association_affiliations
        // so existing league players (e.g. CSIR/NSA) see their league pre-ticked
        // with their existing number filled in.
        try {
          const { data: affRows } = await fromExt("member_association_affiliations")
            .select("association_id, league_association_number, active")
            .eq("club_member_id", member.id)
            .eq("active", true);
          const affiliations: any[] = [...(affRows || [])];
          // Also include leagues the member is already placed in (team
          // registrations from imports/SportyHQ) so they only need to confirm.
          const { data: regs } = await fromExt("member_league_registrations")
            .select("league_association_number, leagues(association_id)")
            .eq("club_member_id", member.id);
          for (const r of (regs || []) as any[]) {
            const assocId = r?.leagues?.association_id;
            if (!assocId) continue;
            const existing = affiliations.find((a) => a.association_id === assocId);
            if (existing) {
              if (!existing.league_association_number && r.league_association_number) existing.league_association_number = r.league_association_number;
            } else {
              affiliations.push({ association_id: assocId, league_association_number: r.league_association_number || null });
            }
          }
          if (affiliations.length > 0) {
            setPlaysLeague(true);
            // Resolve label/fee from this club's league_associations rows
            const { data: clubLeagues } = await fromExt("league_associations")
              .select("id, name, abbreviation, fee_annual, scope, platform_association_id")
              .eq("club_id", clubId);
            const nextSelections: Record<string, LeagueSelection> = {};
            for (const aff of affiliations) {
              // Try to find a matching league_associations row in this club:
              // 1) Direct id match (when affiliation.association_id IS the league_associations.id)
              // 2) Match via platform_association_id
              const match = (clubLeagues || []).find(
                (l: any) => l.id === aff.association_id || l.platform_association_id === aff.association_id,
              );
              if (!match) continue;
              const isInternal = match.scope === "internal";
              nextSelections[match.id] = {
                associationId: match.id,
                kind: isInternal ? "internal" : "external_regional",
                tenantSubdomain: null,
                externalNumber: aff.league_association_number || "",
                feeAmount: isInternal ? 0 : Number(match.fee_annual || 0),
                label: `${match.name}${match.abbreviation ? ` (${match.abbreviation})` : ""}`,
              };
            }
            if (Object.keys(nextSelections).length > 0) {
              setLeagueSelections((prev) => ({ ...nextSelections, ...prev }));
            }
          }
        } catch (e) {
          console.warn("[Wizard] affiliation pre-fill failed", e);
        }

        // Pull league registration → look up full name from platform_league_members
        // and auto-toggle plays_league when a league registration exists.
        try {
          const { data: leagueReg } = await fromExt("member_league_registrations")
            .select("league_association_number")
            .eq("club_member_id", member.id)
            .maybeSingle();
          const leagueNum = leagueReg?.league_association_number;
          if (leagueNum) {
            setPlaysLeague(true);
            const { data: leaguePlayer } = await fromExt("platform_league_members")
              .select("first_name, surname")
              .ilike("user_code", leagueNum)
              .maybeSingle();
            if (leaguePlayer) {
              const fullName = `${leaguePlayer.first_name || ""} ${leaguePlayer.surname || ""}`.trim();
              if (fullName && (!member.name || member.name.trim() === leagueNum || looksLikeLookupCode(member.name))) {
                setName(fullName);
              }
            }
          }

          // Also: if member has no league reg yet but their stored member_number
          // matches a league user_code, treat them as a league player.
          if (!leagueNum && member.club_member_number) {
            const { data: leagueByCode } = await fromExt("platform_league_members")
              .select("first_name, surname")
              .ilike("user_code", member.club_member_number)
              .maybeSingle();
            if (leagueByCode) {
              setPlaysLeague(true);
              const fullName = `${leagueByCode.first_name || ""} ${leagueByCode.surname || ""}`.trim();
              if (fullName && !member.name) setName(fullName);
            }
          }
        } catch (e) {
          console.warn("[Wizard] league name lookup failed", e);
        }
      } else {
        // No club_members row yet — try the signup token (may be league/member number)
        const lookup = (user.user_metadata?.name || "").trim();
        if (lookup) {
          try {
            const { data: leaguePlayer } = await fromExt("platform_league_members")
              .select("first_name, surname")
              .ilike("user_code", lookup)
              .maybeSingle();
            if (leaguePlayer) {
              setPlaysLeague(true);
              const fullName = `${leaguePlayer.first_name || ""} ${leaguePlayer.surname || ""}`.trim();
              if (fullName) setName(fullName);
            }
          } catch (e) {
            console.warn("[Wizard] league name lookup (no member) failed", e);
          }
        }
      }
    })();
  }, [open, clubId, user?.id, user?.email]);

  /** Calculate age from a date of birth string (YYYY-MM-DD) */
  function getAgeFromDob(dob: string): number | null {
    if (!dob) return null;
    const d = new Date(dob);
    if (isNaN(d.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
    return age;
  }

  // Pre-fill the date of birth from the ID number (full, or first 6 digits) until the applicant types one.
  const dobTyped = useRef(false);
  useEffect(() => {
    const fromId = dobFromSaId(idNumber);
    if (fromId && !dobTyped.current) setDateOfBirth(fromId);
  }, [idNumber]);

  // Auto-detect gender and suggest category from ID
  useEffect(() => {
    if (idNumber.length >= 7) {
      const detectedGender = getGenderFromSAId(idNumber);
      if (detectedGender && !gender) setGender(detectedGender);
    }
    // The confirmed date of birth decides the age; the ID number is only the fallback.
    let age: number | null = dateOfBirth ? getAgeFromDob(dateOfBirth) : null;
    if (age === null && idNumber.length >= 6) {
      age = getAgeFromSAId(idNumber);
    }
    setDetectedAge(age);

    if (age !== null && feeCategories.length > 0) {
      const suggested = suggestFeeCategoryForAge(age, feeCategories as any);
      if (suggested) {
        setSuggestedCategory(suggested);
        if (!categoryAutoSet) {
          setFeeCategoryId(suggested);
          setCategoryAutoSet(true);
        }
      }
    }
  }, [idNumber, dateOfBirth, feeCategories, gender, categoryAutoSet]);

  // Auto-generate member number when reaching membership step.
  // - Genuinely new members always get one.
  // - Pre-existing/imported members keep their existing number, OR get one auto-allocated
  //   if the club has enabled `auto_number_existing_onboarding`.
  useEffect(() => {
    if (step === 2 && clubId && !memberNumber && user?.id) {
      (async () => {
        // Double-check: in case the existing-member effect hasn't resolved yet
        const { data: existing } = await fromExt("club_members")
          .select("club_member_number")
          .eq("club_id", clubId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (existing?.club_member_number) {
          // Club membership is the source of truth for onboarding completion,
          // even when this number also appears in a regional league directory.
          setMemberNumber(existing.club_member_number);
          setIsExistingMember(true);
          return;
        }

        // No number yet. Allocate if member is new, OR if club allows auto-numbering existing onboarding members.
        const { data: clubRow } = await fromExt("clubs")
          .select("auto_number_existing_onboarding")
          .eq("id", clubId)
          .maybeSingle();
        const allowExistingAutoNumber = !!(clubRow as any)?.auto_number_existing_onboarding;

        if (isExistingMember && !allowExistingAutoNumber) return;

        const { data, error } = await supabase.rpc("get_next_member_number", { _club_id: clubId });
        if (!error && data) {
          setMemberNumber(data as string);
        } else {
          console.warn("Failed to get next member number:", error);
        }
      })();
    }
  }, [step, clubId, memberNumber, user?.id, isExistingMember]);

  const selectedCategory = feeCategories.find(c => c.id === feeCategoryId);
  const familyPrimaryCat = (selectedCategory as any)?.family_role === "primary"
    ? (selectedCategory as unknown as FamilyCategory)
    : null;
  const familyAdditionalCat = useMemo(() => {
    const id = familyPrimaryCat?.family_additional_category_id;
    if (!id) return null;
    return (feeCategories.find((c) => c.id === id) as unknown as FamilyCategory) || null;
  }, [feeCategories, familyPrimaryCat?.family_additional_category_id]);

  useEffect(() => {
    const on = !!familyPrimaryCat;
    setIsFamilyPrimary(on);
    if (!on) setFamilyDrafts([]);
  }, [familyPrimaryCat?.id]);

  // Family-plan expectation: a family plan does NOT cover everyone automatically.
  // Each family member still needs their own (separate) registration — spell that
  // out the moment the joiner picks the family category.
  useEffect(() => {
    if (!familyPrimaryCat) return;
    const fee = familyAdditionalCat?.annual_fee;
    const feeText = fee === null || fee === undefined
      ? "the club's family member fee"
      : fee > 0
        ? `R${fee.toFixed(0)} each per year`
        : "no fee";
    toast.info("A family plan needs one registration per person", {
      description: `Please register each of your other family members separately (${feeText}). You can add them on the next step, or later from My Account.`,
      duration: 8000,
    });
    // Only remind once per category selection, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyPrimaryCat?.id]);

  // Renewal date comes from the fee category itself (falls back to the club default).
  const dueMonth = (selectedCategory as any)?.due_month || (club as any)?.member_fee_due_month || 1;
  const dueDay = (selectedCategory as any)?.due_day || 1;

  // Calculate fees
  const feeBreakdown = useMemo(() => {
    const items: { label: string; amount: number; type: string; seasonYear?: number }[] = [];

    if (selectedCategory) {
      // Only pro-rate when the category explicitly opts in (club setting).
      // Default is true if the column is missing to preserve prior behaviour.
      const catProRate = (selectedCategory as any).pro_rate ?? true;
      const calc = computeJoinFee(selectedCategory.annual_fee, dueMonth, dueDay, catProRate);
      const suffix = !catProRate
        ? ""
        : ` — Pro-rated ${calc.monthsCharged} month${calc.monthsCharged === 1 ? "" : "s"}`;
      // Joining in the final month before renewal: only the registration fee
      // now; the new year's membership invoice follows (owner, 24 Dec 2026).
      if (calc.amount > 0) items.push({
        label: `Club Membership (${selectedCategory.name})${suffix}`,
        amount: calc.amount,
        type: "club",
        seasonYear: calc.seasonYear,
      });
    }


    // Registration fees (once-off for NEW members only).
    // Pre-existing members (admin-created, CSV-imported, founders) are NOT
    // charged the registration fee even when they receive a new club number,
    // since they are migrating into the system rather than registering fresh.
    if (!isExistingMember) {
      for (const nbf of nationalFees) {
        if ((nbf as any).fee_type === "registration" && (nbf as any).active !== false && nbf.fee_annual && (nbf.fee_annual as number) > 0) {
          items.push({
            label: nbf.body_name + (nbf.abbreviation ? ` (${nbf.abbreviation})` : ""),
            amount: nbf.fee_annual as number,
            type: "registration",
          });
        }
      }
    }

    // League association (e.g. NSA) and national body (e.g. SSA) fees are NOT
    // charged to the member here. Those are managed regionally/nationally and
    // filtered down to the clubs, so joining never raises them.

    
    return items;
  }, [selectedCategory, playsLeague, leagueAssocs, leagueSelections, nationalFees, dueMonth, dueDay, isExistingMember]);

  const totalFees = feeBreakdown.reduce((sum, f) => sum + f.amount, 0);

  // Final month before renewal: the membership fee is not charged at joining.
  const renewalInvoiceNote = useMemo(() => {
    if (!selectedCategory || isExistingMember) return null;
    const calc = computeJoinFee(selectedCategory.annual_fee, dueMonth, dueDay, (selectedCategory as any).pro_rate ?? true);
    if (!calc.invoicedAtRenewal) return null;
    return `Your ${calc.seasonYear} membership fee (${money(selectedCategory.annual_fee)}) is not charged now. It is invoiced separately with the club's ${calc.seasonYear} membership invoices.`;
  }, [selectedCategory, isExistingMember, dueMonth, dueDay]);

  const progress = ((step + 1) / STEPS.length) * 100;

  const handleSave = async () => {
    if (!user || !clubId) return;

    // ── Duplicate validations ── (exclude the member's own row, including
    //    pre-existing/imported rows that match by email but aren't yet linked by user_id)
    const userEmailLower = (user.email || "").toLowerCase();
    const isOwnRow = (r: any) =>
      r.user_id === user.id ||
      (r.user_id == null && userEmailLower && (r.email || "").toLowerCase() === userEmailLower);

    if (memberNumber) {
      const { data: dupNumRows } = await fromExt("club_members")
        .select("id, user_id, email")
        .eq("club_id", clubId)
        .eq("club_member_number", memberNumber);
      const conflict = (dupNumRows || []).find((r: any) => !isOwnRow(r));
      if (conflict) {
        toast.error("This membership number is already in use");
        return;
      }
    }
    if (idNumber.trim()) {
      // id_number is a restricted column, so the match runs through the
      // security-definer matcher instead of a direct filtered select.
      const { data: ownRows } = await fromExt("club_members")
        .select("id, user_id, email")
        .eq("club_id", clubId)
        .or(`user_id.eq.${user.id}${userEmailLower ? `,email.eq.${userEmailLower}` : ""}`);
      const ownIds = new Set((ownRows || []).filter(isOwnRow).map((r: any) => r.id));
      const { data: idMatches } = await (supabase as any).rpc("find_existing_club_member", {
        _club_id: clubId,
        _id_number: idNumber.trim(),
      });
      const conflict = ((idMatches || []) as any[]).find(
        (m) => m.match_kind === "id_number" && !ownIds.has(m.member_id),
      );
      if (conflict) {
        toast.error("This ID number is already registered in the club");
        return;
      }
    }

    // Existing-member recognition BEFORE any membership row or joining fee is
    // written. Google/Apple sign-ups reach this step without the email form's
    // guard (Uitsig, Oct 2026: duplicate application + R200 raised). The
    // platform matcher ignores middle names (first + last name), cell and email.
    if (!isExistingMember && !(await dup.guard({ name: name.trim(), phone: phone.trim() }))) return;

    setSaving(true);
    try {
      // 1. Update profile
      const { error: profileErr } = await (supabase as any)
        .from("profiles")
        .update({
          name: name.trim() || "New Player",
          phone: phone.trim() || null,
        })
        .eq("id", user.id);
      if (profileErr) throw profileErr;

      // 2. Update or create club_member record
      // First try by user_id; fall back to email match for pre-existing/imported rows
      let existingMember: { id: string } | null = null;
      const { data: byUserId } = await fromExt("club_members")
        .select("id")
        .eq("club_id", clubId)
        .eq("user_id", user.id)
        .maybeSingle();
      existingMember = byUserId;

      if (!existingMember && user.email) {
        const { data: byEmail } = await fromExt("club_members")
          .select("id")
          .eq("club_id", clubId)
          .ilike("email", user.email)
          .is("user_id", null)
          .maybeSingle();
        existingMember = byEmail;
      }

      const memberData = {
        name: name.trim(),
        phone: phone.trim() || null,
        id_number: idNumber.trim() || null,
        gender: gender || null,
        address: address.trim() || null,
        skill_level: skillLevel || null,
        fee_category_id: feeCategoryId || null,
        plays_league: playsLeague,
        club_member_number: memberNumber || null,
        ...skillsPatch(skillsDraft),
      };

      // Track whether this is a pre-existing member (admin-created, imported, or club founder)
      // vs a genuinely new member joining. Fees only apply to new members.
      //
      // A self-signup on a club page gets its club_members row created by the
      // auth sign-up trigger moments before this wizard runs. That row must still
      // count as NEW (otherwise the pro-rata membership + registration fee is never
      // raised — Francois Steyn, Nelspruit, Oct 2026). It is recognised by: pending
      // approval, or joined within minutes of the auth account being created, and
      // no membership/registration/opening fee already on record (idempotent).
      let isPreExistingMember = !!existingMember;
      if (existingMember) {
        const { data: rowInfo } = await fromExt("club_members")
          .select("is_pending_approval, joined_at, user_id, billing_exempt")
          .eq("id", existingMember.id)
          .maybeSingle();
        // Judge the ROW, not whoever is saving: an admin completing the steps in
        // "Viewing as" mode (Barry Christie, Nelspruit, Oct 2026) must still raise
        // the joining fee. The row counts as created by signup when it was inserted
        // together with its owner's account (profile created in the same moment).
        let ownerCreated = NaN;
        if (rowInfo?.user_id) {
          if (rowInfo.user_id === user.id && (user as any)?.created_at) {
            ownerCreated = new Date((user as any).created_at).getTime();
          } else {
            const { data: ownerProfile } = await fromExt("profiles")
              .select("created_at")
              .eq("id", rowInfo.user_id)
              .maybeSingle();
            if ((ownerProfile as any)?.created_at) ownerCreated = new Date((ownerProfile as any).created_at).getTime();
          }
        }
        const joined = rowInfo?.joined_at ? new Date(rowInfo.joined_at).getTime() : NaN;
        const createdBySignup =
          !!rowInfo?.user_id &&
          (rowInfo?.is_pending_approval === true ||
            (Number.isFinite(ownerCreated) && Number.isFinite(joined) && Math.abs(joined - ownerCreated) < 10 * 60 * 1000));
        if (createdBySignup && !rowInfo?.billing_exempt) {
          const { count } = await fromExt("club_member_fee_payments")
            .select("id", { count: "exact", head: true })
            .eq("club_member_id", existingMember.id)
            .in("fee_type", ["club", "registration", "opening_balance"]);
          if (!count) isPreExistingMember = false;
        }
      }

      // Ladder placement: the `set_default_ladder_rank` DB trigger (SECURITY
      // DEFINER) will assign the bottom slot of the correct gender group on
      // INSERT when ladder_position is NULL. For pre-existing imported rows
      // being claimed for the first time we explicitly null it out so the
      // trigger logic can be re-run via an UPDATE path below — but here we
      // rely on it instead of computing client-side (RLS would otherwise
      // hide other members from a self-registering user and force position 1).

      // Helper: detect unique-constraint collision on club_member_number
      // (race when another member registered between auto-allocation and save)
      const isMemberNumberConflict = (e: any) =>
        e && (e.code === "23505" || /duplicate key/i.test(e.message || "")) &&
        /club_member_number/i.test(e.message || e.details || "");

      let finalMemberNumber = memberNumber;

      if (existingMember) {
        // Make sure the row is linked to this auth user.
        // Reset to bottom only if the imported row hadn't been claimed yet
        // (user_id was null) — preserves ladder history for re-logins.
        const buildUpdate = (num: string | null) => {
          const p: any = { ...memberData, club_member_number: num || null, user_id: user.id };
          return p;
        };
        const { data: prior, error: priorErr } = await fromExt("club_members")
          .select("user_id, ladder_position")
          .eq("id", existingMember.id)
          .maybeSingle();
        if (priorErr) {
          console.warn("[MemberOnboardingWizard] prior lookup error", priorErr);
        }
        const wasUnclaimed = !prior?.user_id;

        // For re-claim of a previously-unclaimed imported row, recompute the
        // bottom slot via the SECURITY DEFINER RPC (RLS would otherwise hide
        // existing members from this freshly-signed-up user).
        let bottomLadderPosition: number | null = null;
        // Existing members keep their ladder rank; only rows without one go to the bottom.
        if (wasUnclaimed && (prior as any)?.ladder_position == null) {
          const { data: bp } = await supabase.rpc("next_bottom_ladder_position", {
            _club_id: clubId,
            _gender: gender || "",
          });
          bottomLadderPosition = typeof bp === "number" ? bp : null;
        }

        let attempt = 0;
        // up to 3 retries on number collision
        while (true) {
          const updatePayload = buildUpdate(finalMemberNumber);
          if (wasUnclaimed && bottomLadderPosition != null) {
            updatePayload.ladder_position = bottomLadderPosition;
          }
          const { error: memErr } = await fromExt("club_members")
            .update(updatePayload)
            .eq("id", existingMember.id);
          if (!memErr) break;
          if (isMemberNumberConflict(memErr) && attempt < 3) {
            attempt++;
            const { data: nextNum } = await supabase.rpc("get_next_member_number", { _club_id: clubId });
            if (nextNum) { finalMemberNumber = nextNum as string; setMemberNumber(finalMemberNumber); continue; }
          }
          throw memErr;
        }
      } else {
        let attempt = 0;
        while (true) {
          // ladder_position omitted → set_default_ladder_rank trigger (SECURITY
          // DEFINER) assigns the next bottom slot of the right gender group.
          const { error: memErr } = await fromExt("club_members")
            .insert({
              ...memberData,
              club_member_number: finalMemberNumber || null,
              club_id: clubId,
              user_id: user.id,
              role: "member",
            });
          if (!memErr) break;
          if (isMemberNumberConflict(memErr) && attempt < 3) {
            attempt++;
            const { data: nextNum } = await supabase.rpc("get_next_member_number", { _club_id: clubId });
            if (nextNum) { finalMemberNumber = nextNum as string; setMemberNumber(finalMemberNumber); continue; }
          }
          throw memErr;
        }
      }

      // 2b. Upload face photo if captured
      if (capturedPhoto && faceRequired) {
        try {
          const blob = await (await fetch(capturedPhoto)).blob();
          const filePath = `${clubId}/${user.id}.jpg`;
          const { error: uploadErr } = await supabase.storage
            .from("member-faces")
            .upload(filePath, blob, { contentType: "image/jpeg", upsert: true });
          if (uploadErr) {
            console.warn("[MemberOnboardingWizard] Face upload error:", uploadErr);
          } else {
            // Bucket is private — use a long-lived signed URL (1 year).
            const { data: urlData } = await supabase.storage
              .from("member-faces")
              .createSignedUrl(filePath, 60 * 60 * 24 * 365);
            if (urlData?.signedUrl) {
              await fromExt("club_members")
                .update({ avatar_url: urlData.signedUrl })
                .eq("club_id", clubId)
                .eq("user_id", user.id);
            }
          }
        } catch (faceErr) {
          console.warn("[MemberOnboardingWizard] Face photo processing error:", faceErr);
        }
      }

      // 2c. Apply league participation selections (tenant provisioning,
      //     internal flag, external regional fee + optional number).
      let cmId: string | null = null;
      {
        const { data: cmData } = await fromExt("club_members")
          .select("id")
          .eq("club_id", clubId)
          .eq("user_id", user.id)
          .single();
        cmId = cmData?.id ?? null;
      }

      // Save the confirmed date of birth (private). Never blocks the application.
      if (cmId && dateOfBirth) {
        const { error: dobErr } = await (supabase as any).rpc("member_birth_date_set", { p_member_id: cmId, p_dob: dateOfBirth, p_replace: true });
        if (dobErr) console.warn("[onboarding] date of birth not saved", dobErr.message);
      }

      // Audit record: exactly which rules version this member accepted, and when.
      if (rulesRequireAcceptance && rulesAccepted && clubId && user?.id) {
        try {
          await recordRuleAcceptance({
            clubId,
            userId: user.id,
            clubMemberId: cmId,
            version: clubRules?.current_version || 1,
            statement: acceptanceStatement,
          });
        } catch (e) {
          console.warn("[MemberOnboardingWizard] rule acceptance record error", e);
        }
      }

      if (playsLeague && cmId) {
        // Interest only; the club decides the teams.
        try { await (supabase as any).rpc("set_league_interest", { _club_member_id: cmId, _interested: true }); }
        catch (e) { console.warn("[MemberOnboardingWizard] league interest not saved", e); }
      }

      if (playsLeague && cmId && Object.keys(leagueSelections).length > 0) {
        try {
          await applyLeagueSelections({
            clubId,
            clubMemberId: cmId,
            selections: Object.values(leagueSelections),
            invokeProvision: async (subdomain) => {
              const { error } = await supabase.functions.invoke("provision-association-member", {
                body: { associationSubdomain: subdomain, homeClubId: clubId },
              });
              if (error) throw error;
            },
          });
        } catch (e) {
          console.warn("[MemberOnboardingWizard] applyLeagueSelections error", e);
        }
      }

      // 3. Create fee payment records — only for genuinely new members, not pre-existing ones
      //    Pre-existing = admin-created, CSV-imported, or the club founder/captain
      //    NOTE: tenant pass-through fees are seeded by provision-association-member
      //    on BOTH the league tenant AND the home club, so they're excluded from
      //    feeBreakdown above.
      if (feeBreakdown.length > 0 && !isPreExistingMember && cmId) {
        const currentYear = new Date().getFullYear();
        const feeRecords = feeBreakdown.map(fee => ({
          club_member_id: cmId!,
          fee_label: fee.label,
          fee_type: fee.type,
          amount: fee.amount,
          season_year: (fee as any).seasonYear ?? currentYear,
          paid: false,
        }));

        const { error: feeErr } = await fromExt("club_member_fee_payments")
          .insert(feeRecords);
        if (feeErr) throw feeErr;

        // 4. Create member_credit_transactions (credit = fee charged to member) so fees appear on My Statement
        const txRecords = feeBreakdown.map(fee => ({
          club_id: clubId,
          club_member_id: cmId!,
          amount: -Math.abs(fee.amount),
          type: "credit" as const,
          description: fee.label,
          status: "confirmed",
          method: "system",
          confirmed_at: new Date().toISOString(),
        }));

        const { error: txErr } = await fromExt("member_credit_transactions")
          .insert(txRecords);
        if (txErr) {
          console.warn("[MemberOnboardingWizard] Failed to create statement entries:", txErr);
        }
      }

      // 5. Family members captured during joining. Each person keeps their own
      //    membership; the charge is raised on their own account with this
      //    member recorded as the payer (handled inside family_add_member).
      if (familyPrimaryCat && familyDrafts.length > 0 && cmId) {
        const failed: string[] = [];
        for (const d of familyDrafts) {
          try {
            const payload: any = familyDraftPayload(cmId, d);
            if (d.mode === "existing") {
              const { data: found } = await fromExt("club_members")
                .select("id")
                .eq("club_id", clubId)
                .eq("club_member_number", d.memberNo.trim())
                .maybeSingle();
              if (!found) { failed.push(d.memberNo.trim()); continue; }
              payload._existing_member_id = (found as any).id;
            }
            const { data: famRowId, error: famErr } = await (supabase as any).rpc("family_add_member", payload);
            if (famErr) throw famErr;
            // New people get a personal sign-in link emailed to them. A send
            // failure never rolls back the membership that was just created.
            if (d.mode === "new" && (d.email || "").trim() && famRowId) {
              try {
                await supabase.functions.invoke("family-invite", { body: { family_member_id: famRowId } });
              } catch (e) {
                console.warn("[MemberOnboardingWizard] family invite email failed", e);
              }
            }
          } catch (e: any) {
            console.warn("[MemberOnboardingWizard] family_add_member error", e);
            failed.push(d.mode === "existing" ? d.memberNo.trim() : `${d.name} ${d.surname}`.trim());
          }
        }
        if (failed.length) {
          toast.error(`Could not add: ${failed.join(", ")}. You can add them from My Account.`);
        }
        queryClient.invalidateQueries({ queryKey: ["my-family"] });
      }

      queryClient.invalidateQueries({ queryKey: ["profile"] });
      queryClient.invalidateQueries({ queryKey: ["my-club"] });
      queryClient.invalidateQueries({ queryKey: ["my-club-member"] });
      queryClient.invalidateQueries({ queryKey: ["club-members"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
      queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
      if (applicationRowId) {
        try {
          await (supabase as any).rpc("save_my_application_progress", { _club_member_id: applicationRowId, _progress: null });
        } catch (e) {
          console.warn("[Wizard] could not clear application progress", e);
        }
      }
      toast.success("Registration complete! Welcome to the club 🎉");
      onComplete();
    } catch (err: any) {
      console.error("[MemberOnboardingWizard] Save error:", err);
      if (/DUPLICATE_MEMBER/.test(err?.message || "")) {
        toast.error("You're already a member of this club with this email address. Please sign in with your existing account or member number instead of applying again — the club admin can help if you're unsure.");
      } else {
        toast.error(err.message || "Failed to save registration");
      }
    } finally {
      setSaving(false);
    }
  };

  // Genuine applications only: remember the step reached + answers on the
  // server so the applicant can resume on any device. Nothing is charged and
  // no category is assigned until the final step is saved.
  const saveProgress = (stepId: string) => {
    if (!applicationRowId || isExistingMember) return;
    const progress = buildApplicationProgress(stepId, {
      name, phone, idNumber, dateOfBirth, gender, address, skillLevel,
      feeCategoryId, playsLeague, leagueSelections: leagueSelections as any,
      rulesAccepted, familyDrafts: familyDrafts as any,
    });
    (supabase as any)
      .rpc("save_my_application_progress", { _club_member_id: applicationRowId, _progress: progress })
      .then(({ error }: any) => { if (error) console.warn("[Wizard] progress save failed", error); });
  };

  // Restore saved answers first, then (once dependent steps such as Family
  // exist) jump to the saved step.
  const [resumeStepId, setResumeStepId] = useState<string | null>(null);
  useEffect(() => {
    const p = pendingResume.current;
    if (!p || resumeApplied || !applicationRowId) return;
    const a = p.answers;
    if (a.name) setName(a.name);
    if (a.phone) setPhone(a.phone);
    if (a.idNumber) setIdNumber(a.idNumber);
    if (a.dateOfBirth) setDateOfBirth(a.dateOfBirth);
    if (a.gender) setGender(a.gender);
    if (a.address) setAddress(a.address);
    if (a.skillLevel) setSkillLevel(a.skillLevel);
    if (a.feeCategoryId) { setFeeCategoryId(a.feeCategoryId); setCategoryAutoSet(true); }
    if (typeof a.playsLeague === "boolean") setPlaysLeague(a.playsLeague);
    if (a.leagueSelections) setLeagueSelections(a.leagueSelections as any);
    if (a.rulesAccepted) setRulesAccepted(true);
    if (Array.isArray(a.familyDrafts)) setFamilyDrafts(a.familyDrafts as any);
    setResumeStepId(p.stepId);
    setResumeApplied(true);
  }, [applicationRowId, resumeApplied]);
  useEffect(() => {
    if (!resumeStepId) return;
    const ids = STEPS.map((s) => s.id);
    if (resumeStepId === "family" && !ids.includes("family") && feeCategories.length === 0) return; // wait for categories → family step
    setStep(resumeStepIndex(ids, ids.includes(resumeStepId) ? resumeStepId : "fees"));
    setResumeStepId(null);
    if (resumeStepId !== "welcome") toast.info("Welcome back — continuing your application where you left off.");
  }, [resumeStepId, STEPS, feeCategories.length]);

  const next = () => {
    if (step === STEPS.length - 1) {
      handleSave();
    } else {
      if (currentStepId === "terms" && termsAccepted) void recordTermsAcceptance();
      const to = Math.min(step + 1, STEPS.length - 1);
      saveProgress(STEPS[to].id);
      setStep(to);
    }
  };

  // The email registration form stores acceptance in the account's metadata.
  // A Google sign-in never sees that form, so write the same two keys the same
  // way — once, and never over an earlier acceptance.
  async function recordTermsAcceptance() {
    if (!user?.id) return;
    const patch = termsPatch(user.user_metadata, new Date().toISOString());
    if (!patch) return;
    const { error } = await supabase.auth.updateUser({ data: patch });
    if (error) console.warn("[MemberOnboardingWizard] terms acceptance record error", error);
  }
  const back = () => setStep((s) => Math.max(s - 1, 0));

  // Each step must open at the top — otherwise long steps (e.g. Skills) appear to open halfway down.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [step]);

  const canProceed = () => {
    if (step === 1) {
      if (name.trim().length < 2) return false;
      // New applicants must give everything the club needs to place them.
      if (!isExistingMember) return !!phone.trim() && !!gender && !!dateOfBirth && detectedAge !== null;
      return true;
    }
    if (step === 2) return categoryLocked || feeCategories.length === 0 || !!feeCategoryId;
    if (currentStepId === "rules") return !rulesRequireAcceptance || rulesAccepted;
    if (currentStepId === "terms") return termsAccepted;
    if (currentStepId === "family") return !familyDraftError(familyPrimaryCat, familyDrafts);
    if (currentStepId === "face") return !!capturedPhoto;
    return true;
  };

  const slideVariants = {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -20 },
  };

  return (
    <>
    {dup.dialog}
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-lg gap-0 p-0 overflow-hidden [&>button]:hidden max-h-[90vh] overflow-y-auto"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <div className="px-6 pt-4 pb-2">
          <div className="flex items-center justify-end mb-2 -mr-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
              onClick={async () => {
                try {
                  await supabase.auth.signOut();
                } catch (e) {
                  console.warn("[MemberOnboardingWizard] signOut error", e);
                }
                window.location.href = "/auth";
              }}
            >
              <LogOut className="w-3.5 h-3.5 mr-1" />
              Log out
            </Button>
          </div>
          <Progress value={progress} className="h-1.5" />
          <div className="flex items-center justify-between mt-1.5">
            <p className="text-[11px] text-muted-foreground">
              {STEPS[step].label}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Step {step + 1} of {STEPS.length}
            </p>
          </div>
        </div>

        <div className="px-6 pb-6 min-h-[320px] flex flex-col">
          <AnimatePresence mode="wait">
            {/* ─── WELCOME ─── */}
            {step === 0 && (
              <motion.div key="welcome" {...slideVariants}
                className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6"
              >
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                  <User className="w-8 h-8 text-primary" />
                </div>
                <DialogHeader className="items-center">
                  <DialogTitle className="text-xl font-heading">Welcome to {club?.name || "the Club"}!</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground max-w-[320px]">
                    Let's complete your membership registration. We'll collect your details, assign your membership, and show you the fees applicable.
                  </DialogDescription>
                </DialogHeader>
              </motion.div>
            )}

            {/* ─── PERSONAL DETAILS ─── */}
            {step === 1 && (
              <motion.div key="personal" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Personal Details</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Your details help us set up your membership correctly.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label htmlFor="onb-name">Full Name <span className="text-destructive">*</span></Label>
                    <Input id="onb-name" value={name} onChange={(e) => setName(toTitleCase(e.target.value))} placeholder="e.g. John Smith" autoFocus />
                  </div>
                  <div>
                    <Label htmlFor="onb-id">SA ID Number</Label>
                    <Input id="onb-id" value={idNumber} onChange={(e) => { setIdNumber(e.target.value.replace(/\D/g, "").slice(0, 13)); setCategoryAutoSet(false); }} placeholder="e.g. 8501015800082" maxLength={13} />
                    <p className="text-[10px] text-muted-foreground mt-0.5">Used to auto-detect age, gender & fee category</p>
                    {detectedAge !== null && idNumber.length >= 6 && (
                      <p className="text-[10px] text-primary mt-0.5">Age detected: {detectedAge} years</p>
                    )}
                  </div>
                  {/* Date of birth: always confirmed by the applicant, pre-filled from the ID number */}
                  {(
                    <div>
                      <Label htmlFor="onb-dob">Date of Birth {!isExistingMember ? <span className="text-destructive">*</span> : ""}</Label>
                      <BirthDateInput
                        id="onb-dob"
                        value={dateOfBirth}
                        onChange={(v) => { dobTyped.current = true; setDateOfBirth(v); setCategoryAutoSet(false); }}
                      />
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {dobFromSaId(idNumber) && !dobTyped.current ? "Filled in from your ID number — please check it is correct" : "Please confirm your date of birth. It is kept private; the club only sees your age."}
                      </p>
                      {detectedAge !== null && dateOfBirth && (
                        <p className="text-[10px] text-primary mt-0.5">Age: {detectedAge} years</p>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Gender Group {!isExistingMember && <span className="text-destructive">*</span>}</Label>
                      <Select value={gender} onValueChange={setGender}>
                        <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Men">Men</SelectItem>
                          <SelectItem value="Ladies">Ladies</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="onb-phone">Phone {!isExistingMember && <span className="text-destructive">*</span>}</Label>
                      <Input id="onb-phone" value={phone} onChange={(e) => setPhone(formatPhoneNumber(e.target.value))} placeholder="+27 82 123 4567" />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="onb-address">Address</Label>
                    <Input id="onb-address" value={address} onChange={(e) => setAddress(toTitleCase(e.target.value))} placeholder="Street, City" />
                  </div>
                  <div>
                    <Label>Skill Level</Label>
                    <Select value={skillLevel} onValueChange={setSkillLevel}>
                      <SelectTrigger><SelectValue placeholder="Select skill level" /></SelectTrigger>
                      <SelectContent>
                        {SKILL_LEVELS.map((s) => (
                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ─── MEMBERSHIP ─── */}
            {step === 2 && (
              <motion.div key="membership" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Membership</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Your membership category and number.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>Member Number{isExistingMember ? "" : ""}</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={memberNumber}
                        onChange={(e) => setMemberNumber(e.target.value.toUpperCase())}
                        readOnly={!isExistingMember}
                        placeholder={isExistingMember ? "Enter your existing member number" : ""}
                        className={!isExistingMember ? "bg-muted font-mono" : "font-mono"}
                      />
                      <Badge variant="outline" className="whitespace-nowrap text-xs">
                        {isExistingMember ? "Existing member" : "Auto-assigned"}
                      </Badge>
                    </div>
                    {isExistingMember && (
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        Your existing membership number — edit if needed.
                      </p>
                    )}
                  </div>

                  {feeCategories.length > 0 ? (
                    <div>
                      <Label>Membership Category <span className="text-destructive">*</span></Label>
                      {categoryLocked && feeCategoryId ? (
                        <div className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2">
                          <span className="text-sm font-medium">
                            {selectedCategory ? `${selectedCategory.name} — ${money(selectedCategory.annual_fee)}/year` : "Category already assigned"}
                          </span>
                          <Badge variant="outline" className="whitespace-nowrap text-xs">Already assigned</Badge>
                        </div>
                      ) : (
                      <Select value={feeCategoryId} onValueChange={(v) => { setFeeCategoryId(v); setCategoryAutoSet(true); }}>
                        <SelectTrigger><SelectValue placeholder="Select your membership category" /></SelectTrigger>
                        <SelectContent className="max-h-[320px]">
                          {[...feeCategories]
                            // Hide the internal seeded "Standard Membership" placeholder;
                            // paying categories first, then free ones (Visitor, Honorary…)
                            .filter((c: any) => !((c.fee_class ?? "club_income") === "standard" && String(c.name ?? "").trim().toLowerCase() === "standard membership"))
                            // Applicants choose only active, paying categories; free ones (Honorary, Committee…) are admin-assigned.
                            .filter((c: any) => c.active !== false && Number(c.annual_fee) > 0)
                            .sort((a, b) => Number(b.annual_fee) - Number(a.annual_fee))
                            .map((cat) => (
                              <SelectItem key={cat.id} value={cat.id}>
                                <div className="flex flex-col">
                                  <span>{cat.name} — {money(cat.annual_fee)}/year{cat.id === suggestedCategory && " ⭐ Suggested"}</span>
                                  {(cat as any).description && <span className="text-[11px] text-muted-foreground whitespace-normal">{(cat as any).description}</span>}
                                </div>
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      )}
                      {!categoryLocked && suggestedCategory && feeCategoryId === suggestedCategory && detectedAge !== null && (
                        <p className="text-[10px] text-primary mt-0.5">
                          ⭐ Auto-suggested based on your age ({detectedAge} years). You may change this if needed.
                        </p>
                      )}
                      {!categoryLocked && feeCategoryAgeWarning(detectedAge, selectedCategory as any) && (
                        <p className="text-[11px] text-destructive mt-0.5" data-testid="fee-category-age-warning">
                          {feeCategoryAgeWarning(detectedAge, selectedCategory as any)}
                        </p>
                      )}
                      {!categoryLocked && selectedCategory && feeBreakdown.length > 0 && (
                        <div className="mt-2 rounded-md border bg-muted/40 p-2 text-[12px] space-y-0.5" data-testid="join-fee-summary">
                          {feeBreakdown.map((f, i) => (
                            <div key={i} className="flex justify-between gap-2">
                              <span>{f.type === "club" ? `Pro rata membership up to ${format(nextRenewalDate(dueMonth, dueDay), "d MMMM yyyy")}` : `Once-off registration fee (${f.label})`}</span>
                              <span className="font-mono">{money(f.amount)}</span>
                            </div>
                          ))}
                          <div className="flex justify-between gap-2 border-t pt-0.5 font-medium">
                            <span>Total</span><span className="font-mono">{money(totalFees)}</span>
                          </div>
                          <p className="text-muted-foreground">Payable once you're signed in to your account.</p>
                        </div>
                      )}
                      {!categoryLocked && renewalInvoiceNote && (
                        <p className="mt-1 text-[12px] text-muted-foreground" data-testid="join-renewal-invoice-note">{renewalInvoiceNote}</p>
                      )}
                      {categoryLocked && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          Your membership category was set up by your club. Contact the club if it needs to change.
                        </p>
                      )}
                      {selectedCategory?.description && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">{selectedCategory.description}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground italic">
                      Your club hasn't set up membership categories yet — you'll be prompted to complete this later.
                    </p>
                  )}

                  <Separator />

                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-sm">I would like to play league</Label>
                      <p className="text-[10px] text-muted-foreground">Your club sees this when it puts its teams together. You are a league player once the club places you in a team.</p>
                    </div>
                    <Switch checked={playsLeague} onCheckedChange={(v) => {
                      setPlaysLeague(v);
                      if (!v) setLeagueSelections({});
                    }} />
                  </div>

                  {playsLeague && (
                    <div className="space-y-2">
                      <p className="text-[10px] text-muted-foreground">
                        Tick the leagues you want to join. Your club is affiliated to:
                      </p>
                      <LeagueParticipationPicker
                        clubId={clubId}
                        value={leagueSelections}
                        onChange={setLeagueSelections}
                        compact
                      />
                    </div>
                  )}

                  <Separator />

                  {skillsEnabled && (
                  <div className="space-y-2">
                    <div>
                      <Label className="text-sm">Skills &amp; Expertise</Label>
                      <p className="text-[10px] text-muted-foreground">
                        Optional — helps the club find the right people when a need comes up. You can skip this and add it later.
                      </p>
                    </div>
                    <SkillsExpertiseFields value={skillsDraft} onChange={setSkillsDraft} compact />
                  </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* ─── CLUB RULES ─── */}
            {currentStepId === "rules" && (
              <motion.div key="rules" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Club Rules &amp; Constitution</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Please read the club rules below before completing your registration.
                  </DialogDescription>
                </DialogHeader>

                <Card className="p-4 max-h-[45vh] overflow-y-auto">
                  <ClubRulesContent rulesText={clubRules?.rules_text} documents={clubRules?.documents} />
                </Card>

                {rulesRequireAcceptance && (
                  <label className="flex items-start gap-2 cursor-pointer">
                    <Checkbox
                      checked={rulesAccepted}
                      onCheckedChange={(v) => setRulesAccepted(v === true)}
                      aria-label="Accept club rules"
                    />
                    <span className="text-[12px] leading-snug text-muted-foreground">
                      {acceptanceStatement} <span className="text-destructive">*</span>
                    </span>
                  </label>
                )}
              </motion.div>
            )}

            {/* ─── TERMS & PRIVACY ─── */}
            {currentStepId === "terms" && (
              <motion.div key="terms" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Terms &amp; Privacy</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Before the club can finish your application, please confirm you agree to our terms.
                  </DialogDescription>
                </DialogHeader>
                <label className="flex items-start gap-2 cursor-pointer">
                  <Checkbox
                    checked={termsAccepted}
                    onCheckedChange={(v) => setTermsAccepted(v === true)}
                    aria-label="Accept Terms and Privacy Policy"
                  />
                  <span className="text-[12px] leading-snug text-muted-foreground">
                    I agree to the{" "}
                    <Link to="/terms" className="underline decoration-muted-foreground/30 hover:decoration-muted-foreground">
                      Terms of Use
                    </Link>{" "}
                    and{" "}
                    <Link to="/privacy" className="underline decoration-muted-foreground/30 hover:decoration-muted-foreground">
                      Privacy Policy
                    </Link>
                    . <span className="text-destructive">*</span>
                  </span>
                </label>
              </motion.div>
            )}

            {/* ─── FEES ─── */}
            {currentStepId === "fees" && (
              <motion.div key="fees" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Fees Summary</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    {isExistingMember
                      ? "You're an existing member — no fees will be charged during onboarding."
                      : "Review your applicable fees. These will be added to your account for payment."}
                  </DialogDescription>
                </DialogHeader>

                {isExistingMember ? (
                  <Card className="p-4 text-center text-sm text-muted-foreground space-y-2">
                    <p className="font-medium text-foreground">No fees applied during registration</p>
                    <p className="text-[11px]">
                      Existing members are not charged during onboarding. Any outstanding club fees will be imported separately by your club admin.
                    </p>
                    <p className="text-[11px]">
                      If you play in a league (e.g. NIL, LS), the applicable league fees may still be payable for the current season — your club admin will confirm and invoice these as part of your normal membership.
                    </p>
                  </Card>
                ) : feeBreakdown.length > 0 ? (
                  <>
                    <Card className="p-4 space-y-3">
                      {feeBreakdown.map((fee, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-[10px]">
                              {fee.type === "club" ? "Club" : fee.type === "association" ? "League" : "National"}
                            </Badge>
                            <span>{fee.label}</span>
                          </div>
                          <span className="font-mono font-medium">{money(fee.amount)}</span>
                        </div>
                      ))}
                      <Separator />
                      <div className="flex items-center justify-between font-semibold">
                        <span>Total Billable</span>
                        <span className="font-mono text-primary">{money(totalFees)}</span>
                      </div>
                      {renewalInvoiceNote && <p className="text-[11px] text-muted-foreground">{renewalInvoiceNote}</p>}
                    </Card>
                    <Card className="p-3 bg-primary/5 border-primary/20 space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">
                        No payment required right now
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        These fees will be added to your member account. Once your club admin approves your membership, an invoice will be emailed to you with payment options (EFT, cash, card or debit order — depending on what your club accepts).
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        You can view your balance and pay at any time from <strong className="text-foreground">My Account</strong>.
                      </p>
                    </Card>
                  </>
                ) : (
                  <Card className="p-4 text-center text-sm text-muted-foreground">
                    No fees configured for this club yet.
                  </Card>
                )}

              </motion.div>
            )}

            {/* ─── FACE ENROLMENT ─── */}
            {currentStepId === "family" && familyPrimaryCat && (
              <motion.div key="family" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">{familyPackageName(familyPrimaryCat)}</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Who else is on your family membership? You can skip this and add them later.
                  </DialogDescription>
                </DialogHeader>
                <FamilyMembersStep
                  primary={familyPrimaryCat}
                  additional={familyAdditionalCat}
                  drafts={familyDrafts}
                  onChange={setFamilyDrafts}
                  money={money}
                />
              </motion.div>
            )}

            {currentStepId === "face" && (
              <motion.div key="face" {...slideVariants} className="flex-1 space-y-4 pt-2">
                <DialogHeader>
                  <DialogTitle className="text-lg font-heading">Face Enrolment</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Your club requires face recognition for court access. Please take a clear photo of your face.
                  </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col items-center gap-3">
                  {cameraError ? (
                    <Card className="p-4 text-center space-y-2">
                      <ScanFace className="w-10 h-10 text-muted-foreground mx-auto" />
                      <p className="text-sm text-destructive">{cameraError}</p>
                      <Button size="sm" variant="outline" onClick={startCamera}>
                        <Camera className="w-4 h-4 mr-1" /> Try Again
                      </Button>
                    </Card>
                  ) : capturedPhoto ? (
                    <div className="space-y-2 text-center">
                      <div className="w-48 h-48 rounded-full overflow-hidden mx-auto border-4 border-primary/20">
                        <img src={capturedPhoto} alt="Your face" className="w-full h-full object-cover" />
                      </div>
                      <p className="text-xs text-muted-foreground">Looking good! ✓</p>
                      <Button size="sm" variant="outline" onClick={retakePhoto}>
                        <Camera className="w-4 h-4 mr-1" /> Retake Photo
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2 text-center">
                      <div className="w-48 h-48 rounded-full overflow-hidden mx-auto border-4 border-primary/20 bg-muted">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <Button size="sm" onClick={capturePhoto} disabled={!cameraStream}>
                        <Camera className="w-4 h-4 mr-1" /> Capture Photo
                      </Button>
                    </div>
                  )}
                  <canvas ref={canvasRef} className="hidden" />
                </div>

                <p className="text-[10px] text-muted-foreground text-center">
                  Your photo is stored securely and used only for court access verification.
                </p>
              </motion.div>
            )}

            {/* ─── DONE ─── */}
            {currentStepId === "done" && (
              <motion.div key="done" {...slideVariants}
                className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6"
              >
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                  <Check className="w-8 h-8 text-primary" />
                </div>
                <DialogHeader className="items-center">
                  <DialogTitle className="text-xl font-heading">Registration Complete!</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground max-w-[340px]">
                    {memberNumber && <span className="block font-mono text-primary mb-2">Member #{memberNumber}</span>}
                    Your membership is set up. Next, head to <strong className="text-foreground">My Account</strong> to settle any outstanding fees (membership and league, if applicable) and finish completing your profile.
                  </DialogDescription>
                </DialogHeader>
                <div className="rounded-md border border-primary/30 bg-primary/5 px-4 py-2 text-xs text-foreground max-w-[340px]">
                  We'll take you straight to <strong>My Account</strong> when you click <strong>Complete Registration</strong>.
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center justify-between mt-auto pt-4">
            {step > 0 ? (
              <Button variant="ghost" size="sm" onClick={back}>
                <ChevronLeft className="w-4 h-4 mr-1" /> Back
              </Button>
            ) : (
              <div />
            )}
            <Button size="sm" onClick={next} disabled={!canProceed() || saving}>
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
              {step === STEPS.length - 1 ? "Complete Registration" : "Next"}
              {step < STEPS.length - 1 && <ChevronRight className="w-4 h-4 ml-1" />}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
