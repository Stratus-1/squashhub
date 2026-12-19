import { z } from "zod";

export const COUNTRY_CODES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
// Fixed shared list keeps browser and server validation identical across runtime versions.
export const CURRENCY_CODES = "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XDR XOF XPF XSU YER ZAR ZMW ZWG ZWL".split(" ");
const reserved = new Set(["www", "auth", "admin", "api", "app", "mail", "support", "squashhub", "staging", "preview"]);
export const internationalClubSchema = z.object({
  clubName: z.string().trim().min(3, "Enter the club's full name").max(120),
  subdomain: z.string().trim().toLowerCase().min(4).max(40).regex(/^[a-z][a-z0-9-]{2,38}[a-z0-9]$/, "Use 4–40 letters, numbers or hyphens, starting with a letter").refine(v => !reserved.has(v), "That address is reserved"),
  country: z.string().refine(v => COUNTRY_CODES.includes(v) && v !== "ZA", "South African clubs should use Find your club"),
  currency: z.string().refine(v => CURRENCY_CODES.includes(v), "Choose a valid club currency"),
  userName: z.string().trim().min(2, "Enter your name").max(100),
  consent: z.literal(true, { errorMap: () => ({ message: "Accept the Terms and Privacy Policy" }) }),
});
export const internationalSignupSchema = internationalClubSchema.extend({
  email: z.string().trim().email().max(255),
  password: z.string().min(8, "Use at least 8 characters").max(128),
  consent: z.literal(true, { errorMap: () => ({ message: "Accept the Terms and Privacy Policy" }) }),
});
