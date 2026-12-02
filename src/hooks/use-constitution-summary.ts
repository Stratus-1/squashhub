import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { currentSummary, type ConstitutionClause, type ConstitutionSummary } from "@/lib/constitution-summary";

export interface ConstitutionDocument {
  id: string;
  title: string;
  file_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

const key = (clubId?: string | null) => ["club-constitution", clubId ?? null];

/** The club's constitution documents (Documents → Constitution & amendments) and their summaries. */
export function useClubConstitution(clubId?: string | null, enabled = true) {
  return useQuery({
    queryKey: key(clubId),
    enabled: !!clubId && enabled,
    queryFn: async () => {
      const { data: cat } = await fromExt("club_document_categories")
        .select("id").eq("club_id", clubId).eq("standard_key", "constitution").maybeSingle();
      let documents: ConstitutionDocument[] = [];
      if (cat?.id) {
        const { data } = await fromExt("club_documents")
          .select("id, title, file_path, file_name, mime_type, size_bytes, created_at")
          .eq("club_id", clubId).eq("category_id", cat.id).order("created_at", { ascending: false });
        documents = (data || []) as ConstitutionDocument[];
      }
      const { data: sums } = await fromExt("club_constitution_summaries")
        .select("id, club_id, document_id, status, clauses, financial_year_end_month, error, extracted_at, confirmed_at")
        .eq("club_id", clubId);
      const summaries = ((sums || []) as ConstitutionSummary[]).map((s) => ({ ...s, clauses: Array.isArray(s.clauses) ? s.clauses : [] }));
      return {
        categoryId: (cat?.id as string | undefined) ?? null,
        documents,
        summaries,
        /** Newest constitution document, summarised or not. */
        latest: documents[0] ?? null,
        current: currentSummary(documents, summaries),
      };
    },
  });
}

export function useConstitutionMutations(clubId?: string | null) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: key(clubId) });

  /** Reads the document and lists its clauses. */
  const extract = useMutation({
    mutationFn: async (args: { documentId: string; force?: boolean }) => {
      const { data, error } = await supabase.functions.invoke("club-constitution-extract", {
        body: { document_id: args.documentId, force: !!args.force },
      });
      if (error) {
        let msg = "The constitution could not be read";
        try { const b = await (error as any).context?.json?.(); if (b?.error) msg = b.error; } catch { /* keep default */ }
        throw new Error(msg);
      }
      return data;
    },
    onSettled: refresh,
  });

  const saveClauses = useMutation({
    mutationFn: async (args: { summaryId: string; clauses: ConstitutionClause[] }) => {
      const { error } = await fromExt("club_constitution_summaries")
        .update({ clauses: args.clauses, updated_at: new Date().toISOString() }).eq("id", args.summaryId);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const confirm = useMutation({
    mutationFn: async (summaryId: string) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await fromExt("club_constitution_summaries")
        .update({ confirmed_at: new Date().toISOString(), confirmed_by: u?.user?.id ?? null, updated_at: new Date().toISOString() })
        .eq("id", summaryId);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { extract, saveClauses, confirm };
}
