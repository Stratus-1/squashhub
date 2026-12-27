import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { EMPTY_PREFS, normalisePrefs, type MenuPrefs } from "@/lib/menu-order";

const NO_CLUB = "00000000-0000-0000-0000-000000000000";

/** The last known order on this device: for while the saved one loads, and for when it can't. */
const remember = (key: unknown[], prefs: MenuPrefs) => { try { localStorage.setItem(key.join(":"), JSON.stringify(prefs)); } catch { /* only costs a jump when it loads */ } };
const remembered = (key: unknown[]) => { try { return normalisePrefs(JSON.parse(localStorage.getItem(key.join(":")) || "null")); } catch { return EMPTY_PREFS; } };

/** The signed-in user's own menu order/hidden items for one menu in one club. */
export function useMenuPrefs(menuKey: string, clubId?: string | null) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const club = clubId || NO_CLUB;
  const key = ["menu-prefs", user?.id, club, menuKey];
  const q = useQuery({
    queryKey: key,
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }): Promise<MenuPrefs> => {
      const { data, error } = await supabase.from("user_menu_preferences").select("item_order")
        .eq("user_id", user!.id).eq("club_id", club).eq("menu_key", menuKey).maybeSingle();
      if (error) throw error;
      const prefs = normalisePrefs(data?.item_order);
      if (!signal.aborted) remember(key, prefs); // overtaken by a new order: that one stays
      return prefs;
    },
  });
  /** While a newer order waits for its turn, that one is on screen and stays there. */
  const newest = () => qc.isMutating({ mutationKey: key }) === 1;
  const save = useMutation({
    // Without a connection it fails at once, instead of waiting without a word.
    networkMode: "always",
    // One at a time, in the order they were made, or an older order could be saved last.
    mutationKey: key,
    scope: { id: key.join(":") },
    // Show it at once. A list still on its way may not put the old order back.
    onMutate: async (prefs: MenuPrefs | null) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, prefs ?? EMPTY_PREFS);
    },
    // Not returned: the caller must hear of it now, not after the old order has loaded again.
    onError: () => { if (newest()) void qc.resetQueries({ queryKey: key }); },
    mutationFn: async (prefs: MenuPrefs | null) => {
      if (!user) throw new Error("Not signed in");
      if (!prefs) {
        const { error } = await supabase.from("user_menu_preferences").delete()
          .eq("user_id", user.id).eq("club_id", club).eq("menu_key", menuKey);
        if (error) throw error;
        return EMPTY_PREFS;
      }
      const { error } = await supabase.from("user_menu_preferences").upsert(
        { user_id: user.id, club_id: club, menu_key: menuKey, item_order: prefs as never, updated_at: new Date().toISOString() },
        { onConflict: "user_id,club_id,menu_key" });
      if (error) throw error;
      return prefs;
    },
    onSuccess: async (prefs) => {
      await qc.cancelQueries({ queryKey: key }); // one that began before this was saved
      remember(key, prefs); // also when a newer order waits: that one may still fail
      if (newest()) qc.setQueryData(key, prefs);
    },
  });
  return { prefs: q.data ?? remembered(key), canEdit: !!user, save };
}
