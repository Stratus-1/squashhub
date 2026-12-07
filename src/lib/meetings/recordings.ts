/** Limits for meeting recordings (pure). One recording part must stay small enough to be written up in one go. */
export const MAX_RECORDING_MB = 25;
/** In-app recording starts a new part after this long, so a long meeting never exceeds the size limit. */
export const RECORDING_PART_MINUTES = 20;
/** A voice note on one agenda point is a quick summary of the decisions, not the discussion. */
export const VOICE_NOTE_MAX_MINUTES = 3;
export const RECORDING_ACCEPT = "audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.webm,.ogg,.aac,.mp4";

/** Why a file cannot be used as a meeting recording, or null when it can. */
export function recordingProblem(file: { size: number; type?: string; name?: string }): string | null {
  if (!file.size) return "This recording is empty";
  if (file.size > MAX_RECORDING_MB * 1024 * 1024) {
    return `This recording is larger than ${MAX_RECORDING_MB} MB. Record per agenda point, or split a long meeting into shorter recordings.`;
  }
  const type = (file.type || "").toLowerCase();
  const ext = (file.name || "").toLowerCase().split(".").pop() || "";
  if (!(type.startsWith("audio/") || type === "video/mp4" || type === "video/webm" || ["m4a", "mp3", "wav", "webm", "ogg", "aac", "mp4"].includes(ext))) {
    return "Choose a sound recording (for example m4a, mp3, wav or webm)";
  }
  return null;
}
