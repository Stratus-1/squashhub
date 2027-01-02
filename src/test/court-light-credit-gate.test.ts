import {describe,it,expect} from 'vitest';
import {lightCreditRefusal} from '../../supabase/functions/court-lights/credit-gate';
describe('court lights use the displayed spending decision',()=>{
 it('refuses insufficient available credit before switching on',()=>expect(lightCreditRefusal({allowed:false,shortfall:100},false)).toMatchObject({status:403,code:'insufficient_credit'}));
 it('allows the same approved credit and free-light exemptions as booking',()=>expect(lightCreditRefusal({allowed:true},false)).toBeNull());
 it('does not switch on when the credit check fails',()=>expect(lightCreditRefusal(null,true)).toMatchObject({status:503,code:'credit_check_unavailable'}));
});
