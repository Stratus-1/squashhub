/** User-triggered switch-on shares the existing booking balance decision. */
export function lightCreditRefusal(gate: {allowed?: boolean; shortfall?: number} | null, lookupFailed: boolean) {
 if(lookupFailed || !gate || typeof gate.allowed!=='boolean')return {status:503,error:'Could not check your available credit. Please try again.',code:'credit_check_unavailable'};
 if(!gate.allowed)return {status:403,error:`Your available credit is too low to switch on the court lights. Please top up your account${Number(gate.shortfall)>0 ? ` by R${Number(gate.shortfall).toFixed(2)}` : ''}.`,code:'insufficient_credit'};
 return null;
}
