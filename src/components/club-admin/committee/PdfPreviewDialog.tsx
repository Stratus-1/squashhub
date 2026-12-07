import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";

async function getPdfjs() {
  const pdfjs: any = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  return pdfjs;
}

type Props = {
  open: boolean; onOpenChange: (open: boolean) => void; title: string;
  /** The exact PDF that Download saves; the preview draws its pages, so the two cannot differ. */
  source: () => Promise<Blob> | Blob;
  fileName: string;
};

/** Shows a PDF page by page exactly as it will download, with a Download button for the same file. */
export function PdfPreviewDialog({ open, onOpenChange, title, source, fileName }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const sourceRef = useRef(source);
  sourceRef.current = source;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState("loading"); setBlob(null);
    (async () => {
      try {
        const file = await sourceRef.current();
        const pdfjs = await getPdfjs();
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const canvases: HTMLCanvasElement[] = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width; canvas.height = viewport.height;
          canvas.className = "w-full h-auto bg-white shadow rounded-sm";
          canvas.setAttribute("aria-label", `Page ${p} of ${pdf.numPages}`);
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport, canvas }).promise;
          canvases.push(canvas);
        }
        if (cancelled) return;
        holder.current?.replaceChildren(...canvases);
        setBlob(file); setState("ready");
      } catch { if (!cancelled) setState("failed"); }
    })();
    return () => { cancelled = true; };
  }, [open]);

  const download = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[96vw] max-h-[92vh] flex flex-col gap-2 p-3 sm:p-4">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-sm">{title}</DialogTitle>
          <DialogDescription className="text-xs">This is the document exactly as it downloads.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 min-h-[200px] overflow-y-auto rounded border border-border bg-muted p-2 sm:p-3">
          {state === "loading" && <p className="text-xs text-muted-foreground flex items-center gap-1.5 p-4"><Loader2 className="w-3.5 h-3.5 animate-spin" />Preparing the preview…</p>}
          {state === "failed" && <p className="text-xs text-destructive p-4">The preview could not be shown. Please try again.</p>}
          <div ref={holder} className="space-y-3 max-w-[720px] mx-auto" />
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button size="sm" disabled={state !== "ready"} onClick={download}><Download className="w-3.5 h-3.5 mr-1" />Download PDF</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
