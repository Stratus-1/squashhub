import type { ClubRatingDisplay } from "@/lib/ladder/club-rating-display";

export function ClubRatingBadge({ value }: { value?: ClubRatingDisplay | null }) {
  if (!value) return null;
  return (
    <span className="text-[0.6875rem] leading-tight font-normal text-primary dark:text-accent tabular-nums shrink-0" title={value.provisional ? "Provisional club rating" : "Club rating"}>
      Rating {Math.round(value.rating)}{value.provisional ? "?" : ""}
    </span>
  );
}