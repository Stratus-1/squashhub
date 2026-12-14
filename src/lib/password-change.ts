/** Checks a new password typed in the profile before it is saved. Returns the message to show, or null when it is acceptable. */
export const MIN_PASSWORD_LENGTH = 8;

export function passwordChangeError(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}
