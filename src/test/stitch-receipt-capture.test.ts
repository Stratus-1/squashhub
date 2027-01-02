import {describe,it,expect} from 'vitest';
import {paidReceipt,receiptMandate,readStitchReceipts,STITCH_RECEIPT_PATH} from '../../supabase/functions/_shared/stitch-receipts';
import {vi} from 'vitest';
import {paymentRow} from '../../supabase/functions/gateway-report-sync/rows';
const raw={id:'receipt-1',amount:23500,paidAt:'2027-01-01T09:07:25Z',type:'SUBSCRIPTION',status:'PAID',merchantReference:'USC-1dbbb86a'};
describe('Stitch successful recurring receipt recovery',()=>{
 it('reads the unified payment endpoint, not the links-only alias',()=>expect(STITCH_RECEIPT_PATH).toBe('/payment'));
 it('the Treasurer report retains settled recurring receipts',()=>expect(paymentRow({...raw,status:'SETTLED'})?.amount_cents).toBe(23500));
 it('captures Paid without waiting for settlement',()=>expect(paidReceipt(raw)?.amount).toBe(23500));
 it('accepts Settled receipts for missed-confirmation recovery',()=>expect(paidReceipt({...raw,status:'SETTLED'})?.id).toBe('receipt-1'));
 it('never captures pending or failed money',()=>{expect(paidReceipt({...raw,status:'FAILED'})).toBeNull();expect(paidReceipt({...raw,status:'PENDING'})).toBeNull();});
 it('leaves once-off link payments alone',()=>expect(paidReceipt({...raw,type:'LINK'})).toBeNull());
 it('rejects invented amounts or missing payment dates',()=>{expect(paidReceipt({...raw,amount:0})).toBeNull();expect(paidReceipt({...raw,paidAt:undefined})).toBeNull();});
 it('matches one saved allocation reference without guessing by amount',()=>expect(receiptMandate(raw,[{id:'1dbbb86a-aaaa'},{id:'other'}])?.id).toBe('1dbbb86a-aaaa'));
 it('refuses ambiguous references',()=>expect(receiptMandate(raw,[{id:'1dbbb86a-aaaa'},{id:'1dbbb86a-bbbb'}])).toBeNull());
 it('reads every page and deduplicates provider payment identities',async()=>{
 vi.stubGlobal('AbortSignal',{timeout:()=>new AbortController().signal});
 const f=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({data:{payments:[raw]},pagination:{hasMore:true,nextCursor:'two'}}))).mockResolvedValueOnce(new Response(JSON.stringify({data:{payments:[raw,{...raw,id:'receipt-2'}]},pagination:{hasMore:false}})));
 try{expect((await readStitchReceipts('test-token','2027-01-01')).map(x=>x.id)).toEqual(['receipt-1','receipt-2']);expect(f.mock.calls[1][0]).toContain('cursor=two');expect(f.mock.calls[0][1]?.method).toBeUndefined();}finally{f.mockRestore();vi.unstubAllGlobals();}
 });
});
