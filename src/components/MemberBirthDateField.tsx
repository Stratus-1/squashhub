import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dobFromSaId } from "@/lib/sa-id-dob";

export type MemberBirthDateHandle = { save: () => Promise<void> };

type Info = { on_record: boolean; age: number | null; date_of_birth: string | null; can_store: boolean };

/**
 * Date of birth for a member. The member sees their own date; a club official only
 * sees the age and can enter or replace the date. Filled from the ID number (full, or
 * first 6 digits) when one is typed. Saved by the parent form through `ref.save()`.
 */
export const MemberBirthDateField = forwardRef<MemberBirthDateHandle, { memberId?: string | null; idNumber: string; disabled?: boolean }>(
  function MemberBirthDateField({ memberId, idNumber, disabled }, ref) {
    const qc = useQueryClient();
    const { data: info } = useQuery({
      queryKey: ["member-birth-date", memberId],
      queryFn: async () => {
        const { data, error } = await (supabase as any).rpc("member_birth_date_get", { p_member_id: memberId });
        if (error) throw error;
        return data as Info;
      },
      enabled: !!memberId,
    });
    const [value, setValue] = useState("");
    const typed = useRef(false);

    useEffect(() => { typed.current = false; setValue(info?.date_of_birth || ""); }, [memberId, info?.date_of_birth]);

    // Fill from the ID number unless the person typed a date themselves or one is already shown.
    const fromId = dobFromSaId(idNumber);
    useEffect(() => {
      if (!fromId || typed.current || info?.date_of_birth) return;
      setValue(fromId);
    }, [fromId, info?.date_of_birth]);

    useImperativeHandle(ref, () => ({
      save: async () => {
        if (!memberId || !value || value === (info?.date_of_birth || "")) return;
        // A date read from the ID number only fills an empty birth date; a typed one replaces it.
        const { error } = await (supabase as any).rpc("member_birth_date_set", { p_member_id: memberId, p_dob: value, p_replace: typed.current });
        if (error) throw error;
        qc.invalidateQueries({ queryKey: ["member-birth-date", memberId] });
        qc.invalidateQueries({ queryKey: ["club-fee-age-check"] });
        qc.invalidateQueries({ queryKey: ["club-fee-age-moves"] });
      },
    }), [memberId, value, info?.date_of_birth, qc]);

    if (!memberId) return null;
    const hiddenOnRecord = !!info?.on_record && !info?.date_of_birth;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`dob-${memberId}`}>Date of birth</Label>
        <Input id={`dob-${memberId}`} type="date" value={value} disabled={disabled || info?.can_store === false}
          max={new Date().toISOString().slice(0, 10)}
          onChange={e => { typed.current = true; setValue(e.target.value); }} />
        <p className="text-xs text-muted-foreground">
          {info?.can_store === false
            ? "Enter the first 6 digits of the ID number instead; this member has no player record yet."
            : hiddenOnRecord
              ? `On record${info?.age != null ? ` (age ${info.age})` : ""}. The date is private; enter a date only to replace it.`
              : "Filled in from the ID number when one is entered. Kept private: others only see the age."}
        </p>
      </div>
    );
  },
);
