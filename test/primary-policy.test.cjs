"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {positiveApplicable,positiveCuelinksCommission}=require("../lib/cuelinks-primary-policy.cjs");
const campaign={campaign_type:"CPS",payout_type:"CPS",payout:"2.5%",payout_currency:"INR",access_status:"approved",payout_categories:[],important_info_html:"<p>No restrictions</p>"};
const offer={title:"Cotton shirt",description:"Cotton fabric",terms:"No restrictions",categories:[{id:1,name:"Fashion"}]};
test("clear sale rate and reviewed terms are eligible",()=>assert.equal(positiveApplicable(campaign,offer),true));
test("zero, missing and ambiguous commission or restricted terms do not qualify",()=>{
 for(const payout of ["0",0,"unknown","0-5%",undefined])assert.equal(positiveApplicable({...campaign,payout},offer),false);
 assert.equal(positiveCuelinksCommission({campaign,applicableTermsVerified:false}).eligible,false);
});
