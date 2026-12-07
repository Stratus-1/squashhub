/**
 * Login part of the private family link (/junior-family/:token).
 * A parent signs in with their own email and places the registered children under that login;
 * a child with their own email can be given their own login. Database RPCs
 * `junior_family_invite_link_login` / `_child_login` are the authority.
 */
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Clock, KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HCaptcha, type HCaptchaHandle, verifyCaptchaToken } from "@/components/HCaptcha";
import { rememberJoinReturn } from "@/lib/tournaments/join-flow";
import { familyInvitePath, familyLoginStep, ownEmailProblem, type ChildLoginState } from "@/lib/juniors/family-invite";

const db = supabase as any;
export type LoginChild = { id: string; name: string; status: string; login_state?: ChildLoginState; own_login_email?: string | null };
type Props = {
  token: string; children: LoginChild[]; loginLinked: boolean; loginMine: boolean;
  parentName: string; parentPhone: string; parentEmail: string; onChanged: () => void;
};

function OwnLoginRow({ token, child, myEmail, onChanged }: { token: string; child: LoginChild; myEmail: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const first = child.name.split(" ")[0];
  const save = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await db.rpc("junior_family_invite_child_login", { p_token: token, p_child: child.id, p_email: value });
      if (error) throw error;
    },
    onSuccess: () => { setOpen(false); setEmail(""); onChanged(); },
  });
  const state = child.login_state ?? "none";
  const problem = ownEmailProblem(email, myEmail);
  return (
    <div className="space-y-2 rounded-md border p-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{child.name}</span>
        {state === "parent" && <span className="flex items-center gap-1 text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-primary" />Under your login</span>}
        {state === "own" && <span className="flex items-center gap-1 text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-primary" />Uses their own login</span>}
        {state === "own_pending" && <span className="flex items-center gap-1 text-muted-foreground"><Clock className="h-3.5 w-3.5" />Waiting for {first} to sign up</span>}
      </div>
      {state === "own_pending" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground">{first} can create a login with {child.own_login_email} on the club's SquashHub page.</span>
          <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate("")}>Move back to my login</Button>
        </div>
      )}
      {state === "parent" && !open && (
        <button type="button" className="text-primary underline" onClick={() => setOpen(true)}>{first} has their own email and should log in themselves</button>
      )}
      {state === "parent" && open && (
        <div className="space-y-2">
          <Label htmlFor={`own-${child.id}`} className="text-xs">{first}'s own email</Label>
          <Input id={`own-${child.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <p className="text-muted-foreground">{first} then signs up with this email and leaves your login. You stay on record as the parent.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={!!problem || save.isPending} onClick={() => save.mutate(email.trim())}>
              {save.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Give {first} their own login
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {save.error && <p className="rounded border border-destructive/50 bg-destructive/10 p-2">{(save.error as any).message || "Something went wrong. Please try again."}</p>}
    </div>
  );
}

export function FamilyLoginCard({ token, children, loginLinked, loginMine, parentName, parentPhone, parentEmail, onChanged }: Props) {
  const { user, signIn, signUp } = useAuth();
  const captchaRef = useRef<HCaptchaHandle>(null);
  const [haveLogin, setHaveLogin] = useState(false);
  const [email, setEmail] = useState(parentEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  const link = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("junior_family_invite_link_login", { p_token: token });
      if (error) throw error;
    },
    onSuccess: onChanged,
  });

  const step = familyLoginStep({
    loginLinked, loginMine, children: children.map((c) => ({ status: c.status, loginState: c.login_state ?? "none" })),
  }, !!user);
  if (step === "hidden") return null;

  const createOrSignIn = async () => {
    setErr(null);
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) { setErr("Please enter a valid email address."); return; }
    if (password.length < 8) { setErr("The password needs at least 8 characters."); return; }
    setBusy(true);
    try {
      if (haveLogin) {
        const { error } = await signIn(em, password);
        if (error) setErr("That email and password don't match. Try again or reset your password on the sign-in page.");
        return;
      }
      try {
        if (captchaRef.current) {
          const t = await captchaRef.current.execute();
          if (!(await verifyCaptchaToken(t))) { setErr("Captcha verification failed"); return; }
        }
      } catch { setErr("Captcha verification failed"); return; }
      // The address this private link was emailed to needs no second confirmation email.
      const quick = await supabase.functions.invoke("junior-family-login", {
        body: { token, email: em, password, name: parentName.trim() || undefined, phone: parentPhone.trim() || undefined },
      });
      const mode = quick.error ? null : (quick.data?.mode as string | undefined);
      if (mode === "created" || mode === "activated") {
        const { error } = await signIn(em, password);
        if (error) setErr("Your login is ready. Choose \"I already have a login\" and sign in with this email and password.");
        return;
      }
      if (mode === "exists") { setErr("This email already has a login. Choose \"I already have a login\"."); return; }
      rememberJoinReturn(familyInvitePath(token));
      const nowIso = new Date().toISOString();
      const { error } = await signUp(em, password, parentName.trim(), parentPhone.trim() || undefined, { termsAcceptedAt: nowIso, privacyAcceptedAt: nowIso });
      if (error) {
        setErr(/registered|exists/i.test(error.message) ? "This email already has a login. Choose \"I already have a login\"." : error.message);
        return;
      }
      setCheckEmail(true);
    } finally {
      setBusy(false);
    }
  };

  const registered = children.filter((c) => c.status === "registered");
  const unlinked = registered.some((c) => (c.login_state ?? "none") === "none");
  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-3">
      <p className="flex items-center gap-2 text-sm font-medium"><KeyRound className="h-4 w-4 text-primary" />Your SquashHub login</p>
      {step === "sign_in" && (checkEmail ? (
        <p className="text-xs text-muted-foreground">We sent a confirmation email to {email.trim()}. Open it, then come back to this page to add your {registered.length === 1 ? "child" : "children"} to your login.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Optional. With your own login you can see your {registered.length === 1 ? "child" : "children"} in SquashHub. One login can hold several children.</p>
          <div className="flex gap-3 text-xs">
            <button type="button" className={haveLogin ? "text-muted-foreground underline" : "font-semibold"} onClick={() => setHaveLogin(false)}>Create a login</button>
            <button type="button" className={haveLogin ? "font-semibold" : "text-muted-foreground underline"} onClick={() => setHaveLogin(true)}>I already have a login</button>
          </div>
          <div className="space-y-1.5"><Label htmlFor="le" className="text-xs">Your email</Label><Input id="le" type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="lp" className="text-xs">Password</Label><Input id="lp" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {!haveLogin && <HCaptcha ref={captchaRef} />}
          <Button className="w-full" variant="outline" disabled={busy} onClick={createOrSignIn}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{haveLogin ? "Sign in" : "Create login"}
          </Button>
          {!haveLogin && <p className="text-xs text-muted-foreground">Use the email address your invitation was sent to and you can log in straight away. A different address first gets a confirmation email.</p>}
          {!haveLogin && <p className="text-xs text-muted-foreground">By continuing you accept the SquashHub terms and privacy policy.</p>}
        </div>
      ))}
      {step === "other_login" && <p className="text-xs text-muted-foreground">These players are already under another login. Please ask the junior association for help if that is not yours.</p>}
      {step === "add" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">You are signed in as {user?.email}. Add the registered {registered.length === 1 ? "player" : "players"} to this login to see them in SquashHub.</p>
          <Button className="w-full" disabled={link.isPending} onClick={() => link.mutate()}>
            {link.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add to my login
          </Button>
        </div>
      )}
      {step === "manage" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Signed in as {user?.email}.</p>
          {registered.map((c) => <OwnLoginRow key={c.id} token={token} child={c} myEmail={user?.email ?? ""} onChanged={onChanged} />)}
          {unlinked && (
            <Button className="w-full" variant="outline" disabled={link.isPending} onClick={() => link.mutate()}>
              {link.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add the newly registered players to my login
            </Button>
          )}
        </div>
      )}
      {(err || link.error) && <p className="rounded border border-destructive/50 bg-destructive/10 p-2 text-xs">{err || (link.error as any)?.message || "Something went wrong. Please try again."}</p>}
    </div>
  );
}
