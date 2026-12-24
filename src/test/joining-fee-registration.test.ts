import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureJoiningClubFee } from "@/lib/joining-fee";

const state=vi.hoisted(()=>({fees:[] as any[], insert:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:async()=>({data:{chairman:false},error:null})}}));
vi.mock("@/lib/supabase-ext",()=>({fromExt:(table:string)=>{
 let feeType:string|undefined;let types:string[]|undefined;
 const q:any={select:()=>q,eq:(key:string,value:string)=>{if(key==='fee_type')feeType=value;return q;},in:(_:string,value:string[])=>{types=value;return q;},limit:()=>q,maybeSingle:()=>q,
  insert:async(rows:any)=>{state.insert(rows);state.fees.push(...(Array.isArray(rows)?rows:[rows]));return {error:null};},
  then:(resolve:any,reject:any)=>Promise.resolve({error:null,data:table==='club_members'?{id:'cayden',club_id:'uitsig',joined_at:'2026-12-23T18:18:00Z',billing_exempt:false}:
   table==='national_body_fees'?[{body_name:'Registration',fee_annual:300,active:true}]:state.fees.filter(f=>feeType?f.fee_type===feeType:types?types.includes(f.fee_type):true)}).then(resolve,reject)};
 return q;
}}));

beforeEach(()=>{state.fees=[];state.insert.mockClear();});
describe("December joiners' once-off registration fee",()=>{
 const scholar={id:'scholar',name:'Scholar',annual_fee:1045,due_month:1,due_day:1,pro_rate:true};
 it("raises only R300 registration for Cayden, never a joining membership fee",async()=>{
  await ensureJoiningClubFee('cayden',scholar);
  expect(state.fees).toEqual([expect.objectContaining({fee_type:'registration',amount:300,season_year:2027,paid:false})]);
 });
 it("keeps an existing R300 registration fee unchanged when approval is retried",async()=>{
  const existing={id:'existing',fee_type:'registration',amount:300,season_year:2027,paid:false};state.fees=[existing];
  expect(await ensureJoiningClubFee('cayden',scholar)).toEqual({raised:false,amount:0});
  expect(state.insert).not.toHaveBeenCalled();expect(state.fees).toEqual([existing]);
 });
});