import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { CLUB_DOCUMENTS_BUCKET } from "@/lib/club-rules";
import { libraryFilePath } from "@/lib/club-documents";
import type { AfsFormat, AfsPriorYear } from "@/lib/finance/afs/afs-figures";
import type { AfsSectionsConfig, AfsSettings } from "@/lib/finance/afs/afs-template";

export interface AfsTemplate {
  settings: AfsSettings;
  sections: AfsSectionsConfig;
  account_mapping: Record<string, string>;
  prior_figures: Record<string, AfsPriorYear>;
}
export interface AfsPublished { id: string; year_end: string; version: number; format: AfsFormat; approved_name: string | null; approved_at: string; document_id: string | null }

const EMPTY: AfsTemplate = { settings: {}, sections: {}, account_mapping: {}, prior_figures: {} };

/** The club's statement template; a club that never opened it gets the standard one. */
export function useAfsTemplate(clubId?: string) {
  return useQuery({
    queryKey: ["afs-template", clubId],
    enabled: !!clubId,
    queryFn: async (): Promise<AfsTemplate> => {
      const { data, error } = await fromExt("club_afs_templates").select("settings, sections, account_mapping, prior_figures").eq("club_id", clubId).maybeSingle();
      if (error) throw error;
      return { ...EMPTY, ...((data as Partial<AfsTemplate>) ?? {}) };
    },
  });
}

export function useSaveAfsTemplate(clubId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<AfsTemplate>) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await fromExt("club_afs_templates").upsert({ club_id: clubId, ...patch, updated_by: auth.user?.id ?? null }, { onConflict: "club_id" });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["afs-template", clubId] }),
  });
}

export function useAfsPublished(clubId?: string) {
  return useQuery({
    queryKey: ["afs-published", clubId],
    enabled: !!clubId,
    queryFn: async (): Promise<AfsPublished[]> => {
      const { data, error } = await fromExt("club_afs_statements").select("id, year_end, version, format, approved_name, approved_at, document_id").eq("club_id", clubId).order("year_end", { ascending: false }).order("version", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AfsPublished[];
    },
  });
}

/** Current office bearers: default committee list and the Chairman who signs. */
export function useAfsCommittee(clubId?: string) {
  return useQuery({
    queryKey: ["afs-committee", clubId],
    enabled: !!clubId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: offices } = await fromExt("club_offices").select("office, club_member_id, started_at").eq("club_id", clubId).is("ended_at", null).order("started_at");
      const ids = [...new Set(((offices ?? []) as any[]).map(o => o.club_member_id).filter(Boolean))];
      if (!ids.length) return { names: [] as string[], chairman: "" };
      const { data: members } = await supabase.from("club_members").select("id, name").eq("club_id", clubId!).in("id", ids);
      const nameOf = (id: string) => ((members ?? []) as any[]).find(m => m.id === id)?.name?.trim() || "";
      const chair = ((offices ?? []) as any[]).find(o => o.office === "chairman");
      const chairman = chair ? nameOf(chair.club_member_id) : "";
      const names = [...new Set([chairman, ...ids.map(nameOf)].filter(Boolean))];
      return { names, chairman };
    },
  });
}

/** Files the approved PDF under Documents → Financial reports and freezes that version. */
export function usePublishAfs(clubId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { pdf: Uint8Array; title: string; fileName: string; yearEnd: string; format: AfsFormat; snapshot: unknown; approvedName: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Please log in again to publish.");
      const { data: cat, error: catErr } = await fromExt("club_document_categories").select("id").eq("club_id", clubId).eq("standard_key", "financial").maybeSingle();
      if (catErr) throw catErr;
      if (!cat) throw new Error("This club has no “Financial reports” category under Documents yet.");
      const { data: last } = await fromExt("club_afs_statements").select("version").eq("club_id", clubId).eq("year_end", args.yearEnd).order("version", { ascending: false }).limit(1);
      const version = Number((last as any[])?.[0]?.version ?? 0) + 1;
      const id = crypto.randomUUID();
      const path = libraryFilePath(clubId!, args.fileName, id);
      const file = new Blob([args.pdf as BlobPart], { type: "application/pdf" });
      const { error: upErr } = await supabase.storage.from(CLUB_DOCUMENTS_BUCKET).upload(path, file, { upsert: false, contentType: "application/pdf" });
      if (upErr) throw new Error("Only the Chairman, Secretary or a club admin can file documents for members.");
      const undo = async () => {
        await fromExt("club_documents").delete().eq("id", id);
        await supabase.storage.from(CLUB_DOCUMENTS_BUCKET).remove([path]).catch(() => null);
      };
      const { error: docErr } = await fromExt("club_documents").insert({
        id, club_id: clubId, category_id: (cat as any).id, title: version > 1 ? `${args.title} (version ${version})` : args.title,
        file_path: path, file_name: args.fileName, mime_type: "application/pdf", size_bytes: file.size, members_visible: true,
        document_date: new Date().toISOString().slice(0, 10), description: "Approved by the committee and generated from the club's ledger in SquashHub.", description_source: "manual",
      });
      if (docErr) { await undo(); throw docErr; }
      const { error } = await fromExt("club_afs_statements").insert({
        club_id: clubId, year_end: args.yearEnd, version, format: args.format, snapshot: args.snapshot,
        approved_name: args.approvedName || null, document_id: id, created_by: auth.user.id,
      });
      if (error) { await undo(); throw error; }
      return version;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["afs-published", clubId] });
      qc.invalidateQueries({ queryKey: ["club-documents", clubId] });
    },
  });
}
