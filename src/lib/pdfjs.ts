/** Load pdf.js with a Vite-bundled worker, never a bare .mjs asset URL. */
export async function getPdfjs() {
  const pdfjs: any = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    const { default: PdfWorker } = await import("pdfjs-dist/build/pdf.worker.mjs?worker");
    pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  return pdfjs;
}
