import { toast } from "sonner";
import { BleTapNeededError } from "@/lib/shelly-ble";

/**
 * Shows a "Use Bluetooth" button when the browser needs a fresh tap before it
 * will list nearby devices. Returns false for any other error.
 */
export function offerBleRetry(e: unknown, successMessage: string, onSuccess?: () => void): boolean {
  if (!(e instanceof BleTapNeededError) || !e.retry) return false;
  const retry = e.retry;
  toast.error(e.message, {
    duration: 30000,
    action: {
      label: "Use Bluetooth",
      onClick: () => {
        // The tap closes the message, so show that the attempt is running.
        const progress = toast.loading("Connecting over Bluetooth… pick the Shelly in the list, then wait a few seconds.");
        retry()
          .finally(() => toast.dismiss(progress))
          .then(() => {
            toast.success(successMessage);
            onSuccess?.();
          })
          .catch((err) => {
            if (!offerBleRetry(err, successMessage, onSuccess)) {
              toast.error(err instanceof Error ? err.message : "Bluetooth failed");
            }
          });
      },
    },
  });
  return true;
}
