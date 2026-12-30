import type { ReactNode } from "react";

/** A few large numbers with their names, for the member design. */
export function MemberFigures({ items }: { items: { label: string; value: ReactNode }[] }) {
  return <dl className="member-figures">{items.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
