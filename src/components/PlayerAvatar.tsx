import { useState } from "react";
import { normaliseGender } from "@/lib/leagues/category";
import { cn } from "@/lib/utils";

/** A person without a picture: a woman when the member's record says so, else a man. */
export function PersonOutline({ gender, className }: { gender?: string | null; className?: string }) {
  const woman = normaliseGender(gender) === "female";
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden data-person={woman ? "woman" : "man"}>
      {woman ? <>
        <path fill="currentColor" stroke="none" fillRule="evenodd" d="M12 2.5C8.6 2.5 6.5 4.9 6.5 8c0 2.3-.3 4.1-1.5 5.6h14c-1.2-1.5-1.5-3.3-1.5-5.6 0-3.1-2.1-5.5-5.5-5.5zM12 5.4a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4z" />
        <path d="M4.5 20.8c.6-2.8 3.5-4.3 7.5-4.3s6.9 1.5 7.5 4.3" />
      </> : <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.6-4 3.5-6 7.5-6s6.9 2 7.5 6" /></>}
    </svg>
  );
}

interface PlayerAvatarProps {
  initials?: string;
  /** Give the member's gender, null when unknown, to draw a person instead of the initials. */
  gender?: string | null;
  rank?: number | null;
  size?: "sm" | "md" | "lg";
  avatarUrl?: string | null;
}

export function PlayerAvatar({ initials, gender, rank, size = "md", avatarUrl }: PlayerAvatarProps) {
  const sizeClasses = {
    sm: "w-8 h-8 text-xs",
    md: "w-10 h-10 text-sm",
    lg: "w-14 h-14 text-lg",
  };

  const [imgError, setImgError] = useState(false);
  const showImage = !!avatarUrl && !imgError;

  return (
    <div className="relative">
      <div className={cn(
        "rounded-full bg-primary flex items-center justify-center font-heading font-bold text-primary-foreground",
        sizeClasses[size]
      )}>
        {showImage ? (
          <img
            src={avatarUrl!}
            alt=""
            className="w-full h-full rounded-full object-cover"
            onError={() => setImgError(true)}
            loading="lazy"
          />
        ) : (
          gender === undefined ? initials : <PersonOutline gender={gender} className="w-3/5 h-3/5" />
        )}
      </div>
      {rank && (
        <span className="absolute -bottom-1 -right-1 bg-accent text-accent-foreground text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-card">
          {rank}
        </span>
      )}
    </div>
  );
}
