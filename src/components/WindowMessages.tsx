import { toast, useSonner } from "sonner";

/** What was done, or why not, inside the open window: beside the button you tapped, not over the page. */
export function WindowMessages() {
  useSonner(); // draws again when a message comes or goes
  // The newest only. One with a button of its own stays a message on the page; index.css hides the others while a window is open.
  const said = toast.getToasts().flatMap((message) => "dismiss" in message || message.action || message.closeButton || message.jsx ? [] : [message]).slice(-1);
  return (
    <div className="member-pilot-said" role="status">
      {said.map(({ id, type, title, description }) => (
        <p key={id} className={type === "error" ? "is-error" : undefined}>
          {typeof title === "function" ? title() : title}
          {description && <small>{typeof description === "function" ? description() : description}</small>}
        </p>
      ))}
    </div>
  );
}
