import { useRef, useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useMemberFrame } from "@/lib/member-frame";

type Question = { title: string; text?: string; yes: string };

/**
 * "Are you sure?" for something a member can't simply undo. On member pages it is a window in the club's colours,
 * elsewhere the browser's own question. Put the returned window anywhere in the component, and await the answer.
 */
export function useAskFirst(): [(question: Question) => Promise<boolean>, ReactNode] {
  const memberPage = useMemberFrame();
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<(yes: boolean) => void>();
  const askedFrom = useRef<HTMLElement | null>(null);
  const close = (yes: boolean) => { setOpen(false); answer.current?.(yes); };

  const ask = (next: Question) => {
    if (!memberPage) return Promise.resolve(window.confirm([next.title, next.text].filter(Boolean).join(" ")));
    askedFrom.current = document.activeElement as HTMLElement | null;
    setQuestion(next);
    setOpen(true);
    return new Promise<boolean>((resolve) => { answer.current = resolve; });
  };

  return [ask, (
    <AlertDialog open={open} onOpenChange={(stay) => { if (!stay) close(false); }}>
      {/* Without a trigger of its own the window would leave the keyboard nowhere when it closes. */}
      <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); askedFrom.current?.focus(); }}>
        <AlertDialogHeader><AlertDialogTitle>{question?.title}</AlertDialogTitle></AlertDialogHeader>
        <AlertDialogDescription className={question?.text ? undefined : "sr-only"}>{question?.text || question?.title}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={() => close(true)}>{question?.yes}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )];
}
