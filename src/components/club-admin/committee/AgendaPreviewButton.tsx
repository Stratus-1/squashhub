import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import { buildAgmAgendaPdf } from "@/lib/agm/agenda-pdf";
import type { AgendaItem } from "@/lib/agm/agenda";
import { useClubLetterhead } from "@/hooks/useClubLetterhead";
import { PdfPreviewDialog } from "./PdfPreviewDialog";

/** Preview (and download) of a saved agenda for people who can only read the meeting. */
export function AgendaPreviewButton({ clubId, title, meeting, items, documents }: {
  clubId: string; title: string; meeting: string; items: AgendaItem[]; documents: { name: string; item?: string }[];
}) {
  const [open, setOpen] = useState(false);
  const head = useClubLetterhead(clubId);
  if (!items.length) return null;
  return (
    <>
      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!head.ready} onClick={() => setOpen(true)}><Eye className="w-3.5 h-3.5 mr-1" />Preview agenda</Button>
      <PdfPreviewDialog open={open} onOpenChange={setOpen} title="Agenda preview" fileName={`${title.replace(/[^\w\-]+/g, "_")}_agenda.pdf`}
        source={() => buildAgmAgendaPdf({ clubName: head.clubName, logo: head.logo, title, meeting, items, documents }).output("blob")} />
    </>
  );
}
