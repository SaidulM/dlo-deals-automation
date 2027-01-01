import test from "node:test";
import assert from "node:assert/strict";
import { positiveCuelinksCommission as gate } from "../lib/cuelinks-commission-policy.mjs";

const base = {campaign_type:"CPS", payout_type:"Per Sale", payout:"0.01", payout_currency:"INR", access_status:"open", payout_categories:[]};
const check = (patch = {}, category, verified = true) => gate({campaign:{...base,...patch}, verifiedCategory:category, applicableTermsVerified:verified});
const row = (name,payout,payout_type="CPS",is_header=false) => ({name,payout,payout_type,is_header});

test("any clear positive CPS rate is eligible; no minimum commission threshold", () => {
  for (const payout of [0.0001, "0.01", "3.50", "4.5%", "0.01-0.1%", "0.01% – 0.10%", "100"]) assert.equal(check({payout}).eligible,true,String(payout));
});
test("zero, ambiguous, exclusions, malformed numbers, negatives unsupported range", () => {
  for (const payout of [0,"0","0.00%","0–2%","2-0%","2-1%","up to 5%","1-5","5% except mobile","no commission","5% + bonus","1e2","Infinity",Infinity,NaN,"-1","101%",null,{},true]) assert.equal(check({payout}).eligible,false,String(payout));
});
test("fresh detailed campaign required, category data missing is not empty", () => {
  for(const payout_categories of [undefined,null,{}, ""]) assert.equal(check({payout_categories}).eligible,false);
  assert.equal(gate().eligible,false);
});
test("CPS only, approved or open only, INR only", () => {
  assert.equal(check({access_status:"approved"}).eligible,true);
  for(const access_status of ["pending","not_applied","blocked","rejected",undefined]) assert.equal(check({access_status}).eligible,false);
  for(const campaign_type of ["CPC","CPL",undefined]) assert.equal(check({campaign_type}).eligible,false);
  assert.equal(check({payout_type:"per click"}).eligible,false);
  for(const payout_currency of ["USD",undefined]) assert.equal(check({payout_currency}).eligible,false);
});
test("terms must be independently verified", () => {
  for(const flag of [false,1,"true",null]) assert.equal(check({},undefined,flag).eligible,false);
});
test("category breakdown requires one exact matching independently verified category", () => {
  const payout_categories = [row("Electronics","0.05"),row("Shoes","0"),row("Home","unknown")];
  assert.equal(check({payout_categories}," electronics ").eligible,false);
  assert.deepEqual(check({payout_categories:[row("Electronics","0.05"),row("Home","0.01")]}," electronics "),{eligible:true,reason:"POSITIVE_CPS_RATE",scope:"category"});
  for (const cat of ["Shoes","Home","Electronic","Fashion",undefined]) assert.equal(check({payout_categories},cat).eligible,false);
});
test("header is not payable; unknown or malformed breakdown holds", () => {
  for (const payout_categories of [[row("Electronics","5","CPS",true)],[{name:"Electronics",payout:"2",payout_type:"CPS"}],[null],[row("Electronics","2"),row("Electronics","0")]]) assert.equal(check({payout_categories},"Electronics").eligible,false);
});
test("exclusion, wrong type and aggregate contradiction hold", () => {
  for (const payout_categories of [[row("Electronics","3"),row("Excluded products","0")],[row("Electronics","3% excluding some items")],[row("Electronics","3","CPC")]]) assert.equal(check({payout_categories},"Electronics").eligible,false);
  assert.equal(check({payout:"0",payout_categories:[row("Electronics","3")]},"Electronics").eligible,false);
});
test("a campaign summary or an EPC number cannot authorize a deal", () => {
  assert.equal(check({payout:undefined,epc_7d:100}).eligible,false);
  assert.equal(check({payout:undefined,payout_categories:undefined,epc_90d:100}).eligible,false);
});

import { commissionEvidenceFingerprint, reviewedPositiveCommission, commissionProofCurrent } from "../lib/cuelinks-commission-policy.mjs";
test("proof binds exact campaign, offer, destination, reviewed terms and expires", async()=>{
 const c={...base,id:123},o={id:456,campaign_id:123,terms:"eligible"};
 const now=Date.now(), fingerprint=await commissionEvidenceFingerprint(c,o), reviews={"website:456":{campaignId:123,termsVerified:true,fingerprint,reviewedAt:now}};
 const input={campaign:c,offer:o,destination:"website",reviews,now};
 const proof=await reviewedPositiveCommission(input);
 assert.ok(proof);assert.ok(commissionProofCurrent(proof,reviews,"website",456,123,now));
 assert.equal(await reviewedPositiveCommission({...input,destination:"telegram"}),null);
 assert.equal(await reviewedPositiveCommission({...input,offer:{...o,terms:"changed"}}),null);
 assert.equal(await reviewedPositiveCommission({...input,campaign:{...c,payout:"0"}}),null);
 assert.equal(await reviewedPositiveCommission({...input,now:now+8*86400000}),null);
 assert.equal(commissionProofCurrent(proof,{},"website",456,123,now),false);
});

test("automatic positive proof needs explicit unqualified terms and matching official category; no inferred review",async()=>{
 const c={...base,id:123,important_info_html:"<p></p>"},o={id:456,campaign_id:123,title:"A cotton shirt",terms:null};
 const now=Date.now(),input={campaign:c,offer:o,destination:"telegram",reviews:{},now};
 const proof=await reviewedPositiveCommission(input);assert.equal(proof.mode,"automatic");assert.ok(commissionProofCurrent(proof,{},"telegram",456,123,now));assert.equal(commissionProofCurrent(proof,{},"website",456,123,now),false);
 for(const terms of ["Selected products only",undefined,"Terms apply"])assert.equal(await reviewedPositiveCommission({...input,offer:{...o,terms}}),null);
 assert.equal(await reviewedPositiveCommission({...input,campaign:{...c,important_info_html:"<p>Facebook excluded</p>"}}),null);
 const cats=[row("Electronics","0.01"),row("Fashion","0.5")],x={...c,payout_categories:cats};
 assert.ok(await reviewedPositiveCommission({...input,campaign:x,offer:{...o,categories:[{id:1,name:"Electronics"}]}}));
 assert.equal(await reviewedPositiveCommission({...input,campaign:x}),null);
 assert.equal(await reviewedPositiveCommission({...input,campaign:{...x,payout_categories:[...cats,row("Home","0")]},offer:{...o,categories:[{id:1,name:"Electronics"}]}}),null);
});

test("explicit CPS, requested INR and omitted unit/type accept positive bare payout without asserting monetary unit",async()=>{
 const c={...base,id:123,payout_type:undefined,payout_currency:undefined,important_info_html:"<p>Commission is payable only on successful sales.</p>"},o={id:456,campaign_id:123,title:"Cotton shirt",terms:"Cancelled or returned orders will be rejected"};
 const proof=await reviewedPositiveCommission({campaign:c,offer:o,destination:"website",reviews:{}});assert.equal(proof.mode,"automatic");
 assert.equal(gate({campaign:c,applicableTermsVerified:true}).eligible,false);
 for(const patch of [{payout_type:"CPC"},{payout_currency:"USD"},{payout:0},{campaign_type:"CPL"}])assert.equal(await reviewedPositiveCommission({campaign:{...c,...patch},offer:o,destination:"website",reviews:{}}),null);
 assert.equal(await reviewedPositiveCommission({campaign:c,offer:{...o,terms:"No commission on mobile app orders"},destination:"website",reviews:{}}),null);
});

test("only exhaustive positive new/repeat customer split permits missing product rate label",()=>{
 assert.equal(check({payout_categories:[row("New User","1"),row("Repeat User","0.01")]}).eligible,true);
 assert.equal(check({payout_categories:[row("New User","1"),row("Repeat User","0")]}).eligible,false);
 assert.equal(check({payout_categories:[row("Electronics","1"),row("Fashion","0.01")]}).eligible,false);
});
test("recognized neutral organic-only clauses are accepted, excluded code and vague restriction are held",async()=>{
 const c={...base,id:123,important_info_html:"<ul><li>Tracking - Online/Offline</li><li>Bulk buying is prohibited</li><li>Coupons must be from Cuelinks</li><li>Meta ads are not allowed</li><li>Fraud and malpractice are not payable</li></ul>"};
 const o={id:456,campaign_id:123,title:"Cotton shirt",terms:null};
 assert.ok(await reviewedPositiveCommission({campaign:c,offer:o,destination:"telegram",reviews:{}}));
 for(const suffix of ["<p>Code ABC excluded</p>","<p>Meta is not allowed</p>","<p>Other restrictions apply</p>","<p class=\"hidden\">No restrictions</p>"])assert.equal(await reviewedPositiveCommission({campaign:{...c,important_info_html:c.important_info_html+suffix},offer:o,destination:"telegram",reviews:{}}),null);
});
