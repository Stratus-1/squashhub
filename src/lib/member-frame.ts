import { createContext, useContext } from "react";

/** True on a member's page, false for staff (`isAdminPage`) and for associations. Windows and menus are drawn outside the page; this tells them its design. */
export const MemberFrame = createContext(false);
export const useMemberFrame = () => useContext(MemberFrame);

/** The pages in the bottom bar: that bar leads back, so they need no arrow. */
export const isMemberTab = (path: string) => /^\/(|bookings|honesty-bar|my-account|more)$/.test(path);
/** Club Admin, the counter of the bar and the match-day screens of officials have their own design. */
export const isAdminPage = (path: string) => /^\/(club-admin|admin|md)(\/|$)|\/counter$/.test(path);
