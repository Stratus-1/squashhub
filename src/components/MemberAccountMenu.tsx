import { useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeftRight, Check, CircleHelp, ClipboardList, LogOut, Moon, RefreshCw, SlidersHorizontal, Sun, User, Wallet, X, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { accountLines, useAccountAmounts } from "@/components/MemberHomeAccount";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useWorkspaces } from "@/components/TenantSwitcher";
import { useDarkTheme } from "@/components/ThemeToggle";
import { useSidebarFlags } from "@/hooks/use-sidebar-flags";
import { ORG_LEVEL_STYLES } from "@/lib/federation/org-kind-style";

/** One place or action. `to` closes the menu and opens a page; `onClick` closes it too, unless `stays`. */
export function MenuRow({ icon: Icon, label, note, due, to, onClick, stays, expanded }: {
  icon: LucideIcon; label: string; note?: string; due?: boolean; to?: string; onClick?: () => void; stays?: boolean; expanded?: boolean;
}) {
  const words = <><Icon aria-hidden /><span><b>{label}</b>{note && <small className={due ? "is-due" : undefined}>{note}</small>}</span></>;
  const target = to ? <Link to={to}>{words}</Link> : <button type="button" onClick={onClick} aria-expanded={expanded}>{words}</button>;
  return <li>{stays ? target : <Dialog.Close asChild>{target}</Dialog.Close>}</li>;
}

/**
 * The menu under your picture: who you are, what you have to spend, then the places that are about you.
 * From the bottom of the screen on a phone, under the picture on a computer.
 */
export function AccountSheet({ trigger, name, avatar, membership, memberNumber, purse, children }: {
  trigger: ReactNode; name: string; avatar: ReactNode; membership?: string | null; memberNumber?: string | null; purse?: ReactNode; children: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const number = memberNumber && ((memberNumber.match(/\d/g) || []).join("") || memberNumber);
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet" aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); title.current?.focus(); }}>
          <div className="member-pilot-card">
            {avatar}
            <div>
              <Dialog.Title ref={title} tabIndex={-1}>{name}</Dialog.Title>
              {(membership || number) && <p>{[membership, number && `${membership ? "member" : "Member"} ${number}`].filter(Boolean).join(", ")}</p>}
            </div>
            <Dialog.Close className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
            {purse}
          </div>
          <ul className="member-pilot-yours">{children}</ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Purse({ name, note, amount, warn }: ReturnType<typeof accountLines>["available"]) {
  return (
    <div className="member-pilot-purse">
      <p>{name}{amount && <strong>{amount}</strong>}<span className={warn ? "is-warning" : undefined}>{note}</span></p>
      <Dialog.Close asChild><Link to="/my-account" aria-label="Top up credit">Top up</Link></Dialog.Close>
    </div>
  );
}

function ThemeRow() {
  const [dark, toggle] = useDarkTheme();
  return <MenuRow icon={dark ? Sun : Moon} label={dark ? "Light mode" : "Dark mode"} onClick={toggle} stays />;
}

/** Only for people with more than one club. The list stays closed until asked for: a platform admin has every club. */
function WorkspaceRows() {
  const { tenants, filtered, search, setSearch, isPlatformAdmin, currentClub, currentSubdomain, goToTenant, goToSuperAdmin } = useWorkspaces();
  const [open, setOpen] = useState(false);
  if (tenants.length < 2 && !isPlatformAdmin) return null;
  return <>
    <MenuRow icon={ArrowLeftRight} label="Switch club" note={currentClub?.name} onClick={() => setOpen(!open)} expanded={open} stays />
    {open && (
      <li className="member-pilot-places">
        {tenants.length > 6 && <input type="search" aria-label="Search clubs" placeholder="Search clubs" value={search} onChange={(event) => setSearch(event.target.value)} />}
        {isPlatformAdmin && <button type="button" onClick={goToSuperAdmin}><span>Super Admin<small>Platform console</small></span></button>}
        {filtered.map((place) => (
          <button key={place.id} type="button" aria-current={place.subdomain === currentSubdomain || undefined} onClick={() => place.subdomain && goToTenant(place.subdomain)}>
            <span>{place.name}<small>{ORG_LEVEL_STYLES[place.level].label}</small></span>{place.subdomain === currentSubdomain && <Check aria-hidden />}
          </button>
        ))}
        {filtered.length === 0 && <p>No matches.</p>}
      </li>
    )}
  </>;
}

type Club = NonNullable<Parameters<typeof useAccountAmounts>[0]["club"]> & { id?: string };

/** Mounted only while the menu is open, so a closed menu asks the server nothing. */
function MenuContent({ club, memberId, withTheme, onProfile, onRefresh, onSignOut }: Omit<MenuProps, "name" | "gender" | "avatarUrl" | "membership" | "memberNumber">) {
  const { honestyBarEnabled, hasAnyAdminAccess, isAssociation } = useSidebarFlags();
  const { fees } = accountLines(useAccountAmounts({ clubId: club?.id, memberId, club, barEnabled: honestyBarEnabled }));
  return <>
    <MenuRow icon={Wallet} label="Account" note={fees.amount ? `${fees.amount} ${fees.due ? "owing" : "in credit"}` : fees.note} due={fees.due} to="/my-account" />
    <MenuRow icon={User} label="Profile" note="Your details" onClick={onProfile} />
    <MenuRow icon={SlidersHorizontal} label="Settings" note="Colours and notifications" to="/settings" />
    {hasAnyAdminAccess && !isAssociation && <MenuRow icon={ClipboardList} label="Club Admin" note="Run the club" to="/club-admin" />}
    <WorkspaceRows />
    <MenuRow icon={CircleHelp} label="Help & Tutorials" to="/help" />
    {withTheme && <ThemeRow />}
    {onRefresh && <MenuRow icon={RefreshCw} label="Refresh" onClick={onRefresh} />}
    <MenuRow icon={LogOut} label="Log out" onClick={onSignOut} />
  </>;
}

function MemberPurse({ club, memberId }: Pick<MenuProps, "club" | "memberId">) {
  return <Purse {...accountLines(useAccountAmounts({ clubId: club?.id, memberId, club })).available} />;
}

interface MenuProps {
  name: string;
  gender?: string | null;
  avatarUrl?: string | null;
  /** Leave out when the menu is for another member of the family: only your own is known here. */
  membership?: string | null;
  memberNumber?: string | null;
  club?: Club | null;
  memberId: string | null;
  /** On a phone the light or dark switch is here; on a computer it is in the top bar. */
  withTheme?: boolean;
  onProfile: () => void;
  onRefresh?: () => void;
  onSignOut: () => void;
}

export function MemberAccountMenu({ name, gender = null, avatarUrl, membership, memberNumber, ...rest }: MenuProps) {
  return (
    <AccountSheet name={name} membership={membership} memberNumber={memberNumber} avatar={<PlayerAvatar gender={gender} avatarUrl={avatarUrl} />}
      trigger={<button type="button" aria-label="Account menu"><PlayerAvatar gender={gender} avatarUrl={avatarUrl} size="sm" /></button>}
      purse={rest.memberId && <MemberPurse club={rest.club} memberId={rest.memberId} />}>
      <MenuContent {...rest} />
    </AccountSheet>
  );
}
