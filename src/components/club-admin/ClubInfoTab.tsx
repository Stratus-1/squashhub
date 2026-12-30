import { useState, useRef, useEffect } from "react";
import { Club, useUpdateClub, useClubMembers, ClubMember } from "@/hooks/use-club";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Upload, X, ChevronsUpDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { CURRENCY_OPTIONS, getCurrencyOption } from "@/lib/currency";

const FY_MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
import { iconProblem, isSvgUrl, SMALLEST_LOGO } from "@/lib/club-icon";
import { CLUB_THEME_NAMES, clubThemeName, logoBackOf, themePreview, withLogoBack, type ClubThemeName, type LogoBack } from "@/lib/club-theme";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ClubLogoPreview } from "./ClubLogoPreview";
import { SetupSection } from "./setup/SetupSection";
import { ClubQrShareCard } from "./ClubQrShareCard";
import { SetupField } from "./setup/SetupField";
import { SetupSteps, SetupStepNav, type SetupStep } from "./setup/SetupSteps";
import { FreeLightsFeesNote } from "./FreeLightsControls";
import { CommitteeTypeCheck } from "./CommitteeTypeCheck";
import { useQueryClient } from "@tanstack/react-query";

/** Pictures every browser and the icon maker can read. An iPhone turns its own photos into a JPG when it sees this list. */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

export function ClubInfoTab({ club, clubId }: { club: Club; clubId: string }) {
  const updateClub = useUpdateClub();
  const { data: members = [] } = useClubMembers(clubId);
  const [uploading, setUploading] = useState(false);
  const [step, setStep] = useState("identity");
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const choice = useRef(0); // goes up with each choice, Cancel, Remove and Save: a picture still loading then comes too late
  const dropFile = () => { choice.current++; setLogoFile(null); };
  // Empty until this admin chooses: the club can come in two parts, and what the first part lacks must never be saved over it.
  const [chosenBack, setLogoBack] = useState<LogoBack | null>(null);
  const logoBack = chosenBack ?? logoBackOf(club, club.logo_url);
  const ownTheme = "theme" in club; // a database without the column has no choice to show, and could not save one
  const [noIcon, setNoIcon] = useState<ReturnType<typeof iconProblem>>(null);

  const initial = () => ({
    name: club.name || "",
    address: club.address || "",
    email: club.email || "",
    contact_person_name: (club as any).contact_person_name || "",
    phone: club.phone || "",
    chairman_member_id: club.chairman_member_id || "",
    vice_chairman_member_id: club.vice_chairman_member_id || "",
    secretary_member_id: club.secretary_member_id || "",
    club_captain_member_id: club.club_captain_member_id || "",
    club_manager_member_id: club.club_manager_member_id || "",
    league_captain_member_id: (club as any).league_captain_member_id || "",
    general_management_member_id: (club as any).general_management_member_id || "",
    treasurer_member_id: club.treasurer_member_id || "",
    logo_url: club.logo_url || "",
    theme: "" as ClubThemeName | "",
    show_delegates_on_landing: club.show_delegates_on_landing ?? true,
    currency_code: ((club as any).currency_code || "ZAR") as string,
    currency_symbol: ((club as any).currency_symbol || "R") as string,
    financial_year_end_month: Number((club as any).financial_year_end_month || 2),
    public_applications_enabled: (club as any).public_applications_enabled ?? true,
    member_activation_mode: ((club as any).member_activation_mode || "auto_on_payment") as string,
  });


  const [form, setForm] = useState(initial);

  const theme = form.theme || clubThemeName(club);
  useEffect(() => {
    setForm(initial());
    dropFile();
    setLogoBack(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club.id]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  const isEditing = (k: string) => !!editing[k];
  const startEdit = (k: string) => setEditing(p => ({ ...p, [k]: true }));
  const cancelEdit = (k: string) => {
    dropFile(); setLogoBack(null); // for every part: the whole form goes back
    setForm(initial()); setEditing(p => ({ ...p, [k]: false })); };

  const chooseLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { toast.error("Please choose a JPG or PNG file"); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error("Image must be under 2MB"); return; }
    const url = URL.createObjectURL(file), mine = ++choice.current;
    let shown = true;
    try {
      const picture = new Image();
      picture.src = url;
      await picture.decode();
    } catch { shown = false; }
    if (!shown || mine !== choice.current) {
      URL.revokeObjectURL(url);
      if (mine === choice.current) toast.error("This picture can't be shown in the app. Choose a JPG or PNG.");
      return;
    }
    setLogoFile(file);
    setForm(p => ({ ...p, logo_url: url }));
  };

  /** Nothing leaves this page before Save. A new file gets its own name, so the logo in use is never overwritten. */
  const saveIdentity = async () => {
    choice.current++;
    setUploading(true);
    try {
      let logo = form.logo_url;
      if (logo && logoFile) {
        const path = `${clubId}/logo-${Date.now()}.${logoFile.name.split(".").pop()}`;
        const { error } = await supabase.storage.from("club-logos").upload(path, logoFile);
        if (error) throw error;
        logo = supabase.storage.from("club-logos").getPublicUrl(path).data.publicUrl;
      }
      logo = logo && withLogoBack(logo, logoBack);
      await updateClub.mutateAsync({ id: club.id, name: form.name.trim() || null, logo_url: logo || null, ...(ownTheme && form.theme ? { theme: form.theme } : {}) });
      setLogoFile(null);
      setForm(p => ({ ...p, logo_url: logo }));
      setEditing(p => ({ ...p, identity: false }));
      toast.success("Saved");
    } catch (err) {
      toast.error((err as Error).message || "Failed to save");
    } finally {
      setUploading(false);
    }
  };

  const qc = useQueryClient();
  const save = async (sectionKey: string, fields: string[]) => {
    try {
      const payload: any = { id: club.id };
      fields.forEach(f => {
        let v = (form as any)[f];
        if (typeof v === "string" && v.trim() === "") v = null;
        payload[f] = v;
      });
      await updateClub.mutateAsync(payload);
      setEditing(p => ({ ...p, [sectionKey]: false }));
      if (sectionKey === "bearers") qc.invalidateQueries({ queryKey: ["club-members"] });
      toast.success("Saved");
    } catch (err: any) {
      toast.error(err.message || "Failed to save");
    }
  };

  const getMemberLabel = (m: ClubMember) => {
    const name = m.name || m.profiles?.name || "Unknown";
    const phone = m.phone || m.profiles?.phone || "";
    return phone ? `${name} (${phone})` : name;
  };
  const memberName = (id: string) => {
    const m = members.find(x => x.id === id);
    return m ? getMemberLabel(m) : "";
  };

  const SearchableMemberSelect = ({ label, value, field }: { label: string; value: string; field: string }) => {
    const [open, setOpen] = useState(false);
    const selected = members.find(m => m.id === value);
    return (
      <div className="space-y-1">
        <Label className="text-xs">{label}</Label>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
              {selected ? getMemberLabel(selected) : "Select member..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0" align="start">
            <Command>
              <CommandInput placeholder="Search member..." />
              <CommandList>
                <CommandEmpty>No member found.</CommandEmpty>
                <CommandGroup>
                  <CommandItem onSelect={() => { setForm(p => ({ ...p, [field]: "" })); setOpen(false); }}>
                    <Check className={cn("mr-2 h-4 w-4", !value ? "opacity-100" : "opacity-0")} />
                    — None —
                  </CommandItem>
                  {members.map(m => (
                    <CommandItem key={m.id} value={getMemberLabel(m)} onSelect={() => { setForm(p => ({ ...p, [field]: m.id })); setOpen(false); }}>
                      <Check className={cn("mr-2 h-4 w-4", value === m.id ? "opacity-100" : "opacity-0")} />
                      {getMemberLabel(m)}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    );
  };

  const steps: SetupStep[] = [
    { id: "identity", label: "Identity", description: "Give the club its name and upload the logo that appears on the app, invoices and emails.", complete: !!form.name && !!form.logo_url },
    { id: "contact", label: "Contact details", description: "Where members and visitors reach the club — address, phone, email and who to speak to.", complete: !!form.address && !!form.email && !!form.phone },
    { id: "bearers", label: "Office bearers", description: "Link the chairman, secretary, club captain and treasurer to their member records, and choose whether they show on your public page.", complete: !!form.chairman_member_id || !!form.secretary_member_id || !!form.club_captain_member_id || !!form.treasurer_member_id },
    { id: "currency", label: "Currency & FY", description: "Pick the currency used for every fee, invoice, statement and bar sale, and the month your financial year ends.", complete: !!form.currency_code },
    { id: "applications", label: "Membership applications", description: "Decide whether the public can apply from your landing page, and when a new applicant gains access to club data.", complete: true },
  ];


  return (
    <div className="space-y-4 mt-4">
      <SetupSteps steps={steps} value={step} onChange={setStep} />

      {step === "identity" && (
        <SetupSection
          title={ownTheme ? "Club name, logo & colour" : "Club name & logo"}
          description="This is how the club is identified everywhere in the app."
          complete={!!form.name && !!form.logo_url}
          editing={isEditing("identity")}
          onEdit={() => startEdit("identity")}
          onCancel={() => cancelEdit("identity")}
          onSave={saveIdentity}
          saving={uploading || updateClub.isPending}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <SetupField label="Club Name" editing={isEditing("identity")} value={form.name}>
              <Input value={form.name} onChange={set("name")} />
            </SetupField>
            <div className="space-y-1">
              <Label className="text-xs">Club Logo</Label>
              <div className="flex items-center gap-4">
                {form.logo_url ? (
                  <div className="relative">
                    <img
                      src={form.logo_url} alt="Club logo" className="w-20 h-20 object-contain rounded-md border bg-white p-1"
                      onLoad={(e) => setNoIcon(iconProblem(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight, logoFile?.type === "image/svg+xml" || isSvgUrl(form.logo_url)))}
                    />
                    {isEditing("identity") && (
                      <Button variant="ghost" size="icon" aria-label="Remove the logo" className="absolute -top-2 -right-2 h-6 w-6 bg-destructive text-destructive-foreground rounded-full" onClick={() => { dropFile(); setForm(p => ({ ...p, logo_url: "" })); }}>
                        <X className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-md border-2 border-dashed border-muted-foreground/30 flex items-center justify-center">
                    <Upload className="w-6 h-6 text-muted-foreground/50" />
                  </div>
                )}
                {isEditing("identity") && (
                  <div>
                    <input ref={fileRef} type="file" accept={LOGO_TYPES.join()} className="hidden" onChange={chooseLogo} />
                    <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                      <Upload className="w-4 h-4 mr-1" />Choose a file
                    </Button>
                    <p className="text-xs text-muted-foreground mt-1">Max 2MB, JPG/PNG</p>
                  </div>
                )}
              </div>
            </div>
          </div>
          {ownTheme && (
            <div className="mt-4">
              <Label id="club-colour" className="text-xs">Club colour</Label>
              <RadioGroup value={theme} disabled={!isEditing("identity")} onValueChange={(v) => setForm(p => ({ ...p, theme: v as ClubThemeName }))} aria-labelledby="club-colour" className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CLUB_THEME_NAMES.filter(([value]) => isEditing("identity") || value === theme).map(([value, title]) => (
                  <label key={value} className={cn("flex min-h-[52px] items-center gap-3 rounded-md border px-3 py-2", isEditing("identity") && "cursor-pointer")}>
                    <RadioGroupItem value={value} />
                    <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-full border" style={{ background: `linear-gradient(135deg, hsl(${themePreview(value)["--member-pilot-navy"]}) 50%, hsl(${themePreview(value)["--primary"]}) 50%)` }} />
                    <b className="text-sm">{title}</b>
                  </label>
                ))}
              </RadioGroup>
            </div>
          )}
          {form.logo_url && (
            <div className="mt-4 space-y-4">
              {noIcon && isEditing("identity") && (
                <p role="status" className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
                  <b className="block">You can use this logo in the app. Only the icon, on phones and in the browser tab, will be SquashHub's.</b>
                  {noIcon === "long"
                    ? "The icon is made from your logo, but an icon is square and this logo is long, so it would be too small to read. Do you have one without the club's name? Then that becomes the icon: the app already writes the name next to it."
                    : `The icon is made from your logo, and this picture is a little small for that: it would look blurred. If you have one that is ${SMALLEST_LOGO} pixels or more, your own logo becomes the icon. A larger one, such as 512, looks sharpest, but it isn't needed.`}
                </p>
              )}
              {isEditing("identity") && (
                <div>
                  <Label id="logo-back" className="text-xs">Behind the logo</Label>
                  <RadioGroup value={logoBack} onValueChange={(v) => setLogoBack(v as LogoBack)} aria-labelledby="logo-back" className="mt-1 grid gap-2 sm:grid-cols-2">
                    {([["white", "White", "Best for a dark logo"], ["none", "Nothing", "Best for a logo made for a dark background"]] as const).map(([value, title, about]) => (
                      <label key={value} className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-md border px-3 py-2">
                        <RadioGroupItem value={value} />
                        <span className="text-sm leading-tight"><b className="block">{title}</b>{about}</span>
                      </label>
                    ))}
                  </RadioGroup>
                </div>
              )}
              <div>
                <Label className="text-xs">{isEditing("identity") ? "Preview" : "In the app now"}</Label>
                <ClubLogoPreview src={form.logo_url} back={logoBack} theme={theme} name={form.name || "Your club"} noIcon={!!noIcon} />
              </div>
              {isEditing("identity") && <p className="text-sm font-medium">Members see no change until you press Save. The icon on a phone follows with the next app update, for members who save the app again.</p>}
            </div>
          )}
        </SetupSection>
      )}

      {step === "identity" && (
        <ClubQrShareCard
          clubId={clubId}
          clubName={club.name || "Club"}
          subdomain={club.subdomain || ""}
          logoUrl={form.logo_url || null}
          posterContact={[form.contact_person_name, form.phone, form.email].filter(Boolean).join(" · ")}
          sameDayBooking={!!(club as any).court_qr_booking_enabled && !(club as any).uses_gobook && (!(club as any).external_booking_provider || (club as any).external_booking_provider === "none")}
        />
      )}

      {step === "contact" && (
        <SetupSection
          title="Contact details"
          description="Shown on your club page, invoices and outgoing emails."
          complete={!!form.address && !!form.email && !!form.phone}
          editing={isEditing("contact")}
          onEdit={() => startEdit("contact")}
          onCancel={() => cancelEdit("contact")}
          onSave={() => save("contact", ["address", "email", "phone", "contact_person_name"])}
          saving={updateClub.isPending}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SetupField label="Address" editing={isEditing("contact")} value={form.address}>
              <Input value={form.address} onChange={set("address")} />
            </SetupField>
            <SetupField label="Email" editing={isEditing("contact")} value={form.email}>
              <Input type="email" value={form.email} onChange={set("email")} />
            </SetupField>
            <SetupField label="Phone" editing={isEditing("contact")} value={form.phone}>
              <Input type="tel" value={form.phone} onChange={set("phone")} />
            </SetupField>
            <SetupField label="Contact Person Name" editing={isEditing("contact")} value={form.contact_person_name}>
              <Input value={form.contact_person_name} onChange={set("contact_person_name")} placeholder="e.g. John Smith" />
            </SetupField>
          </div>
        </SetupSection>
      )}

      {step === "bearers" && (
        <SetupSection
          title="Office bearers"
          description="Chairman, Vice Chairman, Secretary, Club Captain, Club Manager, Treasurer, League Captain and General Management."
          complete={!!form.chairman_member_id || !!form.secretary_member_id || !!form.club_captain_member_id || !!form.treasurer_member_id}
          editing={isEditing("bearers")}
          onEdit={() => startEdit("bearers")}
          onCancel={() => cancelEdit("bearers")}
          onSave={() => save("bearers", ["chairman_member_id", "vice_chairman_member_id", "secretary_member_id", "club_captain_member_id", "club_manager_member_id", "treasurer_member_id", "league_captain_member_id", "general_management_member_id", "show_delegates_on_landing"])}
          saving={updateClub.isPending}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {isEditing("bearers") ? (
                <>
                  <SearchableMemberSelect label="Chairman" value={form.chairman_member_id} field="chairman_member_id" />
                  <SearchableMemberSelect label="Vice Chairman" value={form.vice_chairman_member_id} field="vice_chairman_member_id" />
                  <SearchableMemberSelect label="Secretary" value={form.secretary_member_id} field="secretary_member_id" />
                  <SearchableMemberSelect label="Club Captain" value={form.club_captain_member_id} field="club_captain_member_id" />
                  <SearchableMemberSelect label="Club Manager" value={form.club_manager_member_id} field="club_manager_member_id" />
                  <SearchableMemberSelect label="Treasurer" value={form.treasurer_member_id} field="treasurer_member_id" />
                  <SearchableMemberSelect label="League Captain" value={form.league_captain_member_id} field="league_captain_member_id" />
                  <SearchableMemberSelect label="General Management" value={form.general_management_member_id} field="general_management_member_id" />
                </>
              ) : (
                <>
                  <SetupField label="Chairman" editing={false} value={memberName(form.chairman_member_id)}><span /></SetupField>
                  <SetupField label="Vice Chairman" editing={false} value={memberName(form.vice_chairman_member_id)}><span /></SetupField>
                  <SetupField label="Secretary" editing={false} value={memberName(form.secretary_member_id)}><span /></SetupField>
                  <SetupField label="Club Captain" editing={false} value={memberName(form.club_captain_member_id)}><span /></SetupField>
                  <SetupField label="Club Manager" editing={false} value={memberName(form.club_manager_member_id)}><span /></SetupField>
                  <SetupField label="Treasurer" editing={false} value={memberName(form.treasurer_member_id)}><span /></SetupField>
                  <SetupField label="League Captain" editing={false} value={memberName(form.league_captain_member_id)}><span /></SetupField>
                  <SetupField label="General Management" editing={false} value={memberName(form.general_management_member_id)}><span /></SetupField>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="show-delegates"
                disabled={!isEditing("bearers")}
                checked={form.show_delegates_on_landing}
                onCheckedChange={(checked) => setForm(p => ({ ...p, show_delegates_on_landing: checked }))}
              />
              <Label htmlFor="show-delegates" className="text-xs font-normal cursor-pointer">
                Show office bearers on the public club landing page
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">
              When the Club Committee membership type is switched on under Fees, the people chosen here are moved to it automatically when you save. If it is switched off, they keep their own membership type.
            </p>
            <CommitteeTypeCheck clubId={clubId} />
            <FreeLightsFeesNote clubId={clubId} />
          </div>
        </SetupSection>
      )}

      {step === "currency" && (
        <SetupSection
          title="Currency & FY"
          description="All fees, invoices, statements and bar sales display in this currency. The financial year end drives report period filters."
          complete={!!form.currency_code}
          editing={isEditing("currency")}
          onEdit={() => startEdit("currency")}
          onCancel={() => cancelEdit("currency")}
          onSave={() => save("currency", ["currency_code", "currency_symbol", "financial_year_end_month"] as any)}
          saving={updateClub.isPending}
        >
          <div className="grid gap-3 sm:grid-cols-2 max-w-2xl">
            <SetupField
              label="Currency"
              editing={isEditing("currency")}
              value={`${form.currency_symbol} — ${getCurrencyOption(form.currency_code).name} (${form.currency_code})`}
            >
              <Select
                value={form.currency_code}
                onValueChange={(code) => {
                  const opt = getCurrencyOption(code);
                  setForm(p => ({ ...p, currency_code: opt.code, currency_symbol: opt.symbol }));
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCY_OPTIONS.map(o => (
                    <SelectItem key={o.code} value={o.code}>
                      {o.symbol} — {o.name} ({o.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SetupField>
            <SetupField
              label="Financial year end"
              editing={isEditing("currency")}
              value={FY_MONTHS[form.financial_year_end_month - 1]}
            >
              <Select
                value={String(form.financial_year_end_month)}
                onValueChange={(m) => setForm(p => ({ ...p, financial_year_end_month: Number(m) }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FY_MONTHS.map((name, i) => (
                    <SelectItem key={name} value={String(i + 1)}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SetupField>
          </div>
        </SetupSection>
      )}

      {step === "applications" && (
        <SetupSection
          title="Membership applications"
          description="New people who sign up from your landing page or QR code start as applicants — they can see only their own record and fee statement until they are activated."
          complete
          editing={isEditing("applications")}
          onEdit={() => startEdit("applications")}
          onCancel={() => cancelEdit("applications")}
          onSave={() => save("applications", ["public_applications_enabled", "member_activation_mode"])}
          saving={updateClub.isPending}
        >
          <div className="space-y-4 max-w-lg">
            <div className="flex items-center gap-2">
              <Switch
                id="public-applications"
                disabled={!isEditing("applications")}
                checked={form.public_applications_enabled}
                onCheckedChange={(checked) => setForm(p => ({ ...p, public_applications_enabled: checked }))}
              />
              <Label htmlFor="public-applications" className="text-xs font-normal cursor-pointer">
                Allow anyone to apply for membership from the public landing page
              </Label>
            </div>
            <SetupField
              label="When does a new applicant get access?"
              editing={isEditing("applications")}
              value={
                form.member_activation_mode === "immediate"
                  ? "Immediately after signing up"
                  : form.member_activation_mode === "admin_approval"
                    ? "Only after an admin approves them"
                    : "Automatically once their first fee is paid"
              }
            >
              <Select
                value={form.member_activation_mode}
                onValueChange={(v) => setForm(p => ({ ...p, member_activation_mode: v }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto_on_payment">Automatically once their first fee is paid</SelectItem>
                  <SelectItem value="admin_approval">Only after an admin approves them</SelectItem>
                  <SelectItem value="immediate">Immediately after signing up</SelectItem>
                </SelectContent>
              </Select>
            </SetupField>
            <p className="text-[11px] text-muted-foreground">
              Pending applications appear at the top of the Members tab, where you can approve or decline them.
            </p>
          </div>
        </SetupSection>
      )}



      <SetupStepNav steps={steps} value={step} onChange={setStep} />
    </div>
  );
}
