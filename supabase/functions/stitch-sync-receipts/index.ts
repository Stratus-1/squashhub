// Reads already-collected money only. No collection initiation or card charge.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2/cors';
import {z} from 'https://esm.sh/zod@3.23.8';
import {authenticateCronRequest} from '../_shared/cron-auth.ts';
import {financialCaller,assertFinanceAdministrator} from '../_shared/chairman-finance.ts';
import {resolveGatewayCreds} from '../_shared/gateway-creds.ts';
import {paidReceipt,receiptMandate,readStitchReceipts,captureReceipt} from '../_shared/stitch-receipts.ts';
const Body=z.object({club_id:z.string().uuid().optional(),dry_run:z.boolean().default(false)});
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...corsHeaders,'Content-Type':'application/json'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  const b=Body.parse(await req.json().catch(()=>({})));const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  if(authenticateCronRequest(req)){let u:string|null;try{u=await financialCaller(req,db);}catch{return json({error:'Sign in and choose a club'},401);}if(!u||!b.club_id)return json({error:'Sign in and choose a club'},401);try{await assertFinanceAdministrator(db,u,b.club_id);}catch{return json({error:'Financial administrator permission required'},403);}}
  // Deploy-date floor: no retrospective mass reposting of legacy months.
  let q=db.from('stitch_mandates').select('id,club_id,stitch_mandate_id,mandate_type').not('stitch_mandate_id','is',null).order('id');if(b.club_id)q=q.eq('club_id',b.club_id);
  const {data:mandates,error}=await q;if(error)throw error;
  const results:any[]=[];let failures=0;
  for(const club of [...new Set((mandates||[]).map((m:any)=>m.club_id))]){
   try{
    const {data:s,error:se}=await db.from('club_secrets').select('payment_gateway_credentials').eq('club_id',club).single();if(se)throw se;
    const c=resolveGatewayCreds(s.payment_gateway_credentials,'stitch');if(!c.client_id||!c.client_secret)continue;
    const tr=await fetch('https://express.stitch.money/api/v1/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:c.client_id,clientSecret:c.client_secret}),signal:AbortSignal.timeout(30000)});
    if(!tr.ok)throw new Error('Stitch authentication refused');const tj=await tr.json();if(!tj.data?.accessToken)throw new Error('Stitch token missing');
    const from=new Date(Math.max(Date.parse('2027-01-01T00:00:00+02:00'),Date.now()-45*86400000)).toISOString();
    const raw=await readStitchReceipts(tj.data.accessToken,from);
    for(const r of raw){const receipt=paidReceipt(r);if(!receipt)continue;const m=receiptMandate(receipt,(mandates||[]).filter((m:any)=>m.club_id===club));if(!m){results.push({club_id:club,payment_id:receipt.id,unmatched:true});continue;}
     try{results.push({club_id:club,mandate_id:m.id,receipt,...(b.dry_run?{dry_run:true}:await captureReceipt(db,m,receipt))});}catch{failures++;results.push({club_id:club,payment_id:receipt.id,error:'Posting failed; retry required'});}
    }
   }catch{failures++;results.push({club_id:club,error:'Receipt lookup failed; retry required'});}
  }
  return json({ok:failures===0,failures,results},failures?502:200);
 }catch(e){return json({error:(e as Error).message},500)}
});
