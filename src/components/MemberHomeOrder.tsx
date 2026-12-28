import { useLayoutEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpDown, ChevronDown, ChevronUp, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { applyOrder, visibleOnly, type MenuPrefs } from "@/lib/menu-order";

/** The parts of the member Home, in the order everyone starts with. A new part goes in this list, where it should first show. */
export const HOME_SECTIONS = [
  { id: "courts", name: "Court bookings", about: "Free courts, by time" },
  { id: "playing", name: "You’re playing in", about: "Tournaments and league, from 2 weeks before" },
  { id: "agenda", name: "Coming up for you", about: "Your games and events" },
  { id: "club", name: "At the club", about: "Events you can join" },
  { id: "account", name: "Account", about: "Your balance and lights" },
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number]["id"];

/** A member's own order. `available` leaves out what the club does not use. At least one part always shows. */
export function homeSections(available: HomeSection[], prefs: MenuPrefs) {
  const order = applyOrder(HOME_SECTIONS.map((section) => section.id).filter((id) => available.includes(id)), prefs.groups.sections, (id) => id);
  const shown = visibleOnly(order, prefs.hidden, (id) => id);
  return { order, shown: shown.length ? shown : order.slice(0, 1) };
}

/** "Change home order", at the bottom of Home. Every way of closing it keeps the choice. */
export function ChangeHomeOrder({ available, prefs, onSave }: { available: HomeSection[]; prefs: MenuPrefs; onSave: (prefs: MenuPrefs) => Promise<unknown> }) {
  const saved = homeSections(available, prefs);
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const moved = useRef<{ id: HomeSection; by: 1 | -1 } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const { order, shown } = draft ?? saved;

  // A row that moves takes the keyboard along. At the end of the list its other arrow is the one left.
  useLayoutEffect(() => {
    if (!moved.current) return;
    const { id, by } = moved.current;
    moved.current = null;
    const arrow = (way: number) => list.current?.querySelector<HTMLElement>(`[data-move="${id}${way}"]:enabled`);
    (arrow(by) ?? arrow(-by))?.focus();
  }, [draft]);

  const move = (id: HomeSection, by: 1 | -1) => {
    const next = [...order], at = next.indexOf(id);
    [next[at], next[at + by]] = [next[at + by], next[at]];
    moved.current = { id, by };
    setDraft({ order: next, shown: next.filter((other) => shown.includes(other)) });
  };
  const toggle = (id: HomeSection) => setDraft({ order, shown: order.filter((other) => (other === id) !== shown.includes(other)) });
  const close = () => {
    setDraft(null);
    if (order.join() === saved.order.join() && shown.join() === saved.shown.join()) return;
    // What the club does not use now keeps its own choice for later.
    const hidden = [...prefs.hidden.filter((id) => !order.some((other) => other === id)), ...order.filter((id) => !shown.includes(id))];
    onSave({ groups: { ...prefs.groups, sections: order }, hidden }).catch(() => toast.error("Your Home order was not saved. Please try again."));
  };

  return (
    <Dialog.Root open={!!draft} onOpenChange={(open) => open ? setDraft(saved) : close()}>
      <Dialog.Trigger className="member-pilot-order-open"><ArrowUpDown aria-hidden />Change home order</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-order">
          <div>
            <Dialog.Title>Home page</Dialog.Title>
            <Dialog.Close className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
            <Dialog.Description>Move the parts up or down, or untick what you don’t want on Home.</Dialog.Description>
          </div>
          <ol ref={list}>
            {order.map((id, at) => {
              const { name, about } = HOME_SECTIONS.find((section) => section.id === id)!;
              const on = shown.includes(id), first = shown[0] === id;
              return (
                <li key={id} className={cn(first && "is-first", !on && "is-off")}>
                  <label>
                    <input type="checkbox" checked={on} disabled={on && shown.length === 1} onChange={() => toggle(id)} aria-label={`Show ${name}`} />
                    <span><strong>{name}</strong>{!on ? "Hidden from Home" : first ? "First, at the top" : about}</span>
                  </label>
                  <button type="button" data-move={`${id}-1`} disabled={at === 0} onClick={() => move(id, -1)} aria-label={`Move ${name} up`}><ChevronUp aria-hidden /></button>
                  <button type="button" data-move={`${id}1`} disabled={at === order.length - 1} onClick={() => move(id, 1)} aria-label={`Move ${name} down`}><ChevronDown aria-hidden /></button>
                </li>
              );
            })}
          </ol>
          <Dialog.Close className="member-pilot-order-done">Done</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
