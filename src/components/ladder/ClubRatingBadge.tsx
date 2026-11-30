import type { ClubRatingDisplay } from "@/lib/ladder/club-rating-display";

export function ClubRatingBadge({ value }: { value?: ClubRatingDisplay | null }) {
  if (!value) return null;
  return (
    <span className="text-[10px] font-semibold tabular-nums shrink-0" title={value.provisional ? "Provisional club rating" : "Club rating"}>
      Rating {Math.round(value.rating)}{value.provisional ? "?" : ""}
    </span>
  );
}