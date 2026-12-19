import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { HCaptcha, verifyCaptchaToken, type HCaptchaHandle } from "@/components/HCaptcha";
import { useDuplicateGuard } from "@/components/auth/DuplicateAccountGuard";
import { getTenantAwareAuthRedirect } from "@/lib/site";
import { CURRENCY_CODES, COUNTRY_CODES, internationalClubSchema, internationalSignupSchema } from "../../supabase/functions/create-club/registration";

const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });
const currencies = CURRENCY_CODES.map(code => ({ code, name: currencyNames.of(code) || code }));
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const countries = COUNTRY_CODES.filter(c => c !== "ZA").map(code => ({ code, name: regions.of(code) || code })).sort((a,b) => a.name.localeCompare(b.name));

export default function RegisterInternationalClub() {
  const { user, loading: authLoading, resetPassword } = useAuth();
  const navigate = useNavigate();
  const meta = user?.user_metadata || {};
  const [values, setValues] = useState({ clubName: meta.club_name || "", subdomain: meta.club_subdomain || "", country: meta.club_country || "", currency: meta.club_currency || "USD", userName: meta.name || "", email: user?.email || "", password: "", consent: false });
  const hydrated = useRef(false);
  useEffect(() => {
    if (!user || hydrated.current) return;
    hydrated.current = true;
    const m = user.user_metadata || {};
    setValues(v => ({ ...v, clubName: v.clubName || m.club_name || "", subdomain: v.subdomain || m.club_subdomain || "", country: v.country || m.club_country || "", currency: m.club_currency || v.currency, userName: v.userName || m.name || "", email: user.email || v.email }));
  }, [user]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const captcha = useRef<HCaptchaHandle>(null);
  const duplicate = useDuplicateGuard({ resetPassword, onUseEmail: () => navigate("/auth?redirectTo=/register-international-club") });
  const change = (key: keyof typeof values, value: string | boolean) => setValues(v => ({ ...v, [key]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    const parsed = (user ? internationalClubSchema : internationalSignupSchema).safeParse(values);
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    if (!values.consent) { setError("Accept the Terms and Privacy Policy"); return; }
    setBusy(true);
    try {
      const v = parsed.data;
      if (user) {
        const { data, error: requestError } = await supabase.functions.invoke("create-club", { body: { ...v, international: true } });
        if (requestError) {
          const response = (requestError as any).context;
          const body = response instanceof Response ? await response.json().catch(() => null) : null;
          throw new Error(body?.error || "We couldn't create your club. Please try again.");
        }
        if (data?.error || !data?.club?.subdomain) throw new Error(data?.error || "Club setup did not finish. Please try again.");
        setCreated(data.club.subdomain);
        await supabase.auth.updateUser({ data: { international_club: null, club_registration_type: null, club_name: null, club_subdomain: null, club_country: null, club_currency: null } });
      } else {
        if (!await duplicate.guard({ name: v.userName })) return;
        const token = await captcha.current?.execute();
        if (!token || !await verifyCaptchaToken(token)) throw new Error("Complete the security check and try again.");
        const at = new Date().toISOString();
        const { data, error: signupError } = await supabase.auth.signUp({ email: values.email.trim(), password: values.password, options: {
          emailRedirectTo: getTenantAwareAuthRedirect("/auth/callback"),
          data: { name: v.userName, international_club: true, club_registration_type: "club_owner", club_name: v.clubName, club_subdomain: v.subdomain, club_country: v.country, club_currency: v.currency, terms_accepted_at: at, privacy_accepted_at: at },
        } });
        if (signupError) throw signupError;
        if (!data.user || data.user.identities?.length === 0) throw new Error("If you already have an account, sign in to continue, or reset your password.");
        setEmailSent(true);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  };

  const openClub = async () => {
    if (!created) return;
    await supabase.auth.signOut({ scope: "local" });
    if (window.location.hostname === "localhost" || window.location.hostname.endsWith("lovable.app")) navigate(`/c/${created}/auth`);
    else window.location.assign(`https://${created}.squashhub.co.za/auth`);
  };

  return <main className="min-h-screen bg-background px-4 py-8 pb-24">
    <div className="max-w-xl mx-auto space-y-5">
      <Link to="/welcome" className="text-sm text-muted-foreground underline">Back to home</Link>
      <h1 className="text-2xl font-bold">Register an international club</h1>
      <p className="text-sm text-muted-foreground">Start your 3-month free trial. Set up your club and load all your members for a trial run. No credit card required.</p>
      <p className="text-sm">South African club? Your club is already set up. <Link className="underline text-primary" to="/register-club">Find your club</Link>.</p>
      <Card className="p-5">
        {authLoading ? <p>Checking your account…</p> : created ? <div className="space-y-4"><h2 className="font-semibold">Your club is ready</h2><p className="text-sm">Your free trial is active. Sign in at your club to set up courts and add your members.</p><Button onClick={openClub}>Open my club</Button></div> : emailSent ? <div className="space-y-3"><h2 className="font-semibold">Check your email</h2><p className="text-sm">Confirm your email to return here and create your club. Your trial starts when your club is created, not while you wait.</p><Link className="underline" to="/auth?redirectTo=/register-international-club">Already confirmed? Sign in to continue</Link></div> : <form onSubmit={submit} className="space-y-4">
          <div><Label htmlFor="international-name">Club name</Label><Input id="international-name" maxLength={120} value={values.clubName} onChange={e => change("clubName",e.target.value)} required /></div>
          <div><Label htmlFor="international-address">Club address</Label><Input id="international-address" maxLength={40} value={values.subdomain} onChange={e => change("subdomain",e.target.value.toLowerCase())} placeholder="your-club" required /><p className="text-xs text-muted-foreground mt-1">{values.subdomain || "your-club"}.squashhub.co.za</p></div>
          <div><Label htmlFor="international-country">Country</Label><select id="international-country" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={values.country} onChange={e => change("country",e.target.value)} required><option value="">Choose your country</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>
          <div><Label htmlFor="international-currency">Club currency</Label><select id="international-currency" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={values.currency} onChange={e => change("currency",e.target.value)}>{currencies.map(c => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</select><p className="text-xs text-muted-foreground mt-1">We’ll work out rates in your chosen currency when you register. Your 3-month trial is free.</p></div>
          <div><Label htmlFor="international-owner">Your name</Label><Input id="international-owner" maxLength={100} value={values.userName} onChange={e => change("userName",e.target.value)} required /></div>
          {!user && <><div><Label htmlFor="international-email">Email</Label><Input id="international-email" type="email" autoComplete="email" maxLength={255} value={values.email} onChange={e => change("email",e.target.value)} required /></div><div><Label htmlFor="international-password">Password</Label><Input id="international-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={values.password} onChange={e => change("password",e.target.value)} required /></div><HCaptcha ref={captcha} /></>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={values.consent} onChange={e => change("consent",e.target.checked)} /><span>I accept the <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy Policy</Link> and am authorised to set up this club.</span></label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait…" : user ? "Create my club and start free trial" : "Register and confirm email"}</Button>
          {!user && <p className="text-sm text-muted-foreground">Already have a login? <Link className="underline" to="/auth?redirectTo=/register-international-club">Sign in to continue</Link>.</p>}
        </form>}
      </Card>
    </div>
    {duplicate.dialog}
  </main>;
}
