import { cloneElement, isValidElement, useEffect, useId, useState, type ReactElement, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Download, FileText, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad, type SignatureValue } from "@/components/club-admin/approvals/SignaturePad";
import { csirBlankFormUrl, csirFormProblem, csirSignaturePng, emptyCsirFormFields, type CsirFormFields } from "@/lib/csir-application-forms";

type CsirFiles = { membership?: string | null; access?: string | null };
type CsirFormResponse = {
  fields: CsirFormFields;
  requiresGuardian: boolean;
  ageKnown: boolean;
  status?: string;
  files?: CsirFiles;
  committeeEmail?: { sent?: boolean; held?: boolean };
};

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  const control = isValidElement(children) ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children;
  return <div className="space-y-1">
    <Label htmlFor={id} className="text-xs">{label}</Label>
    {control}
    {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
  </div>;
}

export default function CsirApplicationForms() {
  const { token = "" } = useParams();
  const valid = /^[0-9a-f]{48}$/.test(token);
  const [fields, setFields] = useState<CsirFormFields>(emptyCsirFormFields);
  const [ready, setReady] = useState(false);
  const [signature, setSignature] = useState<SignatureValue>(null);
  const [guardianSignature, setGuardianSignature] = useState<SignatureValue>(null);
  const [accepted, setAccepted] = useState(false);
  const [completed, setCompleted] = useState<CsirFormResponse | null>(null);

  const view = useQuery({
    queryKey: ["csir-application-forms", token], enabled: valid, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("csir-application-forms", { body: { action: "load", token } });
      if (error || data?.error) throw new Error(data?.error || "This private form link is not valid.");
      return data as CsirFormResponse;
    },
  });
  useEffect(() => {
    if (view.data?.fields && !ready) {
      setFields({ ...emptyCsirFormFields, ...view.data.fields });
      setReady(true);
    }
  }, [view.data, ready]);

  const submit = useMutation({
    mutationFn: async () => {
      const problem = csirFormProblem(fields, !!view.data?.requiresGuardian, !!view.data?.ageKnown);
      if (problem) throw new Error(problem);
      if (signature?.kind !== "image") throw new Error("Please sign inside the signature box.");
      const guardianNeeded = !!view.data?.requiresGuardian || (!view.data?.ageKnown && fields.applicantUnder18);
      if (guardianNeeded && guardianSignature?.kind !== "image") throw new Error("A parent or guardian must sign for an applicant under 18.");
      const [sig, guardianSig] = await Promise.all([
        csirSignaturePng(signature.dataUrl),
        guardianNeeded && guardianSignature?.kind === "image" ? csirSignaturePng(guardianSignature.dataUrl) : Promise.resolve(""),
      ]);
      const { data, error } = await supabase.functions.invoke("csir-application-forms", {
        body: { action: "submit", token, details: fields, accepted, signature: sig, guardianSignature: guardianSig },
      });
      if (error || data?.error) throw new Error(data?.error || "The forms could not be saved. Please try again.");
      return data as CsirFormResponse;
    },
    onSuccess: (data) => setCompleted(data),
  });

  const set = <K extends keyof CsirFormFields>(key: K, value: CsirFormFields[K]) => setFields((f) => ({ ...f, [key]: value }));
  const files = completed?.files || view.data?.files;
  const isSubmitted = completed?.status === "submitted" || view.data?.status === "submitted";
  const guardianNeeded = !!view.data?.requiresGuardian || (!view.data?.ageKnown && fields.applicantUnder18);
  const download = (url: string) => {
    const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.click();
  };

  return <div className="min-h-screen bg-background px-3 py-5 sm:px-4">
    <SEO title="CSIR membership forms" description="Complete and sign the CSIR Squash membership and access-card forms" path="/csir-application" noIndex />
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">SquashHub · CSIR Squash</p>
        <h1 className="text-xl font-semibold">Membership & access-card forms</h1>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" /> Private applicant link · no login needed</p>
      </div>
      {!valid || view.isError ? <Card><CardContent className="p-5 text-sm">This private form link is not valid. Please open the link from your CSIR Squash application email.</CardContent></Card>
        : view.isLoading || !ready ? <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading your application…</CardContent></Card>
        : isSubmitted ? <Card><CardContent className="space-y-4 p-5">
          <CheckCircle2 className="h-8 w-8 text-success" />
          <div><h2 className="text-lg font-semibold">Your forms are signed</h2><p className="text-sm text-muted-foreground">Download both PDFs for your records. The squash committee receives the same signed forms by email.</p></div>
          {completed?.committeeEmail?.held && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">The committee email is temporarily held. The committee can send it from the Members screen.</p>}
          {completed?.committeeEmail && !completed.committeeEmail.sent && !completed.committeeEmail.held && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">Your forms are saved. The committee email needs a retry from the Members screen.</p>}
          <div className="flex flex-wrap gap-2">
            {files?.membership && <Button onClick={() => download(files.membership)}><Download className="mr-1 h-4 w-4" /> Membership form</Button>}
            {files?.access && <Button variant="outline" onClick={() => download(files.access)}><Download className="mr-1 h-4 w-4" /> Access-card form</Button>}
          </div>
        </CardContent></Card>
        : <form onSubmit={(e) => { e.preventDefault(); submit.mutate(); }} className="space-y-3">
          <Card><CardContent className="space-y-3 p-4">
            <div className="flex items-start gap-2"><FileText className="mt-0.5 h-4 w-4 text-primary" /><div className="space-y-1 text-xs">
              <p className="font-medium">Read CSIR's original forms before signing</p>
              <a className="block text-primary underline" href={csirBlankFormUrl("membership")} target="_blank" rel="noopener noreferrer">Membership Application Form 2027, including indemnity and Privacy Statement</a>
              <a className="block text-primary underline" href={csirBlankFormUrl("access")} target="_blank" rel="noopener noreferrer">Application for Access ID Card</a>
            </div></div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Your details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full names"><Input value={fields.fullNames} onChange={(e) => set("fullNames", e.target.value)} autoComplete="given-name" /></Field>
              <Field label="Surname"><Input value={fields.surname} onChange={(e) => set("surname", e.target.value)} autoComplete="family-name" /></Field>
              <Field label="Cellphone number"><Input value={fields.cellphone} onChange={(e) => set("cellphone", e.target.value)} autoComplete="tel" /></Field>
              <Field label="Email address"><Input type="email" value={fields.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Field>
              <Field label="Gender (M/F)"><select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={fields.gender} onChange={(e) => set("gender", e.target.value as "M" | "F")}><option value="">Choose</option><option value="M">M</option><option value="F">F</option></select></Field>
              <Field label="Member type"><select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={fields.memberType} onChange={(e) => set("memberType", e.target.value as CsirFormFields["memberType"])}><option value="non_csir">Non-CSIR</option><option value="csir_employee">CSIR Employee</option></select></Field>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Medical aid <span className="font-normal text-muted-foreground">(if applicable)</span></h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Medical aid name"><Input value={fields.medicalAidName} onChange={(e) => set("medicalAidName", e.target.value)} /></Field>
              <Field label="Medical aid number"><Input value={fields.medicalAidNumber} onChange={(e) => set("medicalAidNumber", e.target.value)} /></Field>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Emergency contact / next of kin</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><Input value={fields.nextOfKinName} onChange={(e) => set("nextOfKinName", e.target.value)} /></Field>
              <Field label="Surname"><Input value={fields.nextOfKinSurname} onChange={(e) => set("nextOfKinSurname", e.target.value)} /></Field>
              <Field label="Relationship to you"><Input value={fields.nextOfKinRelationship} onChange={(e) => set("nextOfKinRelationship", e.target.value)} placeholder="e.g. Spouse" /></Field>
              <Field label="Contact number"><Input value={fields.nextOfKinPhone} onChange={(e) => set("nextOfKinPhone", e.target.value)} /></Field>
              <Field label="Email address (optional)"><Input type="email" value={fields.nextOfKinEmail} onChange={(e) => set("nextOfKinEmail", e.target.value)} /></Field>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Access-card details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="SA ID number" hint={fields.hasIdNumber ? `Leave blank to use the full ID already on your application (${fields.idNumberMasked}).` : "13 digits; or use a passport number below."}><Input required={!fields.hasIdNumber && !fields.passportNumber} inputMode="numeric" maxLength={13} value={fields.rsaIdNumber} onChange={(e) => set("rsaIdNumber", e.target.value.replace(/\D/g, ""))} /></Field>
              <Field label="Passport number (if no SA ID)"><Input value={fields.passportNumber} onChange={(e) => set("passportNumber", e.target.value)} /></Field>
              {fields.memberType === "csir_employee" && <>
                <Field label="CSIR card number (if already issued)"><Input value={fields.csirCardNumber} onChange={(e) => set("csirCardNumber", e.target.value)} /></Field>
                <Field label="CSIR cluster / portfolio / department"><Input value={fields.csirDepartment} onChange={(e) => set("csirDepartment", e.target.value)} /></Field>
              </>}
              <Field label="Date of contract commencement"><Input type="date" value={fields.startDate} onChange={(e) => set("startDate", e.target.value)} /></Field>
            </div>
            <p className="text-[11px] text-muted-foreground">Squash Club, Squash and the existing CSIR access requirements are already printed on the form. CSIR completes the host and authorised-signature sections.</p>
          </CardContent></Card>

          <Card><CardContent className="space-y-4 p-4">
            <h2 className="text-sm font-semibold">Declaration and electronic signature</h2>
            {!view.data?.ageKnown && <div className="flex items-center gap-2"><Checkbox id="under18" checked={fields.applicantUnder18} onCheckedChange={(v) => set("applicantUnder18", !!v)} /><Label htmlFor="under18" className="text-xs font-normal">The applicant is under 18</Label></div>}
            {guardianNeeded && <div className="space-y-3 rounded-md border p-3">
              <h3 className="text-xs font-semibold">Parent / guardian for applicant under 18</h3>
              <Field label="Parent or guardian's full name"><Input value={fields.guardianName} onChange={(e) => set("guardianName", e.target.value)} /></Field>
              <SignaturePad onChange={setGuardianSignature} allowSave={false} />
            </div>}
            <div className="space-y-2"><Label className="text-xs">Applicant's signature</Label><SignaturePad onChange={setSignature} allowSave={false} /></div>
            <div className="flex items-start gap-2"><Checkbox id="accept" checked={accepted} onCheckedChange={(v) => setAccepted(!!v)} /><Label htmlFor="accept" className="text-xs font-normal leading-5">I have read the CSIR membership form, including the Waiver and Assumption of Risk, indemnity and Privacy Statement. The information I supplied is correct, and I agree to the CSIR terms and the access-card declaration.</Label></div>
            {submit.isError && <p role="alert" className="text-sm text-destructive">{(submit.error as Error).message}</p>}
            <Button type="submit" className="w-full sm:w-auto" disabled={!accepted || signature?.kind !== "image" || submit.isPending}>{submit.isPending ? "Preparing your signed PDFs…" : "Sign and complete both forms"}</Button>
          </CardContent></Card>
        </form>}
    </div>
  </div>;
}
