import { FunctionsHttpError } from "@supabase/supabase-js";

/** The backend's own explanation for a failed call, instead of the generic "non-2xx" text. */
export async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body?.error) return String(body.error);
    } catch { /* not JSON */ }
  }
  return (error as any)?.message || fallback;
}
