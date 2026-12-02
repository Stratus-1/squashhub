import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Eye, EyeOff, ExternalLink, FileText, FolderPlus, Loader2, Pencil, Sparkles, Trash2, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  useClubDocumentCategories, useClubDocumentMutations, useClubDocuments, openClubDocument,
} from "@/hooks/use-club-documents";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ConstitutionSummaryCard } from "@/components/club-admin/ConstitutionSummaryCard";
import {
  CLUB_LIBRARY_MAX_BYTES, documentMetaLine, groupByCategory, isDocumentVisibleToMembers, titleFromFileName,
  type ClubDocument, type ClubDocumentCategory,
} from "@/lib/club-documents";

type UploadDraft = { file: File; title: string; categoryId: string; membersVisible: boolean; documentDate: string };

export function ClubDocumentsLibrary({ clubId }: { clubId: string }) {
  const { data: categories = [], isLoading: catsLoading } = useClubDocumentCategories(clubId);
  const { data: documents = [], isLoading: docsLoading } = useClubDocuments(clubId);
  const m = useClubDocumentMutations(clubId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingCategory, setPendingCategory] = useState<string | null>(null);
  const [draft, setDraft] = useState<UploadDraft | null>(null);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [renameCat, setRenameCat] = useState<ClubDocumentCategory | null>(null);
  const [editDoc, setEditDoc] = useState<ClubDocument | null>(null);
  const [confirmDoc, setConfirmDoc] = useState<ClubDocument | null>(null);
  const [confirmCat, setConfirmCat] = useState<ClubDocumentCategory | null>(null);
  const [editOriginalDescription, setEditOriginalDescription] = useState<string>("");
  // Documents Lovable AI is currently describing.
  const [describing, setDescribing] = useState<Set<string>>(new Set());
  // Constitutions being read for the summary (started right after upload).
  const [readingConstitution, setReadingConstitution] = useState<Set<string>>(new Set());
  const qc = useQueryClient();

  const readConstitution = async (id: string) => {
    setReadingConstitution((prev) => new Set(prev).add(id));
    qc.invalidateQueries({ queryKey: ["club-constitution", clubId] });
    try {
      await supabase.functions.invoke("club-constitution-extract", { body: { document_id: id } });
    } catch { /* the summary card shows what went wrong */ }
    setReadingConstitution((prev) => { const next = new Set(prev); next.delete(id); return next; });
    qc.invalidateQueries({ queryKey: ["club-constitution", clubId] });
  };

  const describeDoc = async (id: string, force = false) => {
    setDescribing((prev) => new Set(prev).add(id));
    try {
      const res = await m.describe.mutateAsync({ id, force });
      if (force) toast.success("New AI description written");
      return res;
    } catch (err: any) {
      toast.error(err?.message || "AI could not describe this document");
      return null;
    } finally {
      setDescribing((prev) => { const next = new Set(prev); next.delete(id); return next; });
    }
  };

  const groups = useMemo(() => groupByCategory(categories, documents), [categories, documents]);
  const sharedCount = documents.filter((d) =>
    isDocumentVisibleToMembers(d, categories.find((c) => c.id === d.category_id))).length;

  const pickFile = (categoryId: string | null) => {
    setPendingCategory(categoryId);
    fileRef.current?.click();
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > CLUB_LIBRARY_MAX_BYTES) {
      toast.error("Documents must be under 20MB");
      return;
    }
    const categoryId = pendingCategory || categories[0]?.id || "";
    setDraft({
      file,
      title: titleFromFileName(file.name),
      categoryId,
      // New uploads follow their category: a members-visible category shares the document by default.
      membersVisible: !!categories.find((c) => c.id === categoryId)?.members_visible,
      documentDate: "",
    });
  };

  const run = async (p: Promise<unknown>, ok: string) => {
    try { await p; toast.success(ok); return true; }
    catch (err: any) { toast.error(err?.message || "Something went wrong"); return false; }
  };

  const doUpload = async () => {
    if (!draft || !draft.title.trim() || !draft.categoryId) return;
    try {
      const id = await m.upload.mutateAsync(draft);
      toast.success(draft.membersVisible ? "Document uploaded and shared with members" : "Document uploaded (hidden from members)");
      setDraft(null);
      // Description is written in the background; the list shows progress.
      void describeDoc(id);
      // A constitution is also read for its key clauses (summary above the list).
      if (categories.find((c) => c.id === draft.categoryId)?.standard_key === "constitution") void readConstitution(id);
    } catch (err: any) {
      toast.error(err?.message || "Something went wrong");
    }
  };

  const open = async (doc: ClubDocument) => {
    if (!(await openClubDocument(doc))) toast.error("Could not open document");
  };

  if (catsLoading || docsLoading) {
    return <Card className="p-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></Card>;
  }

  return (
    <Card className="p-4 md:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-sm">Club documents</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
            Upload documents into categories. Members only see a document when both the document and its
            category are switched to <span className="font-medium text-foreground">Visible to members</span>.
            {" "}{sharedCount} of {documents.length} document{documents.length === 1 ? "" : "s"} shared.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { setNewCatName(""); setNewCatOpen(true); }}>
            <FolderPlus className="w-3.5 h-3.5 mr-1" /> New category
          </Button>
          <Button size="sm" onClick={() => pickFile(null)} disabled={categories.length === 0}>
            <Upload className="w-3.5 h-3.5 mr-1" /> Upload document
          </Button>
        </div>
      </div>
      <input ref={fileRef} type="file" className="hidden" onChange={onFile}
        accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" />

      <ConstitutionSummaryCard clubId={clubId} readingIds={readingConstitution} />

      <div className="space-y-3">
        {groups.map(({ category, documents: docs }) => (
          <div key={category.id} className="rounded-lg border border-border">
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
              <span className="font-semibold text-[13px]">{category.name}</span>
              <Badge variant="outline" className="h-5 text-[10px]">{docs.length}</Badge>
              {category.standard_key && <Badge variant="secondary" className="h-5 text-[10px]">Standard</Badge>}
              <div className="ml-auto flex items-center gap-1">
                <div className="flex items-center gap-1.5 mr-1">
                  <Switch
                    id={`cat-vis-${category.id}`}
                    checked={category.members_visible}
                    onCheckedChange={(v) => run(m.updateCategory.mutateAsync({ id: category.id, members_visible: v }),
                      v ? `"${category.name}" visible to members` : `"${category.name}" hidden from members`)}
                  />
                  <Label htmlFor={`cat-vis-${category.id}`} className="text-[11px] font-normal cursor-pointer">
                    {category.members_visible ? "Visible to members" : "Hidden from members"}
                  </Label>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7" title="Upload into this category" onClick={() => pickFile(category.id)}>
                  <Upload className="w-3.5 h-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" title="Rename category" onClick={() => setRenameCat(category)}>
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                {!category.standard_key && (
                  <Button size="icon" variant="ghost" className="h-7 w-7" title="Remove category" onClick={() => setConfirmCat(category)}>
                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            </div>
            {docs.length === 0 ? (
              <p className="px-3 py-2.5 text-[11px] text-muted-foreground italic">No documents yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {docs.map((doc) => {
                  const seen = isDocumentVisibleToMembers(doc, category);
                  return (
                    <li key={doc.id} className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:gap-2">
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                      <FileText className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />
                      <button type="button" onClick={() => open(doc)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-[13px] hover:underline">{doc.title}</span>
                        {describing.has(doc.id) ? (
                          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Loader2 className="w-3 h-3 animate-spin" /> Description being generated…
                          </span>
                        ) : doc.description ? (
                          <span className="block text-[11px] text-muted-foreground line-clamp-2">{doc.description}</span>
                        ) : null}
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {documentMetaLine(doc)}
                          {doc.members_visible && !category.members_visible ? " · category hidden, so members can't see it" : ""}
                        </span>
                      </button>
                      </div>
                      <div className="flex shrink-0 items-center justify-end gap-2">
                      <Badge variant={seen ? "default" : "outline"} className="h-5 text-[10px] gap-1">
                        {seen ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {seen ? "Members see this" : "Admins only"}
                      </Badge>
                      <Switch
                        aria-label="Visible to members"
                        checked={doc.members_visible}
                        onCheckedChange={(v) => run(m.updateDocument.mutateAsync({ id: doc.id, members_visible: v }),
                          v ? "Document shared with members" : "Document hidden from members")}
                      />
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="View" aria-label="View" onClick={() => open(doc)}>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Download" aria-label="Download"
                        onClick={async () => { if (!(await openClubDocument(doc, { download: true }))) toast.error("Could not download document"); }}>
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Edit" onClick={() => { setEditDoc(doc); setEditOriginalDescription(doc.description ?? ""); }}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Remove" onClick={() => setConfirmDoc(doc)}>
                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Upload */}
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Upload document</DialogTitle>
            <DialogDescription className="text-xs truncate">{draft?.file.name}</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Title</Label>
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <Select value={draft.categoryId} onValueChange={(v) => setDraft({ ...draft, categoryId: v, membersVisible: !!categories.find((c) => c.id === v)?.members_visible })}>
                  <SelectTrigger><SelectValue placeholder="Choose a category" /></SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Date of document (optional)</Label>
                <Input type="date" value={draft.documentDate} onChange={(e) => setDraft({ ...draft, documentDate: e.target.value })} className="w-44" />
                <p className="text-[11px] text-muted-foreground">Leave blank and the date will be read from the document. A short description is also generated after upload.</p>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="upload-visible" checked={draft.membersVisible}
                  onCheckedChange={(v) => setDraft({ ...draft, membersVisible: v })} />
                <Label htmlFor="upload-visible" className="text-xs font-normal cursor-pointer">Visible to members</Label>
              </div>
              {draft.membersVisible && !categories.find((c) => c.id === draft.categoryId)?.members_visible && (
                <p className="text-[11px] text-muted-foreground">This category is hidden, so members won't see it until the category is made visible.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
            <Button onClick={doUpload} disabled={m.upload.isPending || !draft?.title.trim() || !draft?.categoryId}>
              {m.upload.isPending ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1" />}
              Upload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New category */}
      <Dialog open={newCatOpen} onOpenChange={setNewCatOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New category</DialogTitle>
            <DialogDescription className="text-xs">For example "Committee minutes" or "Coaching".</DialogDescription>
          </DialogHeader>
          <Input autoFocus value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="Category name" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewCatOpen(false)}>Cancel</Button>
            <Button disabled={!newCatName.trim() || m.addCategory.isPending}
              onClick={async () => { if (await run(m.addCategory.mutateAsync(newCatName), "Category added")) setNewCatOpen(false); }}>
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename category */}
      <Dialog open={!!renameCat} onOpenChange={(o) => !o && setRenameCat(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Rename category</DialogTitle></DialogHeader>
          {renameCat && (
            <Input autoFocus value={renameCat.name} onChange={(e) => setRenameCat({ ...renameCat, name: e.target.value })} />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameCat(null)}>Cancel</Button>
            <Button disabled={!renameCat?.name.trim() || m.updateCategory.isPending}
              onClick={async () => {
                if (renameCat && await run(m.updateCategory.mutateAsync({ id: renameCat.id, name: renameCat.name.trim() }), "Category renamed")) setRenameCat(null);
              }}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit document */}
      <Dialog open={!!editDoc} onOpenChange={(o) => !o && setEditDoc(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit document</DialogTitle></DialogHeader>
          {editDoc && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Title</Label>
                <Input value={editDoc.title} onChange={(e) => setEditDoc({ ...editDoc, title: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <Select value={editDoc.category_id} onValueChange={(v) => setEditDoc({ ...editDoc, category_id: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs">Description</Label>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[11px]"
                    disabled={describing.has(editDoc.id)}
                    onClick={async () => {
                      const res = await describeDoc(editDoc.id, true);
                      if (res) {
                        setEditDoc((d) => d ? { ...d, description: res.description, document_date: res.document_date ?? d.document_date, description_source: "ai" } : d);
                        setEditOriginalDescription(res.description ?? "");
                      }
                    }}>
                    {describing.has(editDoc.id) ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Sparkles className="w-3 h-3 mr-1" />}
                    Write with AI
                  </Button>
                </div>
                <Textarea rows={4} value={editDoc.description ?? ""} placeholder="What is this document about?"
                  onChange={(e) => setEditDoc({ ...editDoc, description: e.target.value })} />
                {editDoc.description_source === "ai" && (editDoc.description ?? "") === editOriginalDescription && (
                  <p className="text-[10px] text-muted-foreground">Description generated — check it and edit if needed.</p>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Date of document</Label>
                <Input type="date" className="w-44" value={editDoc.document_date ?? ""}
                  onChange={(e) => setEditDoc({ ...editDoc, document_date: e.target.value || null })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDoc(null)}>Cancel</Button>
            <Button disabled={!editDoc?.title.trim() || m.updateDocument.isPending}
              onClick={async () => {
                if (!editDoc) return;
                const desc = (editDoc.description ?? "").trim();
                const descChanged = desc !== editOriginalDescription.trim();
                const patch = {
                  id: editDoc.id, title: editDoc.title.trim(), category_id: editDoc.category_id,
                  document_date: editDoc.document_date || null,
                  ...(descChanged ? { description: desc || null, description_source: desc ? "manual" as const : null } : {}),
                };
                if (await run(m.updateDocument.mutateAsync(patch), "Document updated")) setEditDoc(null);
              }}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDoc} onOpenChange={(o) => !o && setConfirmDoc(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove "{confirmDoc?.title}"?</AlertDialogTitle>
            <AlertDialogDescription>The file is deleted and nobody can open it any more.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDoc && run(m.deleteDocument.mutateAsync(confirmDoc), "Document removed")}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmCat} onOpenChange={(o) => !o && setConfirmCat(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove category "{confirmCat?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>Only empty categories can be removed. Move or remove its documents first.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmCat && run(m.deleteCategory.mutateAsync(confirmCat.id), "Category removed")}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
