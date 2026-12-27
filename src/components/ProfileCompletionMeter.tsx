import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserCog, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { useMyClub, useMyClubMember } from "@/hooks/use-club";
import { useClubContext } from "@/contexts/ClubContext";
import { HomeNotice } from "@/components/MemberHomeNotices";

interface ProfileCompletionMeterProps {
  profile: {
    name?: string | null;
    phone?: string | null;
  } | null;
  onAction?: (action: "edit" | "face") => void;
  notice?: boolean;
}

/**
 * Asks for missing member details, and for face enrolment if the club requires it.
 *
 * Only ask for what the member can put right in the form this opens, or the reminder never goes away:
 *  - Read the record the form saves (`club_members`). The login's own `profiles` row is only a fallback, as in the form.
 *  - Not the member number or fee category: the database keeps the club's value when a member changes them.
 *  - Not the address or ID number, which the form calls optional. MemberBirthDateGate asks for the date of birth.
 * `notice` shows it as one of the member Home's short notices; hidden, it stays hidden until something else is missing.
 */
export function ProfileCompletionMeter({ profile, onAction, notice = false }: ProfileCompletionMeterProps) {
  const [dismissed, setDismissed] = useState(false);
  const { data: clubData } = useMyClub();
  const { data: member } = useMyClubMember();
  const { club: ctxClub } = useClubContext();

  if (!profile || dismissed || !member?.id) return null;

  const name = (member.name || profile.name || "").trim();
  const missing = [
    (!name || name === "New Player") && "your name",
    !(member.phone || profile.phone || "").trim() && "mobile number",
    !member.gender && "gender group",
  ].filter(Boolean);
  const isFaceOnly = !missing.length;
  if (isFaceOnly && (member.avatar_url || !(clubData?.club || ctxClub)?.face_enrolment_required)) return null;

  const title = isFaceOnly ? "Enrol your face" : "Complete your profile";
  const detail = isFaceOnly ? "Needed for court access" : `Missing: ${missing.join(", ")}`;
  const act = () => onAction?.(isFaceOnly ? "face" : "edit");

  if (notice) return (
    <HomeNotice id={`profile:${missing.join() || "face"}`} priority={6} title={title} detail={detail}>
      <button type="button" className="is-yes" onClick={act}>{isFaceOnly ? "Enrol" : "Add"}</button>
    </HomeNotice>
  );

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -5 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, height: 0 }}
      >
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center flex-shrink-0">
                <UserCog className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold leading-tight font-heading">
                  {title}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {detail}
                </p>
                <div className="flex gap-2 mt-2">
                  <Button
                    size="sm"
                    className="h-7 text-xs"
                    onClick={act}
                  >
                    {isFaceOnly ? "Enrol face" : "Complete profile"}
                  </Button>
                </div>
              </div>
              <button
                className="text-muted-foreground hover:text-foreground p-1 -mr-1 -mt-1"
                onClick={() => setDismissed(true)}
                aria-label="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </AnimatePresence>
  );
}
