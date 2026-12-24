import { clubRegistrationType } from "@/lib/non-playing-staff";
import { useState, useRef, useEffect } from "react";
import { GoogleSignInButton, GoogleAuthDivider, isGoogleAuthDisabled } from "@/components/GoogleSignInButton";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SEO } from "@/components/SEO";
import { CheckEmailPanel, savePendingVerify, readPendingVerify, clearPendingVerify } from "@/components/auth/CheckEmailPanel";
import { toast } from "sonner";
import { getTenantAwareAuthRedirect } from "@/lib/site";
import { motion } from "framer-motion";
import { Eye, EyeOff, Building2 } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import heroBg from "@/assets/court-bg.jpg";
import { PoweredBySquashHub } from "@/components/PoweredBySquashHub";
import { HCaptcha, HCaptchaHandle, verifyCaptchaToken } from "@/components/HCaptcha";
import { skipPreviewCaptcha } from "@/lib/preview-sign-in-captcha";
import { fromExt } from "@/lib/supabase-ext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LeaguePlayerSignupBanner } from "@/components/LeaguePlayerSignupBanner";
import { BackToHomeLink } from "@/components/BackToHomeLink";
import { useDuplicateGuard } from "@/components/auth/DuplicateAccountGuard";
import { VisitorPassCard } from "@/components/VisitorPassCard";
import { useMembershipAvailability } from "@/hooks/use-membership-availability";
import { MembershipUnavailableNotice } from "@/components/auth/MembershipUnavailableNotice";
import { useMyVisitorPass, useTemporaryOptions, useVisitorPassOptions } from "@/hooks/use-visitor-pass";
import { describePeriod, startDateProblem, todayAtClub, type VisitorPassKind } from "@/lib/visitor-pass";
import { formatApplicationFee } from "@/lib/membership-application-info";
import { MembershipApplicationInfo } from "@/components/auth/MembershipApplicationInfo";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";



export default function ClubAuth() {
  const { signIn, signUp, resetPassword, user } = useAuth();
  const { club, subdomain } = useClubContext();
  const membership = useMembershipAvailability(club?.id);
  /**
   * Visitors are local guests. Players from another club register with their
   * own club and get invited to events, so the home-club field only shows for
   * clubs that explicitly opted back in.
   */
  const askVisitorHomeClub = !!(club as any)?.visitor_home_clubs_enabled;
  const hideGoogleAuth = isGoogleAuthDisabled();
  const [loading, setLoading] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [signupDone, setSignupDoneRaw] = useState<boolean>(() => !!readPendingVerify());
  const [verifyEmail, setVerifyEmail] = useState<string>(() => readPendingVerify()?.email || "");
  const setSignupDone = (done: boolean, email?: string) => {
    if (done && email) {
      savePendingVerify(email, getTenantAwareAuthRedirect("/auth/callback"));
      setVerifyEmail(email);
    }
    if (!done) clearPendingVerify();
    setSignupDoneRaw(done);
  };
  const [showPassword, setShowPassword] = useState(false);
  const captchaRef = useRef<HCaptchaHandle>(null);
  const skipSignInCaptcha = skipPreviewCaptcha(window.location.hostname, "sign-in");

  // Login
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Existing member signup
  const [existingEmail, setExistingEmail] = useState("");
  const [existingPassword, setExistingPassword] = useState("");
  const [existingConfirm, setExistingConfirm] = useState("");
  const [memberNumber, setMemberNumber] = useState("");
  const [existingPhone, setExistingPhone] = useState("");
  const [existingAcceptTerms, setExistingAcceptTerms] = useState(false);
  // Multi-match chooser state
  const [memberChoices, setMemberChoices] = useState<
    Array<{ id: string; masked_name: string; has_number: boolean; has_phone: boolean }>
  >([]);
  const [chosenMemberId, setChosenMemberId] = useState<string>("");
  const [existingStatus, setExistingStatus] = useState<null | "already_linked" | "verification_mismatch" | "not_found">(null);
  const [unlistedName, setUnlistedName] = useState("");
  // Existing member: one-time code sent to the cell number the club has on file
  const [codeStep, setCodeStep] = useState<null | { memberId: string; sentTo: string; channel: string; number: string; phone: string }>(null);
  const [signupCode, setSignupCode] = useState("");

  // League-number signup (CSIR & similar imported-member clubs)
  const [leagueNumber, setLeagueNumber] = useState("");
  const [leagueClubMemberNumber, setLeagueClubMemberNumber] = useState("");
  const [leagueEmail, setLeagueEmail] = useState("");
  const [leaguePhone, setLeaguePhone] = useState("");
  const [leaguePassword, setLeaguePassword] = useState("");
  const [leagueConfirm, setLeagueConfirm] = useState("");
  const [leagueAcceptTerms, setLeagueAcceptTerms] = useState(false);
  const [leagueChoices, setLeagueChoices] = useState<
    Array<{ id: string; masked_name: string; association_name: string }>
  >([]);
  const [chosenLeagueMemberId, setChosenLeagueMemberId] = useState<string>("");

  // New member signup
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirm, setNewConfirm] = useState("");
  const [newAcceptTerms, setNewAcceptTerms] = useState(false);
  const [newMembershipKind, setNewMembershipKind] = useState<"full" | "temporary">("full");
  const [temporaryKind, setTemporaryKind] = useState<VisitorPassKind>("day");
  const [temporaryStartDate, setTemporaryStartDate] = useState(() => todayAtClub());
  const { data: temporaryOptions = [] } = useTemporaryOptions(club?.id);
  useEffect(() => {
    if (temporaryOptions.length > 0 && !temporaryOptions.some((option) => option.kind === temporaryKind)) {
      setTemporaryKind(temporaryOptions[0].kind);
    }
  }, [temporaryOptions, temporaryKind]);
  // "Is this you?" prompt when the club already has a member with this email.
  const [emailMatch, setEmailMatch] = useState<null | { status: "already_linked" | "verification_mismatch"; email: string; phone: string }>(null);
  const [emailConfirmedDifferent, setEmailConfirmedDifferent] = useState<string>("");

  // Platform-wide duplicate-registration safeguard (national people search +
  // phone-verified recovery). Runs before every self-registration path.
  const dup = useDuplicateGuard({
    onUseEmail: (email) => { setLoginEmail(email); setActiveTab("login"); },
    onExistingMember: () => setActiveTab("existing"),
    resetPassword,
  });

  // Visitor form
  const [visitorFirstName, setVisitorFirstName] = useState("");
  const [visitorLastName, setVisitorLastName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [visitorHomeClub, setVisitorHomeClub] = useState("");
  const [visitorHomeClubMode, setVisitorHomeClubMode] = useState<"picker" | "other">("picker");
  const [visitorMemberNumber, setVisitorMemberNumber] = useState("");
  const [visitorEmail, setVisitorEmail] = useState("");
  const [visitorPassword, setVisitorPassword] = useState("");
  const [visitorCategory, setVisitorCategory] = useState("Men");
  const [visitorDone, setVisitorDone] = useState(false);
  // Set once the visitor membership exists, so they can buy their pass straight away.
  const [visitorMemberId, setVisitorMemberId] = useState<string | null>(null);
  // Pass step of visitor registration: when the club offers passes, choosing one
  // is part of signing up — the visitor cannot continue without one.
  const { data: visitorPassOptions = [] } = useVisitorPassOptions(visitorDone ? club?.id : undefined);
  const { data: visitorPass } = useMyVisitorPass(visitorDone ? (visitorMemberId ?? undefined) : undefined);
  const visitorPassOffered = visitorPassOptions.some((o) => o.active);
  const visitorPassChosen =
    !!visitorPass && ["pending_payment", "pending_approval", "active"].includes(visitorPass.status);

  // Pre-flight gate for the Visitor tab:
  //   null   → show the two-question intro (are you a SquashHub user? / NSA member?)
  //   "ok"   → show the visitor registration form
  //   "nsa"  → show the "please register via /league first" message
  const [visitorGate, setVisitorGate] = useState<null | "ok" | "nsa">(null);

  // Reset
  const [resetEmail, setResetEmail] = useState("");

  // Home club selection (for association registrations)
  const [homeClubId, setHomeClubId] = useState<string>("");

  // Controlled tab state — login is the default view; the other "tabs"
  // are reached via links underneath the sign-in form (per UX redesign).
  const intent = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("intent") : null;
  const initialTab: "login" | "existing" | "new" | "visitor" | "staff" =
    intent === "staff"
      ? "staff"
      : intent === "visitor"
      ? "visitor"
      : intent === "apply"
        ? "new"
        : intent === "existing"
          ? "existing"
          : "login";
  const [activeTab, setActiveTab] = useState<"login" | "existing" | "new" | "visitor" | "staff">(initialTab);

  // Storage key for pending Google-visitor completion (survives OAuth round-trip).
  const pendingVisitorKey = `sh.pending_visitor_registration.${club?.id || "unknown"}`;
  // A pending visitor payload is only honoured for a short window after the
  // Google OAuth round-trip. Anything older is a stale abandoned attempt and
  // must NOT keep pushing the user back into the Visitor tab (that was
  // trapping brand-new users into visitor registrations by mistake).
  const PENDING_VISITOR_TTL_MS = 30 * 60 * 1000; // 30 minutes
  const readFreshPendingVisitor = (key: string): any | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const savedAt = Number(parsed?.saved_at || 0);
      if (!savedAt || Date.now() - savedAt > PENDING_VISITOR_TTL_MS) {
        localStorage.removeItem(key);
        return null;
      }
      return parsed;
    } catch {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
      return null;
    }
  };

  // Purge any stale pending-visitor payloads on mount so an abandoned attempt
  // from a previous session doesn't silently redirect the user back into the
  // Visitor tab (root cause of "signs me up as a visitor by accident").
  useEffect(() => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("sh.pending_visitor_registration."))
        .forEach((k) => { readFreshPendingVisitor(k); });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If user just returned from Google OAuth and had a pending visitor payload
  // for THIS club, prefill/complete their visitor registration now.
  useEffect(() => {
    if (!user || !club?.id) return;
    const payload = readFreshPendingVisitor(pendingVisitorKey);
    if (!payload || payload.club_id !== club.id) return;

    // Prefill visitor form from Google identity + any details captured pre-OAuth.
    const meta: any = (user as any).user_metadata || {};
    const fullName = String(meta.full_name || meta.name || "").trim();
    const [gFirst, ...gRest] = fullName ? fullName.split(/\s+/) : [];
    const gLast = gRest.join(" ");
    setVisitorFirstName((prev) => prev || payload.first_name || gFirst || "");
    setVisitorLastName((prev) => prev || payload.last_name || gLast || "");
    setVisitorEmail((prev) => prev || user.email || "");
    if (payload.phone) setVisitorPhone((prev) => prev || payload.phone);
    if (payload.home_club_name) { setVisitorHomeClub(payload.home_club_name); setVisitorHomeClubMode("picker"); }
    if (payload.member_number) setVisitorMemberNumber((prev) => prev || payload.member_number);
    if (payload.category) setVisitorCategory(payload.category);
    setActiveTab("visitor");

    const hasAll = payload.first_name && payload.last_name;
    if (!hasAll) return; // user must complete the form manually
    (async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke("register-visitor-user", {
          body: { ...payload, password: "" },
        });
        if (error || (data as any)?.error) {
          toast.error((data as any)?.error || error?.message || "Failed to finish visitor registration");
        } else {
          setVisitorFirstName(payload.first_name || "");
          setVisitorMemberId(((data as any)?.club_member_id as string) || null);
          setVisitorDone(true);
          toast.success("Welcome! You're signed in as a visitor.");
        }
      } catch (err: any) {
        toast.error(err?.message || "Failed to finish visitor registration");
      } finally {
        localStorage.removeItem(pendingVisitorKey);
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, club?.id]);

  // Redirect if already logged in — unless a Google-visitor completion is
  // pending, OR the caller explicitly asked us to stay so the user can
  // register as a visitor (Dashboard redirect for foreign-club members).
  const hasPendingVisitor = !!(club?.id && typeof window !== "undefined" && readFreshPendingVisitor(pendingVisitorKey));
  const visitorIntent =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("intent") === "visitor";
  if (user && !hasPendingVisitor && !visitorDone && !visitorIntent) return <Navigate to="/" replace />;


  const clubName = club?.name || "Club";

  // Friendly handler for "User already registered" errors during signup.
  // Switches the user to the Sign In tab with the email pre-filled and
  // shows an action toast offering a password reset.
  const handleSignupError = (error: { message?: string } | null | undefined, attemptedEmail: string) => {
    const msg = error?.message || "";
    const looksRegistered =
      /already\s+registered|already\s+exists|user\s+already|duplicate|already\s+been\s+registered/i.test(msg);
    if (looksRegistered) {
      const emailLower = attemptedEmail.trim().toLowerCase();
      setLoginEmail(emailLower);
      setActiveTab("login");
      toast.info("This email is already registered", {
        description: "Sign in with your existing password to finish your registration.",
        duration: 8000,
        action: {
          label: "Forgot password",
          onClick: async () => {
            const { error: resetErr } = await resetPassword(emailLower);
            if (resetErr) toast.error(resetErr.message);
            else toast.success("Password reset email sent");
          },
        },
      });
      return;
    }
    toast.error(msg || "Sign-up failed");
  };
  const isAssociation = (club as any)?.tenant_type === "association";
  // NSA-specific messaging (league player CTA, NSF-number prompts) may only be
  // shown on clubs actually affiliated with the NSA.
  const isNsaClub = !!(club as any)?.nsa_club_id;
  // NSC-specific: hide the member/league number field on existing-member signup
  // so members only need email + cell phone (numbers are issued by the club).
  const hideMemberNumberField = (subdomain || "").toLowerCase() === "nsc";
  // HSC onboards all members through the "new member" flow to capture full details.
  const hideExistingMembershipLink = (subdomain || "").toLowerCase() === "hsc";
  // CSIR-specific: members were imported with their NSA league number only.
  // They register using League Number + Email + Phone + Password — no email verification.
  const useLeagueNumberSignup = (subdomain || "").toLowerCase() === "csir";

  // Fetch only clubs affiliated with this association for the home-club picker
  const { data: pickerClubs } = useQuery({
    queryKey: ["association-picker-clubs", club?.id],
    enabled: isAssociation && !!club?.id,
    queryFn: async () => {
      // Clubs come from the national structure (single source of truth).
      const { data, error } = await (supabase as any).rpc("association_structure_clubs", { _tenant_id: club!.id });
      if (error) throw error;
      const list = (data || [])
        .map((r: any) => ({ id: r.club_id, name: r.name, subdomain: r.subdomain, tenant_type: r.tenant_type }))
        .filter((c: any) => c && c.tenant_type !== "association")
        .sort((a: any, b: any) => (a.name || "").localeCompare(b.name || ""));
      return list as Array<{ id: string; name: string; subdomain: string | null }>;
    },
    staleTime: 60_000,
  });

  // Home-club options for the visitor sign-up dropdown.
  // Sources: (1) curated `club_visitor_home_clubs` rows the admin maintains,
  // (2) names already in use by existing visitors at THIS club (backward compat).
  const { data: allClubsForVisitorPicker } = useQuery({
    queryKey: ["visitor-home-clubs-picker", club?.id, askVisitorHomeClub],
    enabled: !!club?.id && askVisitorHomeClub,
    queryFn: async () => {
      const [curatedRes, visitorsRes, memberVisitorsRes] = await Promise.all([
        fromExt("club_visitor_home_clubs").select("name").is("club_id", null),
        fromExt("club_visitors").select("home_club_name").eq("club_id", club!.id),
        fromExt("club_members").select("home_club_name").eq("club_id", club!.id).eq("role", "visitor"),
      ]);
      const map = new Map<string, string>();
      const push = (n: any) => {
        const v = (n || "").toString().trim();
        if (!v) return;
        const lk = v.toLowerCase();
        if (lk === "no club" || lk === "club visitor" || lk === "visitor") return;
        if (!map.has(lk)) map.set(lk, v);
      };
      for (const r of (curatedRes.data || []) as any[]) push(r.name);
      for (const r of (visitorsRes.data || []) as any[]) push(r.home_club_name);
      for (const r of (memberVisitorsRes.data || []) as any[]) push(r.home_club_name);
      return Array.from(map.values()).sort((a, b) => a.localeCompare(b)).map((name) => ({ id: name, name }));
    },
    staleTime: 60_000,
  });




  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Captcha is best-effort on sign-in: existing members must never be
      // locked out if reCAPTCHA fails to load or errors on a given domain.
      if (!skipSignInCaptcha && captchaRef.current) {
        try {
          const token = await captchaRef.current.execute();
          if (token) await verifyCaptchaToken(token);
        } catch {
          console.warn("[auth] captcha unavailable, continuing sign-in");
        }
      }
      const { error } = await signIn(loginEmail.trim(), loginPassword);
      if (error) toast.error(error.message);
    } catch {
      toast.error("Sign in failed. Please try again.");
    }
    setLoading(false);
  };


  const handleExistingMemberSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = existingEmail.trim();
    const memberNum = memberNumber.trim();
    const phone = existingPhone.trim();

    if (!email) {
      toast.error("Please enter your email");
      return;
    }
    if (!memberNum && !phone) {
      toast.error(
        hideMemberNumberField
          ? "Please enter your cell phone number"
          : "Please enter your member/league number OR your cell phone number"
      );
      return;
    }
    if (existingPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (existingPassword !== existingConfirm) {
      toast.error("Passwords do not match");
      return;
    }
    if (!existingAcceptTerms) {
      toast.error("Please accept the Terms of Use and Privacy Policy");
      return;
    }
    if (!club?.id) {
      toast.error("Club context not loaded yet — please refresh");
      return;
    }
    if (isAssociation && !homeClubId) {
      toast.error("Please select your home club");
      return;
    }

    setLoading(true);

    // 1) Look up unclaimed shell rows that match (email) AND (number OR phone)
    let matchedMemberId = chosenMemberId || "";
    let matchedNumber = memberNum;
    if (!matchedMemberId) {
      const { data: matches, error: lookupErr } = await (supabase as any).rpc(
        "lookup_existing_member_for_signup",
        {
          _club_id: club.id,
          _email: email,
          _number: memberNum || null,
          _phone: phone || null,
        }
      );
      if (lookupErr) {
        toast.error(lookupErr.message || "Member lookup failed");
        setLoading(false);
        return;
      }
      const rows = (matches || []) as Array<{
        id: string;
        masked_name: string;
        has_number: boolean;
        has_phone: boolean;
      }>;
      if (rows.length === 0) {
        // Explain why: already has a login, wrong number/phone, or truly unknown.
        const { data: status } = await (supabase as any).rpc("existing_member_signup_status", {
          _club_id: club.id,
          _email: email,
        });
        const s = (status as string) || "not_found";
        setExistingStatus(s as typeof existingStatus);
        if (s === "already_linked") {
          setLoginEmail(email);
          setResetEmail(email);
        } else if (s === "verification_mismatch") {
          toast.error(
            hideMemberNumberField
              ? "That email is on the club's list, but the cell phone number doesn't match what the club has on file."
              : "That email is on the club's list, but the member/league number or cell phone doesn't match what the club has on file."
          );
        } else {
          toast.error("We couldn't find a club member with that email. Please check it or contact your club admin.");
        }
        setLoading(false);
        return;
      }
      setExistingStatus(null);
      if (rows.length > 1) {
        // Show chooser inline; user picks then re-submits
        setMemberChoices(rows);
        toast.message("Multiple members match — please pick which one is you", { duration: 4000 });
        setLoading(false);
        return;
      }
      matchedMemberId = rows[0].id;
    }

    // Captcha after we know we have a real match
    try {
      if (captchaRef.current) {
        const token = await captchaRef.current.execute();
        const valid = await verifyCaptchaToken(token);
        if (!valid) { toast.error("Captcha verification failed"); setLoading(false); return; }
      }
    } catch { toast.error("Captcha verification failed"); setLoading(false); return; }

    // Clubs: prove ownership with a code sent to the saved cell number. The server decides whether
    // that is possible; when it is not (no saved number, shared email) the confirmation email is used.
    if (!isAssociation) {
      const sent = await requestSignupCode(matchedMemberId, matchedNumber, phone);
      if (sent !== "email") { setLoading(false); return; }
    }
    await registerExistingByEmail(matchedNumber, phone);
    setLoading(false);
  };

  const requestSignupCode = async (memberId: string, number: string, phone: string): Promise<"code" | "stop" | "email"> => {
    try {
      const { data, error } = await supabase.functions.invoke("existing-member-code", {
        body: { action: "send", club_id: club?.id, email: existingEmail.trim(), number: number || null, phone: phone || null, member_id: memberId || null },
      });
      if (error) return "email";
      if (data?.mode === "code") {
        setSignupCode("");
        setCodeStep({ memberId: data.member_id, sentTo: data.sent_to, channel: data.channel, number, phone });
        return "code";
      }
      if (data?.mode === "too_many") {
        toast.error("Too many codes were requested. Please wait an hour, or use the email confirmation link instead.");
        return "stop";
      }
      return "email";
    } catch {
      return "email";
    }
  };

  const handleVerifySignupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeStep || !club?.id) return;
    if (!/^[0-9]{6}$/.test(signupCode)) { toast.error("Enter the 6-digit code"); return; }
    const email = existingEmail.trim();
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("existing-member-code", {
        body: {
          action: "verify", club_id: club.id, email, number: codeStep.number || null, phone: codeStep.phone || null,
          member_id: codeStep.memberId, code: signupCode, password: existingPassword, accept_terms: true,
        },
      });
      const mode = error ? "error" : data?.mode;
      if (mode === "created") {
        const { error: signInError } = await signIn(email, existingPassword);
        if (signInError) {
          setCodeStep(null);
          setLoginEmail(email);
          setActiveTab("login");
          toast.success("You're registered. Please sign in with your email and password.");
        } else {
          toast.success("You're registered. Welcome!");
        }
      } else if (mode === "wrong") {
        setSignupCode("");
        toast.error(`That code is not correct. ${data.tries_left} ${data.tries_left === 1 ? "try" : "tries"} left.`);
      } else if (mode === "expired" || mode === "locked") {
        setSignupCode("");
        toast.error(mode === "locked" ? "Too many wrong tries. Please send a new code." : "That code has expired. Please send a new code.");
      } else if (mode === "exists") {
        setCodeStep(null);
        setExistingStatus("already_linked");
      } else if (mode === "password") {
        setCodeStep(null);
        toast.error(data.error || "Please choose a different password.");
      } else if (mode === "email") {
        setCodeStep(null);
        await registerExistingByEmail(codeStep.number, codeStep.phone);
      } else {
        toast.error("We couldn't finish your registration. Please try again.");
      }
    } catch {
      toast.error("We couldn't finish your registration. Please try again.");
    }
    setLoading(false);
  };

  const registerExistingByEmail = async (matchedNumber: string, phone: string) => {
    const email = existingEmail.trim();
    const nowIso = new Date().toISOString();
    const homeClub = pickerClubs?.find((c) => c.id === homeClubId);
    // Use whatever identifier the user supplied as the "name slug" passed to signUp
    // (the member-claim flow at AuthCallback links by email + this hint).
    const identifierHint = matchedNumber || phone || "existing-member";
    const { error } = await signUp(
      email,
      existingPassword,
      identifierHint,
      phone || undefined,
      { termsAcceptedAt: nowIso, privacyAcceptedAt: nowIso },
      club ? {
        clubName: club.name,
        subdomain: subdomain || "",
        registrationType: isAssociation ? "association_member" : "club_member",
        ...(isAssociation && homeClub ? { homeClubId: homeClub.id, homeClubName: homeClub.name, homeClubSubdomain: homeClub.subdomain } : {}),
      } : undefined
    );
    if (error) {
      handleSignupError(error, email);
    } else {
      setSignupDone(true, email);
    }
  };

  // Clubs without an agreement/trial: an existing member who is not on the
  // club's list may still register; the club must confirm them (no fees).
  const handleUnlistedExistingSignup = async () => {
    const email = existingEmail.trim();
    const phone = existingPhone.trim();
    const fullName = unlistedName.trim();
    if (!club?.id) return;
    if (!fullName || !fullName.includes(" ")) { toast.error("Please enter your full name and surname"); return; }
    if (!email) { toast.error("Please enter your email"); return; }
    if (!phone) { toast.error("Please enter your cell phone number"); return; }
    if (existingPassword.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (existingPassword !== existingConfirm) { toast.error("Passwords do not match"); return; }
    if (!existingAcceptTerms) { toast.error("Please accept the Terms of Use and Privacy Policy"); return; }
    setLoading(true);
    try {
      if (captchaRef.current) {
        const token = await captchaRef.current.execute();
        const valid = await verifyCaptchaToken(token);
        if (!valid) { toast.error("Captcha verification failed"); setLoading(false); return; }
      }
    } catch { toast.error("Captcha verification failed"); setLoading(false); return; }
    const nowIso = new Date().toISOString();
    const { error } = await signUp(
      email, existingPassword, fullName, phone,
      { termsAcceptedAt: nowIso, privacyAcceptedAt: nowIso },
      { clubName: club.name, subdomain: subdomain || "", registrationType: "club_member", joinKind: "existing_unlisted" },
    );
    if (error) handleSignupError(error, email);
    else setSignupDone(true, email);
    setLoading(false);
  };

  // CSIR-style: League Number + Email + Phone + Password.
  // The league number is the lookup key against an imported club_members row.
  // Email is required for the auth account but NOT verified — user is signed in immediately.
  const handleLeagueNumberSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const number = leagueNumber.trim().toUpperCase();
    const email = leagueEmail.trim().toLowerCase();
    const phone = leaguePhone.trim();
    const clubMemberNo = leagueClubMemberNumber.trim();

    if (!number) { toast.error("Please enter your league number (e.g. NSF1234)"); return; }
    if (!clubMemberNo) { toast.error("Please enter your club membership number"); return; }
    if (!email) { toast.error("Please enter your email address"); return; }
    if (!phone) { toast.error("Please enter your cell phone number"); return; }
    if (phone.includes("@") || /[a-zA-Z]/.test(phone)) {
      toast.error("Cell phone number should contain only digits — please re-check the Phone field");
      return;
    }
    if (!/^\+?[\d\s\-()]{7,20}$/.test(phone)) {
      toast.error("Please enter a valid cell phone number (digits only)");
      return;
    }
    if (leaguePassword.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (leaguePassword !== leagueConfirm) { toast.error("Passwords do not match"); return; }
    if (!leagueAcceptTerms) { toast.error("Please accept the Terms of Use and Privacy Policy"); return; }
    if (!club?.id) { toast.error("Club not loaded — please refresh"); return; }
    // Claims an existing record, so only another existing LOGIN is a duplicate.
    if (!(await dup.guard({ phone, claimedOnly: true }))) return;

    setLoading(true);

    // 1) Look up the imported member by league number
    let matchedMemberId = chosenLeagueMemberId;
    if (!matchedMemberId) {
      const { data: matches, error: lookupErr } = await (supabase as any).rpc(
        "lookup_member_by_league_number",
        { _club_id: club.id, _league_number: number }
      );
      if (lookupErr) {
        toast.error(lookupErr.message || "Lookup failed");
        setLoading(false);
        return;
      }
      const rows = (matches || []) as Array<{ id: string | null; masked_name: string; association_name: string }>;
      if (rows.length === 0) {
        toast.error("No member found with that league number. Please contact your club admin.");
        setLoading(false);
        return;
      }
      if (rows.length > 1) {
        setLeagueChoices(rows as any);
        toast.message("Multiple members match — please pick which one is you", { duration: 4000 });
        setLoading(false);
        return;
      }
      // id may be null when matched from the imported league roster (no club_member yet)
      matchedMemberId = rows[0].id;
    }

    // 2) Captcha
    try {
      if (captchaRef.current) {
        const token = await captchaRef.current.execute();
        const valid = await verifyCaptchaToken(token);
        if (!valid) { toast.error("Captcha verification failed"); setLoading(false); return; }
      }
    } catch { toast.error("Captcha verification failed"); setLoading(false); return; }

    // 3) Sign up (auto-confirm is on, so session is created immediately)
    const nowIso = new Date().toISOString();
    const { error: signUpErr } = await signUp(
      email,
      leaguePassword,
      number, // identifier hint
      phone,
      { termsAcceptedAt: nowIso, privacyAcceptedAt: nowIso },
      club ? {
        clubName: club.name,
        subdomain: subdomain || "",
        registrationType: "club_member",
      } : undefined
    );
    if (signUpErr) {
      handleSignupError(signUpErr, email);
      setLoading(false);
      return;
    }

    // 4) Sign in (auto-confirm means the account is ready; signUp may already create a session,
    // but we sign in explicitly to be sure auth.uid() is available for the claim RPC).
    const { error: signInErr } = await signIn(email, leaguePassword);
    if (signInErr) {
      toast.error(signInErr.message);
      setLoading(false);
      return;
    }

    // 5) Claim the imported member row by league number (auto-creates if only in platform roster)
    const { error: claimErr } = await (supabase as any).rpc(
      "claim_member_by_league_number",
      {
        _club_member_id: matchedMemberId ?? null,
        _league_number: number,
        _email: email,
        _phone: phone,
        _club_id: club.id,
        _club_member_number: leagueClubMemberNumber.trim() || null,
      }
    );
    if (claimErr) {
      const claimMessage = claimErr.message || "";
      const isAlreadyLinkedRace = claimMessage.includes("No unlinked member matches that league number");

      if (isAlreadyLinkedRace) {
        const { data: authData } = await supabase.auth.getUser();
        const authUserId = authData.user?.id;

        if (authUserId) {
          let linkedMember: { id: string } | null = null;

          if (matchedMemberId) {
            const { data } = await fromExt("club_members")
              .select("id")
              .eq("id", matchedMemberId)
              .eq("club_id", club.id)
              .eq("user_id", authUserId)
              .maybeSingle();
            linkedMember = (data as { id: string } | null) ?? null;
          }

          if (!linkedMember) {
            const { data } = await fromExt("club_members")
              .select("id")
              .eq("club_id", club.id)
              .eq("user_id", authUserId)
              .maybeSingle();
            linkedMember = (data as { id: string } | null) ?? null;
          }

          if (linkedMember) {
            const { data: affiliation } = await fromExt("member_association_affiliations")
              .select("association_id")
              .eq("club_member_id", linkedMember.id)
              .eq("active", true)
              .ilike("league_association_number", number)
              .maybeSingle();

            const memberPatch: Record<string, string | boolean | null> = {
              email,
              phone,
              plays_league: true,
            };

            if (leagueClubMemberNumber.trim()) {
              memberPatch.club_member_number = leagueClubMemberNumber.trim();
            }

            if (affiliation?.association_id) {
              memberPatch.enable_league_association_id = affiliation.association_id;
            }

            const { error: repairErr } = await fromExt("club_members")
              .update(memberPatch)
              .eq("id", linkedMember.id);

            if (!repairErr) {
              toast.success("Welcome! Complete your profile to get started.");
              setLoading(false);
              return;
            }
          }
        }
      }

      console.warn("[CSIR signup] claim failed:", claimErr);
      toast.error(claimMessage || "Could not link your member record");
      setLoading(false);
      return;
    }

    toast.success("Welcome! Complete your profile to get started.");
    setLoading(false);
    // AuthProvider's onAuthStateChange will redirect via <Navigate to="/" /> at top of component.
  };

  const handleNewMemberSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab !== "staff" && !membership.allowed) {
      toast.error("New membership applications are unavailable here. Please contact the club directly.");
      return;
    }
    const name = newName.trim();
    const email = newEmail.trim();
    const phone = newPhone.trim();

    if (!name || name.length < 2) {
      toast.error("Please enter your full name (at least 2 characters)");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (newPassword !== newConfirm) {
      toast.error("Passwords do not match");
      return;
    }
    if (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) {
      toast.error("Please enter a valid phone number");
      return;
    }
    if (!newAcceptTerms) {
      toast.error("Please accept the Terms of Use and Privacy Policy");
      return;
    }
    const isTemporaryApplication = activeTab !== "staff" && !isAssociation && newMembershipKind === "temporary";
    if (isTemporaryApplication) {
      if (!temporaryOptions.some((option) => option.kind === temporaryKind)) {
        toast.error("Choose an available temporary membership period");
        return;
      }
      const problem = startDateProblem(temporaryStartDate);
      if (problem) {
        toast.error(problem);
        return;
      }
    }
    // Same-email guard: if this club already has a member with this email,
    // ask "Is this you?" before creating anything, so people sign in / claim
    // their existing record instead of becoming a duplicate member.
    if (club?.id && email && emailConfirmedDifferent !== email.toLowerCase()) {
      try {
        const { data: s } = await (supabase as any).rpc("existing_member_signup_status", {
          _club_id: club.id,
          _email: email,
        });
        if (s === "already_linked" || s === "verification_mismatch") {
          setEmailMatch({ status: s, email, phone });
          return;
        }
      } catch {
        // fail open — the backend also refuses to create a duplicate row
      }
    }

    try {
      if (captchaRef.current) {
        const token = await captchaRef.current.execute();
        const valid = await verifyCaptchaToken(token);
        if (!valid) { toast.error("Captcha verification failed"); return; }
      }
    } catch { toast.error("Captcha verification failed"); return; }
    if (isAssociation && !homeClubId) {
      toast.error("Please select your home club");
      return;
    }
    // Duplicate-player guard. The club roster already holds imported players
    // (federation/SportyHQ data) and people forget which email they signed up
    // with, so match on email, phone and first+last name, then ask the person
    // to confirm they are not already on the roster.
    if (!(await dup.guard({ name, phone }))) return;

    setLoading(true);
    const nowIso = new Date().toISOString();
    const homeClub = pickerClubs?.find((c) => c.id === homeClubId);
    const { error } = await signUp(
      email,
      newPassword,
      name,
      phone || undefined,
      { termsAcceptedAt: nowIso, privacyAcceptedAt: nowIso },
      club ? {
        clubName: club.name,
        subdomain: subdomain || "",
        registrationType: clubRegistrationType(activeTab, isAssociation, newMembershipKind),
        ...(isTemporaryApplication ? { temporaryPeriodKind: temporaryKind, temporaryStartDate } : {}),
        ...(isAssociation && homeClub ? { homeClubId: homeClub.id, homeClubName: homeClub.name, homeClubSubdomain: homeClub.subdomain } : {}),
      } : undefined
    );
    if (error) {
      handleSignupError(error, email);
    } else {
      setSignupDone(true, email);
    }
    setLoading(false);
  };

  const handleVisitorRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstName = visitorFirstName.trim();
    const lastName = visitorLastName.trim();
    const phone = visitorPhone.trim();
    const homeClub = visitorHomeClub.trim();
    const memNum = visitorMemberNumber.trim();
    const visEmail = (user?.email || visitorEmail).trim().toLowerCase();
    const visPass = visitorPassword;
    const googleMode = !!user; // already authed via Google

    if (!firstName || firstName.length < 2) { toast.error("Please enter your first name"); return; }
    if (!lastName || lastName.length < 2) { toast.error("Please enter your last name"); return; }
    if (!visEmail || !visEmail.includes("@")) { toast.error("Please enter a valid email"); return; }
    if (!googleMode && visPass.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (askVisitorHomeClub && (!homeClub || homeClub.length < 2)) { toast.error("Please enter your home club name"); return; }
    if (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) { toast.error("Please enter a valid phone number"); return; }
    if (!club?.id) { toast.error("Club not found"); return; }
    if (!(await dup.guard({ name: `${firstName} ${lastName}`, phone }))) return;

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("register-visitor-user", {
        body: {
          club_id: club.id,
          first_name: firstName,
          last_name: lastName,
          email: visEmail,
          password: googleMode ? "" : visPass,
          phone: phone || null,
          home_club_name: askVisitorHomeClub ? homeClub : "Visitor",
          member_number: memNum || null,
          category: visitorCategory,
        },
      });
      if (error || (data as any)?.error) {
        toast.error((data as any)?.error || error?.message || "Failed to register visitor");
        setLoading(false);
        return;
      }
      localStorage.removeItem(pendingVisitorKey);
      setVisitorMemberId(((data as any)?.club_member_id as string) || null);

      if (googleMode) {
        toast.success("Welcome! You're signed in as a visitor.");
        setVisitorDone(true);
      } else {
        const { error: signInErr } = await signIn(visEmail, visPass);
        if (signInErr) {
          toast.error("Registered, but sign-in failed: " + signInErr.message);
          setLoading(false);
          return;
        }
        toast.success("Welcome! You're signed in.");
        setVisitorDone(true);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to register visitor");
    }
    setLoading(false);
  };

  const handleVisitorGoogle = async () => {
    if (!club?.id) { toast.error("Club not found"); return; }
    // Require the essentials BEFORE the OAuth round-trip so we never end up
    // with a signed-in user who never finished registration (invisible visitor).
    const firstName = visitorFirstName.trim();
    const lastName = visitorLastName.trim();
    const homeClub = visitorHomeClub.trim();
    const phone = visitorPhone.trim();
    if (!firstName) { toast.error("Please enter your first name before continuing with Google"); return; }
    if (!lastName) { toast.error("Please enter your last name before continuing with Google"); return; }
    if (askVisitorHomeClub && !homeClub) { toast.error("Please select your home club before continuing with Google"); return; }
    if (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) { toast.error("Please enter a valid phone number"); return; }
    if (!(await dup.guard({ name: `${firstName} ${lastName}`, phone }))) return;

    // Persist details across the Google OAuth round-trip so we can auto-create
    // the visitor row as soon as the user returns from Google.
    const payload = {
      club_id: club.id,
      first_name: firstName,
      last_name: lastName,
      phone: phone || null,
      home_club_name: askVisitorHomeClub ? homeClub : "Visitor",
      member_number: visitorMemberNumber.trim() || null,
      category: visitorCategory,
      saved_at: Date.now(),
    };
    localStorage.setItem(pendingVisitorKey, JSON.stringify(payload));



    setLoading(true);
    try {
      // Safeguard: force a local sign-out first so a stale session on a shared
      // browser (e.g. another member left themselves signed in) can't silently
      // attach this visitor registration to the wrong account. Combined with
      // Google's `prompt: "select_account"` the user always picks the intended
      // Google identity before the visitor row is created.
      try {
        await supabase.auth.signOut({ scope: "local" });
        Object.keys(localStorage)
          .filter((k) => k.startsWith("sb-") && k.endsWith("-auth-token"))
          .forEach((k) => localStorage.removeItem(k));
      } catch { /* ignore */ }

      const { getClubSubdomain } = await import("@/lib/subdomain");
      const { getTenantAwareAuthRedirect } = await import("@/lib/site");
      const sub = getClubSubdomain();
      const callback = new URL(getTenantAwareAuthRedirect("/auth/callback"));
      if (sub && !callback.searchParams.has("tenant")) callback.searchParams.set("tenant", sub);
      if (sub) callback.searchParams.set("club", sub);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString(), queryParams: { prompt: "select_account" } },
      });
      if (error) {
        localStorage.removeItem(pendingVisitorKey);
        toast.error(error.message || "Google sign-in failed");
        setLoading(false);
      }
      // Browser is redirecting to Google.
    } catch (err: any) {
      localStorage.removeItem(pendingVisitorKey);
      toast.error(err?.message || "Google sign-in failed");
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await resetPassword(resetEmail.trim());
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Password reset link sent to your email");
      setShowReset(false);
    }
    setLoading(false);
  };

  const TermsCheckbox = ({
    checked,
    onCheckedChange,
  }: {
    checked: boolean;
    onCheckedChange: (v: boolean) => void;
  }) => (
    <div className="flex items-start gap-2 pt-1">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        aria-label="Accept Terms and Privacy Policy"
      />
      <p className="text-[10px] text-muted-foreground leading-snug">
        I agree to the{" "}
        <Link to="/terms" className="underline decoration-muted-foreground/30 hover:decoration-muted-foreground">
          Terms of Use
        </Link>{" "}
        and{" "}
        <Link to="/privacy" className="underline decoration-muted-foreground/30 hover:decoration-muted-foreground">
          Privacy Policy
        </Link>.
      </p>
    </div>
  );

  if (showReset) {
    return (
      <div className="min-h-screen relative flex items-center justify-center px-4">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${heroBg})` }} />
        <div className="absolute inset-0" style={{ backgroundColor: "rgba(11, 31, 80, 0.3)" }} />
        <BackToHomeLink />
        <SEO title={`Reset Password | ${clubName}`} description="Reset your password." path="/auth" noIndex />
        <motion.div className="w-full max-w-sm relative z-10" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold font-heading">Reset Password</h1>
            <p className="text-sm text-muted-foreground mt-1">Enter your email to receive a reset link</p>
          </div>
          <Card className="p-6">
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <Label htmlFor="reset-email">Email</Label>
                <Input id="reset-email" type="email" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Sending..." : "Send Reset Link"}
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setShowReset(false)}>
                Back to login
              </Button>
            </form>
          </Card>
          <PoweredBySquashHub />
        </motion.div>
      </div>
    );
  }

  if (codeStep && !signupDone) {
    return (
      <div className="min-h-screen relative flex items-center justify-center px-4">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${heroBg})` }} />
        <div className="absolute inset-0" style={{ backgroundColor: "rgba(11, 31, 80, 0.3)" }} />
        <BackToHomeLink />
        <SEO title={`Enter your code | ${clubName}`} description="Finish registering." path="/auth" noIndex />
        <motion.div className="w-full max-w-sm relative z-10" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6" data-testid="signup-code-panel">
            <h1 className="text-lg font-semibold mb-1">Enter your code</h1>
            <p className="text-[13px] text-muted-foreground mb-4">
              We sent a 6-digit code by {codeStep.channel === "whatsapp" ? "WhatsApp" : "SMS"} to the cell number {clubName} has on file for you ({codeStep.sentTo}). No confirmation email is needed.
            </p>
            <form onSubmit={handleVerifySignupCode} className="space-y-3">
              <div>
                <Label htmlFor="signup-code">6-digit code</Label>
                <Input
                  id="signup-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  placeholder="123456"
                  className="text-center text-lg tracking-[0.4em]"
                  value={signupCode}
                  onChange={(e) => setSignupCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading || signupCode.length !== 6}>
                {loading ? "Checking..." : "Finish registration"}
              </Button>
            </form>
            <div className="mt-4 space-y-2">
              <Button
                type="button" variant="outline" className="w-full" disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  const r = await requestSignupCode(codeStep.memberId, codeStep.number, codeStep.phone);
                  if (r === "code") toast.success("A new code is on its way.");
                  else if (r === "email") toast.error("We couldn't send a new code. You can use the email confirmation link instead.");
                  setLoading(false);
                }}
              >
                Send a new code
              </Button>
              <Button
                type="button" variant="ghost" className="w-full h-auto whitespace-normal" disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  const step = codeStep;
                  setCodeStep(null);
                  await registerExistingByEmail(step.number, step.phone);
                  setLoading(false);
                }}
              >
                Email me a confirmation link instead
              </Button>
              <Button type="button" variant="ghost" className="w-full" disabled={loading} onClick={() => setCodeStep(null)}>
                Back
              </Button>
            </div>
          </Card>
          <PoweredBySquashHub />
        </motion.div>
      </div>
    );
  }

  if (signupDone) {
    return (
      <div className="min-h-screen relative flex items-center justify-center px-4">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${heroBg})` }} />
        <div className="absolute inset-0" style={{ backgroundColor: "rgba(11, 31, 80, 0.3)" }} />
        <BackToHomeLink />
        <SEO title={`Registration Complete | ${clubName}`} description="Account created." path="/auth" noIndex />
        <motion.div className="w-full max-w-sm relative z-10" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6">
            <CheckEmailPanel
              email={verifyEmail}
              redirect={getTenantAwareAuthRedirect("/auth/callback")}
              onSignIn={() => { setSignupDone(false); setActiveTab("login"); setLoginEmail(verifyEmail); }}
              onChangeEmail={() => {
                setSignupDone(false);
                setExistingEmail(""); setExistingPassword("");
                setNewEmail(""); setNewPassword(""); setNewConfirm("");
              }}
              changeEmailHint="Using a different address only changes your login email — your existing club membership and history are kept, never duplicated. It must match the email your club has on file (or ask your club admin to update it)."
            />
          </Card>
          <PoweredBySquashHub />
        </motion.div>
      </div>
    );
  }

  if (visitorDone) {
    return (
      <div className="min-h-screen relative flex items-center justify-center px-4">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${heroBg})` }} />
        <div className="absolute inset-0" style={{ backgroundColor: "rgba(11, 31, 80, 0.3)" }} />
        <BackToHomeLink />
        <SEO title={`Visitor Registered | ${clubName}`} description="Visitor registered." path="/auth" noIndex />
        <motion.div className="w-full max-w-sm relative z-10" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
              <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-lg font-bold font-heading">Welcome, {visitorFirstName || "Visitor"}! 🏸</h2>
            <p className="text-sm text-muted-foreground">
              You're signed in as a visitor at <span className="font-medium text-foreground">{clubName}</span>. You can now be selected for tournaments and league matches.
            </p>
            {club?.id && visitorMemberId && (
              <div className="text-left">
                <p className="text-xs text-muted-foreground mb-2">
                  {visitorPassOffered
                    ? `Last step: choose your visitor pass below to finish registering. Your access starts once it's paid${(club as any)?.visitor_pass_requires_approval ? " and approved by the club" : ""}.`
                    : `To book courts yourself, choose a visitor pass below. Your access starts once it's paid${(club as any)?.visitor_pass_requires_approval ? " and approved by the club" : ""}.`}
                </p>
                <VisitorPassCard
                  clubId={club.id}
                  clubMemberId={visitorMemberId}
                  requiresApproval={!!(club as any)?.visitor_pass_requires_approval}
                />
              </div>
            )}
            {visitorPassOffered && !visitorPassChosen && (
              <p className="text-[11px] text-destructive">
                Please choose a Day, 3-day or Monthly pass above to complete your registration.
              </p>
            )}
            <Button
              className="w-full"
              disabled={visitorPassOffered && !visitorPassChosen}
              onClick={() => { window.location.href = "/"; }}
            >
              {visitorPassOffered && !visitorPassChosen ? "Choose a pass to continue" : `Continue to ${clubName}`}
            </Button>

          </Card>
          <PoweredBySquashHub />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${heroBg})` }} />
      <div className="absolute inset-0" style={{ backgroundColor: "rgba(11, 31, 80, 0.3)" }} />
      <BackToHomeLink />
      <SEO
        title={`Sign In | ${clubName}`}
        description={`Sign in or register for ${clubName} on SquashHub.`}
        path="/auth"
        noIndex
      />
      <motion.div className="w-full max-w-sm relative z-10" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        {/* Club Header */}
        <div className="text-center mb-6">
          {club?.logo_url ? (
            <img src={club.logo_url} alt={`${clubName} logo`} className="w-16 h-16 object-contain mx-auto rounded-md mb-3" />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-primary flex items-center justify-center mx-auto mb-3">
              <Building2 className="w-7 h-7 text-primary-foreground" />
            </div>
          )}
          <h1 className="text-2xl font-bold font-heading">{clubName}</h1>
          <p className="text-xs text-primary font-mono mt-0.5">{subdomain}.squashhub.co.za</p>
        </div>

        {/* NSA league player free-signup CTA — NSA-affiliated clubs only */}
        {isNsaClub && (
          <div className="mb-4">
            <LeaguePlayerSignupBanner
              clubSubdomain={subdomain || null}
              clubName={clubName}
              signupUrl={`${typeof window !== "undefined" ? window.location.origin : ""}/league${subdomain ? `?club=${encodeURIComponent(subdomain)}` : ""}`}
            />
          </div>
        )}

        {(() => {
          const isAssociation = (club as any)?.tenant_type === "association";

          // Direct registration on an association tenant is no longer supported.
          // Members join via their home club (one identity, multi-tenant).
          if (isAssociation) {
            return (
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} defaultValue="login">
                <TabsList className="w-full mb-4">
                  <TabsTrigger value="login" className="flex-1">Sign In</TabsTrigger>
                  <TabsTrigger value="info" className="flex-1">How to join</TabsTrigger>
                </TabsList>

                <TabsContent value="login">
                  <Card className="p-6">
                    <div className="space-y-4 mb-4">
                      {!hideGoogleAuth ? (
                        <>
                          <GoogleSignInButton />
                          <GoogleAuthDivider />
                        </>
                      ) : (
                        <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground leading-relaxed">
                          Local development auth is set to email/password only. Use the form below to sign in for this club.
                        </div>
                      )}
                    </div>
                    <form onSubmit={handleLogin} className="space-y-4">
                      <div>
                        <Label htmlFor="login-email-assoc">Email</Label>
                        <Input id="login-email-assoc" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required />
                      </div>
                      <div>
                        <Label htmlFor="login-password-assoc">Password</Label>
                        <div className="relative">
                          <Input
                            id="login-password-assoc"
                            type={showPassword ? "text" : "password"}
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                      {skipSignInCaptcha ? (
                        <p className="text-xs text-muted-foreground">Preview only: CAPTCHA is temporarily skipped for sign-in. Your email and password are still required.</p>
                      ) : <HCaptcha ref={captchaRef} />}
                      <Button type="submit" className="w-full" disabled={loading}>
                        {loading ? "Signing in..." : "Sign In"}
                      </Button>
                      <Button type="button" variant="link" className="w-full text-sm" onClick={() => setShowReset(true)}>
                        Forgot password?
                      </Button>
                    </form>
                  </Card>
                </TabsContent>

                <TabsContent value="info">
                  <Card className="p-6 space-y-3">
                    <h3 className="text-sm font-semibold">Joining {clubName}</h3>
                    <p className="text-sm text-muted-foreground">
                      To play in {clubName} fixtures you must register through your <strong>home club</strong> first. Once registered there, you can opt in to {clubName} from your dashboard.
                    </p>
                    <ol className="text-sm text-muted-foreground space-y-1.5 list-decimal pl-5">
                      <li>Sign in or register at your home club's SquashHub site.</li>
                      <li>On your dashboard, click <strong>"Join {clubName}"</strong>.</li>
                      <li>The {clubName} admin will allocate your league number and annual fee.</li>
                    </ol>
                    <p className="text-xs text-muted-foreground pt-2 border-t">
                      Don't see a "Join {clubName}" button? Ask your club admin to affiliate the club with {clubName} first.
                    </p>
                  </Card>
                </TabsContent>
              </Tabs>
            );
          }

          return (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} defaultValue="login">
          {/* Hidden TabsList — navigation now happens via links under each form
              (see UX redesign: Sign In primary, then "Existing member" / "New member" /
              "Visitor" links underneath, mirroring the members app pattern). */}
          <TabsList className="sr-only">
            <TabsTrigger value="login">Log In</TabsTrigger>
            <TabsTrigger value="existing">Existing Member</TabsTrigger>
            {membership.allowed && <TabsTrigger value="new">New Member</TabsTrigger>}
            <TabsTrigger value="visitor">Visitor</TabsTrigger>
            <TabsTrigger value="staff">Staff & service provider</TabsTrigger>
          </TabsList>

          {/* ─── LOG IN ─── */}
          <TabsContent value="login">
            <Card className="p-6">
              <div className="space-y-4 mb-4">
                {!hideGoogleAuth ? (
                  <>
                    <GoogleSignInButton />
                    <GoogleAuthDivider />
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground leading-relaxed">
                    Local development auth is set to email/password only. Use the form below to sign in for this club.
                  </div>
                )}
              </div>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <Label htmlFor="login-email">Email</Label>
                  <Input id="login-email" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {skipSignInCaptcha ? (
                  <p className="text-xs text-muted-foreground">Preview only: CAPTCHA is temporarily skipped for sign-in. Your email and password are still required.</p>
                ) : <HCaptcha ref={captchaRef} />}
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Signing in..." : "Sign In"}
                </Button>
                <Button type="button" variant="link" className="w-full text-sm" onClick={() => setShowReset(true)}>
                  Forgot password?
                </Button>

                {/* Registration links — kept inside the Sign In card so they're
                    legible against the card background, not the court image. */}
                <div className="pt-3 mt-1 border-t border-border/60 space-y-1.5 text-center">
                  {!hideExistingMembershipLink && (
                    <p className="text-xs">
                      <span className="text-muted-foreground">Already a member without a login? </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("existing")}
                        className="text-primary font-medium hover:underline"
                      >
                        Register existing membership
                      </button>
                    </p>
                  )}
                  {membership.allowed ? <p className="text-xs">
                    <span className="text-muted-foreground">Not a member yet? </span>
                    <Button variant="link" className="h-auto p-0 text-xs"
                      type="button"
                      onClick={() => setActiveTab("new")}
                    >
                      Sign up as a new member
                    </Button>
                  </p> : <MembershipUnavailableNotice club={club} pending={membership.pending} failed={membership.failed} />}
                  <p className="text-xs">
                    <span className="text-muted-foreground">Work at the club? </span>
                    <Button variant="link" className="h-auto p-0 text-xs" type="button" onClick={() => setActiveTab("staff")}>Register as staff & service provider</Button>
                  </p>
                  <div className="pt-2 text-[11px] text-muted-foreground">
                    Visiting?{" "}
                    <button
                      type="button"
                      onClick={() => setActiveTab("visitor")}
                      className="text-primary font-medium hover:underline"
                    >
                      Sign up as a visitor →
                    </button>
                  </div>
                </div>
              </form>
            </Card>
          </TabsContent>

          {/* ─── EXISTING MEMBER ─── */}
          <TabsContent value="existing">
            <Card className="p-6">
              {useLeagueNumberSignup ? (
                <>
                  <p className="text-xs text-muted-foreground mb-4">
                    Already an NSA-registered member of {clubName}? Enter your <strong>League Number</strong> (e.g. NSF1234) and your <strong>Club Membership Number</strong>. Your email and cell phone will be saved to your profile, and your NSA league participation will be enabled automatically.
                  </p>
                  <form onSubmit={handleLeagueNumberSignup} className="space-y-3">
                    <div>
                      <Label htmlFor="league-number">League Number (NSA) <span className="text-destructive">*</span></Label>
                      <Input
                        id="league-number"
                        type="text"
                        placeholder="e.g. NSF1234"
                        value={leagueNumber}
                        onChange={(e) => { setLeagueNumber(e.target.value); setLeagueChoices([]); setChosenLeagueMemberId(""); }}
                        required
                        maxLength={20}
                        autoCapitalize="characters"
                      />
                    </div>

                    <div>
                      <Label htmlFor="league-club-member-no">Club Membership Number <span className="text-destructive">*</span></Label>
                      <Input
                        id="league-club-member-no"
                        type="text"
                        placeholder="Your club membership number"
                        value={leagueClubMemberNumber}
                        onChange={(e) => setLeagueClubMemberNumber(e.target.value)}
                        required
                        maxLength={32}
                      />
                    </div>

                    {leagueChoices.length > 1 && (
                      <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
                        <p className="text-xs font-medium">We found multiple matches — pick which one is you:</p>
                        <div className="space-y-1">
                          {leagueChoices.map((m, i) => (
                            <label
                              key={m.id ?? `idx-${i}`}
                              className="flex items-center gap-2 text-sm cursor-pointer rounded px-2 py-1 hover:bg-background"
                            >
                              <input
                                type="radio"
                                name="league-choice"
                                value={m.id ?? ""}
                                checked={chosenLeagueMemberId === (m.id ?? "")}
                                onChange={() => setChosenLeagueMemberId(m.id ?? "")}
                              />
                              <span>{m.masked_name}</span>
                              <span className="text-[10px] text-muted-foreground">· {m.association_name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <Label htmlFor="league-email">Email <span className="text-destructive">*</span></Label>
                      <Input
                        id="league-email"
                        type="email"
                        placeholder="your@email.com"
                        value={leagueEmail}
                        onChange={(e) => setLeagueEmail(e.target.value)}
                        required
                        maxLength={255}
                      />
                    </div>
                    <div>
                      <Label htmlFor="league-phone">Cell Phone Number <span className="text-destructive">*</span></Label>
                      <Input
                        id="league-phone"
                        type="tel"
                        placeholder="e.g. 082 123 4567"
                        value={leaguePhone}
                        onChange={(e) => setLeaguePhone(e.target.value)}
                        required
                        maxLength={20}
                      />
                    </div>
                    <div>
                      <Label htmlFor="league-password">Create Password <span className="text-destructive">*</span></Label>
                      <div className="relative">
                        <Input
                          id="league-password"
                          type={showPassword ? "text" : "password"}
                          placeholder="Min 6 characters"
                          value={leaguePassword}
                          onChange={(e) => setLeaguePassword(e.target.value)}
                          required
                          minLength={6}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="league-confirm">Confirm Password <span className="text-destructive">*</span></Label>
                      <Input
                        id="league-confirm"
                        type="password"
                        placeholder="Re-enter password"
                        value={leagueConfirm}
                        onChange={(e) => setLeagueConfirm(e.target.value)}
                        required
                        minLength={6}
                      />
                    </div>
                    <TermsCheckbox checked={leagueAcceptTerms} onCheckedChange={setLeagueAcceptTerms} />
                    <HCaptcha ref={captchaRef} />
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={loading || (leagueChoices.length > 1 && !chosenLeagueMemberId)}
                    >
                      {loading
                        ? "Registering..."
                        : leagueChoices.length > 1 && !chosenLeagueMemberId
                          ? "Pick which member is you"
                          : "Register"}
                    </Button>
                  </form>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground mb-4">
                    {isAssociation
                      ? <>Already registered with {clubName}? Enter your <strong>email</strong> plus your <strong>League Number</strong> (e.g. NSF1234) <em>or</em> the <strong>cell phone number</strong> on file, then select your home club.</>
                      : hideMemberNumberField
                        ? <>Already a member of {clubName}? Enter your <strong>email</strong> and the <strong>cell phone number</strong> the club has on file. Your member number will be issued by the club.</>
                        : <>Already a member of {clubName}? Enter your <strong>email</strong> plus your <strong>Member/League Number</strong> <em>or</em> the <strong>cell phone number</strong> the club has on file.</>}
                  </p>
                  {!hideGoogleAuth && !isAssociation && (
                    <div className="mb-4 space-y-2">
                      <GoogleSignInButton label="Register or sign in with Google" showHint />
                      <GoogleAuthDivider text="or register with email and password" />
                    </div>
                  )}
                  {existingStatus === "already_linked" && (
                    <div role="status" data-testid="existing-account-panel" className="mb-4 rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
                      <p className="text-[13px] font-semibold">This email is already linked to a SquashHub account.</p>
                      <p className="text-[12px] text-muted-foreground">You don't need to register again — sign in to your existing account.</p>
                      {!hideGoogleAuth && <GoogleSignInButton label="Sign in with Google" showHint={false} />}
                      <div className="flex gap-2">
                        <Button type="button" className="flex-1" onClick={() => { setLoginEmail(existingEmail.trim()); setActiveTab("login"); }}>Sign in</Button>
                        <Button type="button" variant="outline" className="flex-1" onClick={() => { setResetEmail(existingEmail.trim()); setShowReset(true); }}>Reset password</Button>
                      </div>
                    </div>
                  )}
                  {existingStatus === "not_found" && !membership.allowed && !isAssociation && (
                    <div role="status" data-testid="unlisted-existing-panel" className="mb-4 rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
                      <p className="text-[13px] font-semibold">Not on {clubName}'s list yet?</p>
                      <p className="text-[12px] text-muted-foreground">If you're already a member of {clubName}, enter your full name and complete the email, cell phone and password below. The club will confirm your membership. No joining fees are charged.</p>
                      <Label htmlFor="unlisted-name">Full name and surname <span className="text-destructive">*</span></Label>
                      <Input id="unlisted-name" value={unlistedName} onChange={(e) => setUnlistedName(e.target.value)} maxLength={100} placeholder="e.g. Jan van der Merwe" />
                      <Button type="button" className="w-full" disabled={loading} onClick={handleUnlistedExistingSignup}>Register as an existing member</Button>
                    </div>
                  )}
                  <form onSubmit={handleExistingMemberSignup} className="space-y-3">
                    <div>
                      <Label htmlFor="existing-email">Email <span className="text-destructive">*</span></Label>
                      <Input
                        id="existing-email"
                        type="email"
                        placeholder="your@email.com"
                        value={existingEmail}
                        onChange={(e) => { setExistingEmail(e.target.value); setMemberChoices([]); setChosenMemberId(""); }}
                        required
                        maxLength={255}
                      />
                    </div>
                    {hideMemberNumberField ? (
                      <div>
                        <Label htmlFor="existing-phone">Cell Phone Number <span className="text-destructive">*</span></Label>
                        <Input
                          id="existing-phone"
                          type="tel"
                          placeholder="e.g. 082 123 4567"
                          value={existingPhone}
                          onChange={(e) => { setExistingPhone(e.target.value); setMemberChoices([]); setChosenMemberId(""); }}
                          maxLength={20}
                          required
                        />
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          Use the same cell phone number the club has on file for you.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-md border border-dashed border-input p-3 space-y-3 bg-muted/30">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          Provide at least one of the following so we can find you:
                        </p>
                        <div>
                          <Label htmlFor="existing-member-number">Member Number or League Number</Label>
                          <Input
                            id="existing-member-number"
                            type="text"
                            placeholder="e.g. WSC001 or NSF1404"
                            value={memberNumber}
                            onChange={(e) => { setMemberNumber(e.target.value); setMemberChoices([]); setChosenMemberId(""); }}
                            maxLength={20}
                          />
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            League player? Include your league prefix (e.g. <span className="font-medium text-foreground">NSF1404</span>, <span className="font-medium text-foreground">NSA231</span>, <span className="font-medium text-foreground">SSA45</span>) — not just the digits.
                          </p>
                        </div>
                        <div>
                          <Label htmlFor="existing-phone">Cell Phone Number</Label>
                          <Input
                            id="existing-phone"
                            type="tel"
                            placeholder="+27 82 123 4567"
                            value={existingPhone}
                            onChange={(e) => { setExistingPhone(e.target.value); setMemberChoices([]); setChosenMemberId(""); }}
                            maxLength={20}
                          />
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            Use this if your club hasn't given you a number yet.
                          </p>
                        </div>
                      </div>
                    )}

                    {memberChoices.length > 1 && (
                      <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
                        <p className="text-xs font-medium">We found multiple matches — pick which one is you:</p>
                        <div className="space-y-1">
                          {memberChoices.map((m) => (
                            <label
                              key={m.id}
                              className="flex items-center gap-2 text-sm cursor-pointer rounded px-2 py-1 hover:bg-background"
                            >
                              <input
                                type="radio"
                                name="member-choice"
                                value={m.id}
                                checked={chosenMemberId === m.id}
                                onChange={() => setChosenMemberId(m.id)}
                              />
                              <span>{m.masked_name}</span>
                              <span className="text-[10px] text-muted-foreground">
                                {m.has_number ? "· number ✓" : ""} {m.has_phone ? "· phone ✓" : ""}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {isAssociation && (
                      <HomeClubField
                        value={homeClubId}
                        onChange={setHomeClubId}
                        clubs={pickerClubs || []}
                      />
                    )}
                    <div>
                      <Label htmlFor="existing-password">Create Password <span className="text-destructive">*</span></Label>
                      <div className="relative">
                        <Input
                          id="existing-password"
                          type={showPassword ? "text" : "password"}
                          placeholder="Min 6 characters"
                          value={existingPassword}
                          onChange={(e) => setExistingPassword(e.target.value)}
                          required
                          minLength={6}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="existing-confirm">Confirm Password <span className="text-destructive">*</span></Label>
                      <Input
                        id="existing-confirm"
                        type="password"
                        placeholder="Re-enter password"
                        value={existingConfirm}
                        onChange={(e) => setExistingConfirm(e.target.value)}
                        required
                        minLength={6}
                      />
                    </div>
                    <TermsCheckbox checked={existingAcceptTerms} onCheckedChange={setExistingAcceptTerms} />
                    <HCaptcha ref={captchaRef} />
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={loading || (memberChoices.length > 1 && !chosenMemberId)}
                    >
                      {loading
                        ? "Registering..."
                        : memberChoices.length > 1 && !chosenMemberId
                          ? "Pick which member is you"
                          : "Register"}
                    </Button>
                  </form>
                </>
              )}
            </Card>
            <div className="mt-3 text-center">
              <button type="button" onClick={() => setActiveTab("login")} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                ← Back to Sign in
              </button>
            </div>
          </TabsContent>

          {/* ─── NEW MEMBER ─── */}
          <TabsContent value={activeTab === "staff" ? "staff" : "new"}>
            {activeTab !== "staff" && !membership.allowed ? <Card className="p-6"><MembershipUnavailableNotice club={club} pending={membership.pending} failed={membership.failed} /></Card> : <Card className="p-6">
              {activeTab !== "staff" && isNsaClub && newMembershipKind !== "temporary" && (
                <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                  <p className="font-semibold text-foreground">Already an NSA league player?</p>
                  <p className="text-muted-foreground mt-0.5">
                    Don't sign up here — claim your existing league profile for free so your
                    NSA number, team and results are linked.
                  </p>
                  <Link
                    to={`/league${subdomain ? `?club=${encodeURIComponent(subdomain)}` : ""}`}
                    className="mt-2 inline-flex items-center font-semibold text-amber-600 hover:underline"
                  >
                    Register as an NSA league player →
                  </Link>
                </div>
              )}
              <p className="text-xs text-muted-foreground mb-4">
                {activeTab === "staff"
                  ? <>Register as a Staff & service provider at {clubName}. This is not playing membership. Confirm your email, then wait for the club to approve your access and assign work permissions.</>
                  : isAssociation
                  ? <>New to {clubName}? Create an account and select your home club below.</>
                  : newMembershipKind === "temporary"
                    ? <>Apply for a temporary playing period at {clubName}. The club approves it first, then you pay before booking.</>
                    : <>New to {clubName}? Create an account and complete your profile.</>}
              </p>

              {activeTab !== "staff" && !isAssociation && temporaryOptions.length > 0 && (
                <fieldset className="mb-4 rounded-lg border border-border bg-muted/30 p-3">
                  <legend className="px-1 text-xs font-semibold">What are you applying for?</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(["full", "temporary"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={newMembershipKind === kind}
                        onClick={() => setNewMembershipKind(kind)}
                        className={`rounded-md border px-2 py-2 text-xs font-medium transition-colors ${newMembershipKind === kind ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground hover:bg-muted"}`}
                      >
                        {kind === "full" ? "Full membership" : "Temporary membership"}
                      </button>
                    ))}
                  </div>

                  {newMembershipKind === "temporary" && (
                    <div className="mt-3 space-y-3 border-t border-border pt-3">
                      <div>
                        <Label>Temporary period <span className="text-destructive">*</span></Label>
                        <div className="mt-1 space-y-1.5">
                          {temporaryOptions.map((option) => (
                            <label key={option.kind} className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-xs">
                              <span className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="temporary-period"
                                  value={option.kind}
                                  checked={temporaryKind === option.kind}
                                  onChange={() => setTemporaryKind(option.kind)}
                                />
                                <span className="font-medium">{option.name}</span>
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums">{formatApplicationFee(option.amount, "temporary")}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <div>
                        <Label htmlFor="temporary-start-date">Start date <span className="text-destructive">*</span></Label>
                        <Input
                          id="temporary-start-date"
                          type="date"
                          min={todayAtClub()}
                          value={temporaryStartDate}
                          onChange={(event) => setTemporaryStartDate(event.target.value)}
                          required={newMembershipKind === "temporary"}
                        />
                        {!startDateProblem(temporaryStartDate) && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Requested playing dates: <span className="font-medium text-foreground">{describePeriod(temporaryKind, temporaryStartDate)}</span>.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </fieldset>
              )}

              {activeTab !== "staff" && !isAssociation && (
                <div className="mb-4">
                  <MembershipApplicationInfo clubId={club?.id} clubName={clubName} temporaryOptions={temporaryOptions} />
                </div>
              )}

              {activeTab !== "staff" && !hideGoogleAuth && !isAssociation && newMembershipKind !== "temporary" && (
                <div className="mb-4 space-y-2">
                  <GoogleSignInButton label="Register with Google" showHint />
                  <GoogleAuthDivider text="or register with email and password" />
                </div>
              )}

              <form id="club-new-member-form" onSubmit={handleNewMemberSignup} className="space-y-3">
                <div>
                  <Label htmlFor="new-name">Full Name <span className="text-destructive">*</span></Label>
                  <Input
                    id="new-name"
                    type="text"
                    placeholder="John Smith"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                    maxLength={100}
                  />
                </div>
                <div>
                  <Label htmlFor="new-email">Email <span className="text-destructive">*</span></Label>
                  <Input
                    id="new-email"
                    type="email"
                    placeholder="your@email.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    required
                    maxLength={255}
                  />
                </div>
                <div>
                  <Label htmlFor="new-phone">Phone Number</Label>
                  <Input
                    id="new-phone"
                    type="tel"
                    placeholder="+27 82 123 4567"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    maxLength={20}
                  />
                </div>
                {isAssociation && (
                  <HomeClubField
                    value={homeClubId}
                    onChange={setHomeClubId}
                    clubs={pickerClubs || []}
                  />
                )}
                <div>
                  <Label htmlFor="new-password">Create Password <span className="text-destructive">*</span></Label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Min 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <Label htmlFor="new-confirm">Confirm Password <span className="text-destructive">*</span></Label>
                  <Input
                    id="new-confirm"
                    type="password"
                    placeholder="Re-enter password"
                    value={newConfirm}
                    onChange={(e) => setNewConfirm(e.target.value)}
                    required
                    minLength={6}
                  />
                </div>
                <TermsCheckbox checked={newAcceptTerms} onCheckedChange={setNewAcceptTerms} />
                <HCaptcha ref={captchaRef} />
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating account..." : newMembershipKind === "temporary" && activeTab !== "staff" ? "Apply for temporary membership" : "Register"}
                </Button>
              </form>
            </Card>}
            <div className="mt-3 text-center">
              <button type="button" onClick={() => setActiveTab("login")} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                ← Back to Sign in
              </button>
            </div>
          </TabsContent>

          {/* ─── VISITOR ─── */}
          <TabsContent value="visitor">
            <Card className="p-6">
              {!user && isNsaClub && visitorGate !== "ok" && (
                visitorGate === "nsa" ? (
                  <div className="space-y-4">
                    <h3 className="text-base font-bold font-heading">Register via the NSA league page first</h3>
                    <p className="text-sm text-muted-foreground">
                      Since you have an NSA / NSF number and aren't on SquashHub yet, please first
                      sign up on the league page — this links your existing NSA roster spot to your
                      new SquashHub account. Once done, come back here and register as a visitor at{" "}
                      <span className="font-medium text-foreground">{clubName}</span>.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Link
                        to={`/league${subdomain ? `?club=${encodeURIComponent(subdomain)}` : ""}`}
                        className="inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90"
                      >
                        Go to NSA league sign-up →
                      </Link>
                      <Button variant="outline" type="button" onClick={() => setVisitorGate(null)}>
                        Back
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <h3 className="text-base font-bold font-heading">Before you register as a visitor</h3>
                    <div className="space-y-2">
                      <p className="text-sm font-medium">
                        Are you already registered on SquashHub with another club?
                      </p>
                      <div className="flex gap-2">
                        <Button type="button" variant="outline" className="flex-1" onClick={() => setVisitorGate("ok")}>
                          Yes — continue
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="flex-1"
                          onClick={() => {
                            // No SquashHub account yet — ask about NSA next.
                            const isNsa = window.confirm(
                              "Are you affiliated with the NSA (do you have an NSF number)?\n\nOK = Yes, I have an NSF number\nCancel = No, I don't"
                            );
                            setVisitorGate(isNsa ? "nsa" : "ok");
                          }}
                        >
                          No — I'm new
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        If you have an NSF number, we'll link your existing NSA roster spot to your
                        new SquashHub account before registering you as a visitor here.
                      </p>
                    </div>
                  </div>
                )
              )}

              {(user || !isNsaClub || visitorGate === "ok") && (
              <>
              <p className="text-xs text-muted-foreground mb-4">
                Visiting {clubName} for a tournament or league? Fill in your details below and create a visitor account with your email and a password.
              </p>


              {user && (
                <div className="mb-4 rounded-md border border-primary/40 bg-primary/5 p-3 space-y-1">
                  <p className="text-sm font-semibold">
                    👋 Welcome as a visitor to {clubName}
                    {(visitorFirstName || (user.user_metadata as any)?.full_name || "").toString().trim()
                      ? `, ${(visitorFirstName || String((user.user_metadata as any)?.full_name || "").split(/\s+/)[0]).trim()}!`
                      : "!"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Signed in as <span className="font-medium">{user.email}</span>. Please finish your visitor details below and click <span className="font-medium">Register</span>.
                  </p>
                </div>
              )}


              <form onSubmit={handleVisitorRegister} className="space-y-3 mt-3">
                <div>
                  <Label htmlFor="visitor-first-name">First Name <span className="text-destructive">*</span></Label>
                  <Input
                    id="visitor-first-name"
                    type="text"
                    placeholder="John"
                    value={visitorFirstName}
                    onChange={(e) => setVisitorFirstName(e.target.value)}
                    required
                    maxLength={50}
                  />
                </div>
                <div>
                  <Label htmlFor="visitor-last-name">Last Name <span className="text-destructive">*</span></Label>
                  <Input
                    id="visitor-last-name"
                    type="text"
                    placeholder="Smith"
                    value={visitorLastName}
                    onChange={(e) => setVisitorLastName(e.target.value)}
                    required
                    maxLength={50}
                  />
                </div>
                <div>
                  <Label htmlFor="visitor-email">Email <span className="text-destructive">*</span></Label>
                  <Input
                    id="visitor-email"
                    type="email"
                    placeholder="john@example.com"
                    value={user?.email || visitorEmail}
                    onChange={(e) => setVisitorEmail(e.target.value)}
                    required
                    disabled={!!user}
                    maxLength={255}
                  />
                </div>
                {!user && (
                  <div>
                    <Label htmlFor="visitor-password">Password <span className="text-destructive">*</span></Label>
                    <div className="relative">
                      <Input
                        id="visitor-password"
                        type={showPassword ? "text" : "password"}
                        placeholder="At least 6 characters"
                        value={visitorPassword}
                        onChange={(e) => setVisitorPassword(e.target.value)}
                        required
                        minLength={6}
                        maxLength={72}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      You'll use this to sign in and manage your tournament entries.
                    </p>
                  </div>
                )}
                <div>
                  <Label htmlFor="visitor-category">Category <span className="text-destructive">*</span></Label>
                  <select
                    id="visitor-category"
                    value={visitorCategory}
                    onChange={(e) => setVisitorCategory(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <option value="Men">Men</option>
                    <option value="Ladies">Ladies</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="visitor-phone">Phone Number</Label>
                  <Input
                    id="visitor-phone"
                    type="tel"
                    placeholder="+27 82 123 4567"
                    value={visitorPhone}
                    onChange={(e) => setVisitorPhone(e.target.value)}
                    maxLength={20}
                  />
                </div>
                {askVisitorHomeClub && (
                <div>
                  <Label htmlFor="visitor-home-club">Home Club <span className="text-destructive">*</span></Label>
                  <Select
                    value={visitorHomeClubMode === "other" ? "__other__" : (visitorHomeClub || "")}
                    onValueChange={(v) => {
                      if (v === "__other__") {
                        setVisitorHomeClubMode("other");
                        setVisitorHomeClub("");
                      } else {
                        setVisitorHomeClubMode("picker");
                        setVisitorHomeClub(v);
                      }
                    }}
                  >
                    <SelectTrigger id="visitor-home-club">
                      <SelectValue placeholder="Select your home club" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {(allClubsForVisitorPicker || []).map((c) => (
                        <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                      ))}
                      <SelectItem value="No club">No club (independent)</SelectItem>
                      <SelectItem value="__other__">Other (type in)</SelectItem>
                    </SelectContent>
                  </Select>

                  {visitorHomeClubMode === "other" && (
                    <Input
                      className="mt-2"
                      type="text"
                      placeholder="Type your club name"
                      value={visitorHomeClub}
                      onChange={(e) => setVisitorHomeClub(e.target.value)}
                      required
                      maxLength={100}
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Pick from the list to keep records consistent. Only use "Other" if your club isn't shown.
                  </p>
                </div>
                )}

                {askVisitorHomeClub && (
                <div>
                  <Label htmlFor="visitor-member-number">Member Number at Home Club</Label>
                  <Input
                    id="visitor-member-number"
                    type="text"
                    placeholder="e.g. PSC042"
                    value={visitorMemberNumber}
                    onChange={(e) => setVisitorMemberNumber(e.target.value)}
                    maxLength={20}
                  />
                </div>
                )}
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Registering..." : "Register & Sign In"}
                </Button>
              </form>
              </>
              )}
            </Card>
            <div className="mt-3 text-center">
              <button type="button" onClick={() => setActiveTab("login")} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                ← Back to Sign in
              </button>
            </div>
          </TabsContent>
        </Tabs>
          );
        })()}
        <PoweredBySquashHub />
      </motion.div>

      {dup.dialog}
      <AlertDialog open={!!emailMatch} onOpenChange={(o) => { if (!o) setEmailMatch(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>There's already a member with this email — is it you?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  {clubName} already has a member with <strong className="break-all">{emailMatch?.email}</strong>.
                  {emailMatch?.status === "already_linked"
                    ? " This email already has a login — please sign in (or reset your password) instead of registering again."
                    : " Please claim your existing membership so your history stays on one record."}
                </p>
                <p className="text-xs text-muted-foreground">
                  Family members who share one email can continue — the club admin can link you as a family member.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <AlertDialogAction
              onClick={() => {
                const m = emailMatch;
                setEmailMatch(null);
                if (!m) return;
                if (m.status === "already_linked") {
                  setLoginEmail(m.email);
                  setActiveTab("login");
                } else {
                  setExistingEmail(m.email);
                  if (m.phone) setExistingPhone(m.phone);
                  setActiveTab("existing");
                }
              }}
            >
              {emailMatch?.status === "already_linked" ? "Yes, that's me — sign in" : "Yes, that's me — claim my membership"}
            </AlertDialogAction>
            <AlertDialogCancel
              onClick={() => {
                const m = emailMatch;
                setEmailMatch(null);
                if (!m) return;
                setEmailConfirmedDifferent(m.email.toLowerCase());
                setTimeout(() => (document.getElementById("club-new-member-form") as HTMLFormElement | null)?.requestSubmit(), 0);
              }}
            >
              No, I'm a different person sharing this email — continue
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface HomeClubFieldProps {
  value: string;
  onChange: (v: string) => void;
  clubs: Array<{ id: string; name: string; subdomain: string | null }>;
}

function HomeClubField({ value, onChange, clubs }: HomeClubFieldProps) {
  return (
    <div>
      <Label htmlFor="home-club">Home Club <span className="text-destructive">*</span></Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="home-club">
          <SelectValue placeholder="Select your home club" />
        </SelectTrigger>
        <SelectContent>
          {clubs.length === 0 ? (
            <div className="px-2 py-1.5 text-xs text-muted-foreground">No clubs available</div>
          ) : (
            clubs.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      <p className="text-[10px] text-muted-foreground mt-0.5">
        Select the club you primarily play for. The association admin will use this to link you correctly.
      </p>
    </div>
  );
}
