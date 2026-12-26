import { useState, useRef, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { listPublicClubs, type PublicClub } from "@/lib/public-clubs";
import { clubSignInUrl } from "@/lib/session-handoff";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { SEO } from "@/components/SEO";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Eye, EyeOff, Building2, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { HCaptcha, verifyCaptchaToken, type HCaptchaHandle } from "@/components/HCaptcha";
import { skipPreviewCaptcha } from "@/lib/preview-sign-in-captcha";
import shLogo from "@/assets/sh-logo.png";

export default function Auth() {
  const { signIn, resetPassword } = useAuth();
  const [loading, setLoading] = useState(false);
  const [showReset, setShowReset] = useState(() => new URLSearchParams(window.location.search).get("reset") === "1");
  const [showPassword, setShowPassword] = useState(false);
  const captchaRef = useRef<HCaptchaHandle>(null);
  const skipSignInCaptcha = skipPreviewCaptcha(window.location.hostname, "sign-in");
  // Members sign in at their own club. The form below is only for platform and
  // association administrators, or when another page sent the user here to sign in.
  const [params] = useSearchParams();
  const [adminForm, setAdminForm] = useState(() => !!(params.get("redirectTo") || "").trim() || params.get("reset") === "1");
  const [clubSearch, setClubSearch] = useState("");
  const { data: clubs = [], isLoading: clubsLoading } = useQuery({ queryKey: ["public-clubs-sign-in"], queryFn: listPublicClubs });
  const clubMatches = useMemo(() => {
    const words = clubSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = (clubs as PublicClub[]).filter((c) => !!c.subdomain);
    if (!words.length) return list.slice(0, 40);
    return list.filter((c) => {
      const v = `${c.name || ""} ${c.subdomain || ""} ${c.address || ""}`.toLowerCase();
      return words.every((w) => v.includes(w));
    });
  }, [clubs, clubSearch]);

  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Reset form
  const [resetEmail, setResetEmail] = useState("");


  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Best-effort captcha on sign-in — never lock existing users out.
      if (!skipSignInCaptcha) {
        const token = await captchaRef.current?.execute().catch(() => null);
        if (token) {
          await verifyCaptchaToken(token).catch(() => false);
        }
      }

      const { error } = await signIn(loginEmail.trim(), loginPassword);
      if (error) toast.error(error.message);
    } finally {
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

  if (showReset) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-background">
        <SEO title="Reset Password" description="Reset your password for SquashHub." path="/auth" noIndex />
        <motion.div
          className="w-full max-w-sm"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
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
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-background">
      <SEO title="Sign In" description="Sign in to SquashHub — the multi-club squash management platform." path="/auth" noIndex />
      <motion.div
        className="w-full max-w-sm"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="mb-4">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Back to home
          </Link>
        </div>

        <div className="text-center mb-6">
          <img src={shLogo} alt="SquashHub logo" className="w-14 h-14 rounded-2xl object-contain mx-auto mb-3" />
          <h1 className="text-2xl font-bold font-heading">SquashHub</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage your club, leagues & players</p>
        </div>

        {adminForm ? (
          <>
        <Card className="p-6">
          <p className="text-xs text-muted-foreground leading-relaxed">
            For SquashHub and association administrators. Club members sign in at their own club.
          </p>
          <form onSubmit={handleLogin} className="space-y-4 mt-4">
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
            <Button type="button" variant="ghost" className="w-full text-sm" onClick={() => setAdminForm(false)}>
              Back to choose your club
            </Button>
          </form>
        </Card>
          </>
        ) : (
          <>
        <Card className="p-4 space-y-3" data-testid="club-sign-in-chooser">
          <div>
            <p className="text-sm font-medium">Sign in at your club</p>
            <p className="text-xs text-muted-foreground">Choose your club and you will sign in on its own page, with your email or Google as usual.</p>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input aria-label="Search for your club" placeholder="Search club name or town..." value={clubSearch} onChange={(e) => setClubSearch(e.target.value)} className="pl-9" />
          </div>
          <div className="space-y-2 max-h-[45vh] overflow-y-auto overscroll-contain">
            {clubsLoading && <p className="text-sm text-muted-foreground py-4 text-center">Loading clubs...</p>}
            {!clubsLoading && clubMatches.length === 0 && (
              <p className="text-sm text-muted-foreground py-4 text-center">No club matches that search. Try part of the name.</p>
            )}
            {clubMatches.map((c) => {
              const url = clubSignInUrl(window.location.protocol, window.location.hostname, c.subdomain as string);
              if (!url) return null;
              return (
                <a key={c.id} href={url} className="flex items-center gap-3 rounded-md border border-border p-2.5 hover:bg-muted/50">
                  {c.logo_url ? (
                    <img src={c.logo_url} alt="" className="h-8 w-8 rounded object-contain" />
                  ) : (
                    <div className="h-8 w-8 rounded bg-muted flex items-center justify-center"><Building2 className="h-4 w-4 text-muted-foreground" /></div>
                  )}
                  <span className="min-w-0 flex-1 text-sm font-medium truncate">{c.name}</span>
                  <span className="text-xs text-primary shrink-0">Sign in</span>
                </a>
              );
            })}
          </div>
          <Button type="button" variant="link" className="w-full text-xs" onClick={() => setAdminForm(true)}>
            SquashHub or association administrator? Sign in here
          </Button>
        </Card>
          </>
        )}

        <Card className="mt-4 p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">New to SquashHub?</p>
            <p className="text-xs text-muted-foreground">Find your club or register a new one.</p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link to="/register-club">
              <Building2 className="w-4 h-4 mr-1.5" />
              Register
            </Link>
          </Button>
        </Card>
      </motion.div>
    </div>
  );
}
