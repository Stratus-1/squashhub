import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ChevronRight } from "lucide-react";
import { MemberCourtStage } from "@/components/MemberCourtStage";
import { AvailableToSpendCard } from "@/components/dashboard/AvailableToSpendCard";
import { memberAgenda } from "@/lib/member-pilot";

export function RiversideMemberHome({
  club, clubId, memberId, bookingsEnabled, eventsEnabled = true, barEnabled, bookings, fixtures, notices, deviceControls, accountSlot, courtSlot, eventsSlot,
}: {
  club: any;
  clubId: string;
  memberId: string | null;
  bookingsEnabled: boolean;
  eventsEnabled?: boolean;
  barEnabled?: boolean;
  bookings: any[];
  fixtures: any[];
  notices?: ReactNode;
  deviceControls?: ReactNode;
  accountSlot?: ReactNode;
  courtSlot?: ReactNode;
  eventsSlot?: ReactNode;
}) {
  const agenda = memberAgenda(bookings, fixtures);
  return (
    <div className="member-pilot-home-content">
      {deviceControls && <div className="member-pilot-device-controls">{deviceControls}</div>}
      {notices && <div className="member-pilot-notices">{notices}</div>}
      {bookingsEnabled && (courtSlot ?? <MemberCourtStage club={club} clubId={clubId} />)}

      <div className="member-pilot-below">
        {eventsEnabled && eventsSlot && <div className="member-pilot-events">{eventsSlot}</div>}
        <div className="member-pilot-two-up">
          <section aria-labelledby="member-pilot-coming-up">
            <h2 id="member-pilot-coming-up">Coming up</h2>
            {agenda.length > 0 ? (
              <ul className="member-pilot-agenda">
                {agenda.map((item) => {
                  const date = parseISO(`${item.date}T12:00:00`);
                  return (
                    <li key={item.id}>
                      <time dateTime={item.date}>{format(date, "EEE")}<b>{format(date, "d")}</b></time>
                      <p><strong>{item.title}</strong><span>{item.subtitle}</span></p>
                      <Link className="member-pilot-small-button" to={item.to}>{item.action}</Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="member-pilot-empty-light">No upcoming bookings or league games.</p>
            )}
            {eventsEnabled && <Link className="member-pilot-text-link" to="/events">See club events <ChevronRight /></Link>}
          </section>

          <section aria-labelledby="member-pilot-account">
            <h2 id="member-pilot-account">Account</h2>
            {accountSlot ?? <AvailableToSpendCard clubId={clubId} memberId={memberId} club={club} />}
            <ul className="member-pilot-account-links">
              <li><Link to="/my-account">Membership &amp; statement<span>View account <ChevronRight /></span></Link></li>
              <li><Link to="/my-account">Top up credit<span>Pay by card or EFT <ChevronRight /></span></Link></li>
              {(barEnabled ?? club?.honesty_bar_enabled) && <li><Link to="/honesty-bar">Bar / POS<span>Open your tab <ChevronRight /></span></Link></li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
