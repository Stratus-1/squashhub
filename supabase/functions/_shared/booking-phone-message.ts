/** Trusted booking workers only. Provider acceptance and the existing send log trigger determine billing. */
export async function sendBookingPhoneMessage(o: { url: string; key: string; clubId: string; bookingId: string; kind: "confirmation" | "reminder"; channel: "sms" | "whatsapp"; memberIds: string[]; text: string }) {
  const response = await fetch(`${o.url}/functions/v1/send-${o.channel}`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${o.key}` },
    body: JSON.stringify({ club_id: o.clubId, booking_id: o.bookingId, booking_message_kind: o.kind, recipients: o.memberIds.map(member_id => ({ member_id })), body: o.text, kind: o.kind === "reminder" ? "booking_reminder" : "confirmation", ...(o.channel === "whatsapp" ? { category: "utility", template_key: "club_notice", template_variables: { message: o.text } } : {}) }),
  });
  if (!response.ok) throw new Error(`Booking ${o.channel} delivery refused (${response.status})`);
  return await response.json();
}
