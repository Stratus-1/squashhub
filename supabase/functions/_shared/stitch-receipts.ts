// Unified /payment receipts, never legacy /payments (which lists links only).
export const STITCH_RECEIPT_PATH = '/payment';
export type Receipt = { id: string; amount: number; paidAt: string; type: string; merchantReference?: string | null };
export function paidReceipt(raw: any): Receipt | null {
 if (!raw || !['PAID','SETTLED'].includes(raw.status) || !['SUBSCRIPTION','CONSENT'].includes(raw.type)
  || typeof raw.id !== 'string' || !raw.id.trim() || !Number.isInteger(raw.amount) || raw.amount<=0
  || typeof raw.paidAt !== 'string' || !Number.isFinite(Date.parse(raw.paidAt))) return null;
 return {id:raw.id,amount:raw.amount,paidAt:new Date(raw.paidAt).toISOString(),type:raw.type,merchantReference:raw.merchantReference};
}
export function receiptMandate(receipt: Receipt, mandates: any[], subscriptionId?: string) {
 const matches=mandates.filter(m=>subscriptionId ? m.stitch_mandate_id===subscriptionId :
  typeof receipt.merchantReference==='string' && receipt.merchantReference.endsWith('-'+m.id.slice(0,8)));
 return matches.length===1 ? matches[0] : null;
}
export async function readStitchReceipts(token: string, startTime: string) {
 const rows:any[]=[];const seen=new Set<string>();let cursor:string|undefined;
 for(let page=0;page<100;page++){
  const qs=new URLSearchParams({startTime,limit:'500'});if(cursor)qs.set('cursor',cursor);
  const res=await fetch(`https://express.stitch.money/api/v1${STITCH_RECEIPT_PATH}?${qs}`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw new Error(`Stitch receipt lookup refused (HTTP ${res.status})`);
  const body=await res.json();if(body.success===false||!Array.isArray(body.data?.payments))throw new Error('Invalid Stitch receipt list');
  for(const r of body.data.payments){if(!seen.has(r.id)){seen.add(r.id);rows.push(r);}}
  if(!body.pagination?.hasMore)return rows;
  const next=body.pagination?.nextCursor;if(!next||next===cursor)throw new Error('Incomplete Stitch receipt pagination');cursor=next;
 }
 throw new Error('Stitch receipt list exceeded safety limit');
}
export async function captureReceipt(db:any, mandate:any, receipt:Receipt){
 const {data,error}=await db.rpc('capture_stitch_receipt',{_mandate_id:mandate.id,_payment_id:receipt.id,_amount_cents:receipt.amount,_paid_at:receipt.paidAt});
 if(error||data?.ok!==true)throw new Error('Verified receipt could not be posted; retry required');
 return data;
}
