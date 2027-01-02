"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {diagnose,discoverTelegram,discoverGeoCampaigns,telegramTermSignals,discoverFeedFirst}=require("./cuelinks-readonly.cjs");
const now=Date.parse("2027-01-01T08:00:00Z"),stubKey="FAKE_TEST_SECRET_ONLY";
const channels={
900102:{id:900102,source_url:"https://demo-shop.pages.dev/",category:"Deal & Coupon Website",status:"approved"},
900101:{id:900101,source_url:"https://t.me/DemoDealsChannel",category:"Telegram",status:"approved"},
900103:{id:900103,source_url:"https://www.facebook.com/profile.php?id=90010000000001",category:"Facebook",status:"pending"}
};
const base={id:11,name:"Jockey",domain:"jockey.in",access_status:"approved",countries:[{id:252,iso:"IN"}],platforms:{allowed:["Web"]},media:{allowed:["Deals","Telegram","Pinterest"],disallowed:["Facebook"]},deeplink_allowed:true,social_media_publishers_allowed:true};
const open={...base,id:12,name:"Chumbak",domain:"chumbak.com",access_status:"open",media:{allowed:["Deals","Social Media"],disallowed:["Telegram"]}};
const denied={...base,id:13,name:"Amazon India",domain:"amazon.in"};
const blocked={...base,id:14,name:"Other Store",domain:"other.com",access_status:"blocked"};
const noIndia={...base,id:15,name:"Outside",domain:"outside.com",countries:[{iso:"US"}]};
const resp=(data,status=200)=>new Response(JSON.stringify({data,message:"DO_NOT_PRINT "+stubKey}),{status,headers:{"content-type":"application/json"}});
function offer(cid,id,campaign=base,extra={}){
 return {id,campaign_id:campaign.id,campaign_name:campaign.name,status:"live",created_at:"2027-01-01T07:00:00Z",start_date:"2027-01-01",end_date:"2027-01-02",tracking_url:"https://linksredirect.com/?cid="+cid+"&url="+encodeURIComponent("https://"+campaign.domain+"/item?tracking=PRIVATE_MARKER"),...extra};
}
function fake(overrides={}){
 const calls=[];
 return {calls,fetchImpl:async (url,opts)=>{
  const u=new URL(url);calls.push(u.pathname);assert.equal(u.origin,"https://developers.cuelinks.com");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Token "+stubKey);assert.equal(opts.body,undefined);
  if(u.pathname.includes("/channels/"))return resp({...channels[u.pathname.split("/").at(-1)],...(overrides.channel||{})});
  if(u.pathname.endsWith("/campaigns")&&!u.pathname.includes("/campaigns/")){
   assert.equal(u.searchParams.get("country_id"),"252");assert.equal(u.searchParams.get("page"),"1");return resp(u.searchParams.get("access_status")==="approved"?[base,denied,blocked]:[open]);
  }
  if(u.pathname.endsWith("/offers")){
   assert.equal(u.searchParams.get("sort"),"created_at");assert.equal(u.searchParams.get("per_page"),"50");const cid=u.searchParams.get("channel_id");
   return resp([offer(cid,1),offer(cid,1),offer(cid,2,open),offer(cid,3,denied),offer(cid,4,blocked),offer(cid,5,noIndia),offer("999",6),offer(cid,990001),offer(cid,7,base,{created_at:"2026-12-30T07:00:00Z"}),offer(cid,8,base,{end_date:"2027-02-30"}),offer(cid,9,base,{tracking_url:"https://clnk.in/?cid="+cid+"&cid=999&url=https%3A%2F%2Fjockey.in%2Fp"}),offer(cid,10,base,{tracking_url:"https://linksredirect.com/?cid="+cid+"&url=https%3A%2F%2Fflipkart.com%2Fp"})]);
  }
  if(u.pathname.includes("/campaigns/"))return resp(({11:base,12:open,13:denied,14:blocked,15:noIndia})[u.pathname.split("/").at(-1)]);
  throw Error("unexpected endpoint");
 }};
}
test("bounded exact channel GET-only campaign and fresh offer proof, excluded merchants never looked up",async()=>{
 const f=fake(),r=await diagnose({key:stubKey,fetchImpl:f.fetchImpl,now});
 assert.equal(r.status,"ok");assert.equal(r.api_requests,f.calls.length);assert(r.api_requests<=18);
 assert.equal(r.channels.website.approval,"approved");assert.equal(r.channels.telegram.approval,"approved");assert.equal(r.channels.facebook.approval,"pending");
 assert.equal(r.channels.website.media_candidates,2);assert.equal(r.channels.telegram.media_candidates,1);assert.equal(r.channels.facebook.media_candidates,0);
 assert.equal(r.brands.find(x=>x.campaign_id===11).pinterest_media_only,true);
 assert.equal(r.brands.find(x=>x.campaign_id===12).telegram,false);assert.equal(r.brands.find(x=>x.campaign_id===15).india_in_campaign,false);
 assert(!r.brands.some(x=>[13,14].includes(x.campaign_id)));assert(!f.calls.some(x=>x.endsWith("/campaigns/13")));assert.equal(r.commission_verified,0);
 const s=JSON.stringify(r);for(const secret of [stubKey,"PRIVATE_MARKER","https:","source_url","tracking_url","90010000000001","Amazon India"])assert(!s.includes(secret),secret);
});
test("wrong or unowned source skips channel offers and never labels channel approved",async()=>{
 const f=fake({channel:{source_url:"https://unrelated.example/"}}),r=await diagnose({key:stubKey,fetchImpl:f.fetchImpl,now});
 assert(Object.values(r.channels).every(x=>!x.owned_exact_source&&x.approval==="unknown"));assert(!f.calls.some(x=>x.endsWith("/offers")));assert.equal(r.brands.length,0);
});
test("authorization and rate-limit halt with one read and no retries",async()=>{
 for(const code of [401,429]){let calls=0;const r=await diagnose({key:stubKey,now,fetchImpl:async()=>{calls++;return resp({},code);}});
  assert.equal(calls,1);assert.equal(r.status,code===401?"auth_denied":"rate_limit");assert.equal(r.commission_verified,0);}
});
test("missing key makes no network call",async()=>{const r=await diagnose({key:"",now,fetchImpl:()=>{throw Error("unexpected");}});assert.equal(r.status,"credential_missing");assert.equal(r.api_requests,0);});
test("network exceptions and body cannot leak credentials or diagnostic raw URLs",async()=>{
 const r=await diagnose({key:stubKey,now,fetchImpl:async()=>{throw Error(stubKey+" private url https://example.com/");}});const out=JSON.stringify(r);assert(!out.includes(stubKey));assert(!out.includes("https:"));assert(r.api_requests<=18);
});
test("only ten campaign detail requests maximum, at most 50 offers per channel",async()=>{
 let details=0,calls=0;
 const r=await diagnose({key:stubKey,now,fetchImpl:async(url,opts)=>{
  calls++;assert.equal(opts.method,"GET");const u=new URL(url);
  if(u.pathname.includes("/channels/"))return resp(channels[u.pathname.split("/").at(-1)]);
  if(u.pathname.endsWith("/campaigns"))return resp([]);
  if(u.pathname.endsWith("/offers"))return resp(Array.from({length:70},(_,i)=>offer(u.searchParams.get("channel_id"),200+i,{...base,id:100+i,name:"Store "+i,domain:"jockey.in"})));
  details++;return resp({...base,id:Number(u.pathname.split("/").at(-1))});
 }});
 assert.equal(details,10);assert.equal(calls,18);assert.equal(r.channels.website.scanned,50);assert.equal(r.channels.website.unreviewed,40);
});

test("current-valid diagnostics separate age, invalid dates, exact CID and permanent exclusion without approving old offers",async()=>{
 const f=fake(),r=await diagnose({key:stubKey,fetchImpl:f.fetchImpl,now});
 const d=r.channels.telegram.date_diagnostics;
 assert.equal(d.archived,1);assert.equal(d.excluded_merchant,2);assert.equal(d.duplicate,1);assert.equal(d.invalid_validity_dates,1);
 assert.equal(d.current_valid,7);assert.equal(d.created_3d,1);assert.equal(d.before_jan1,1);assert.equal(d.older_than_24h,1);
 assert.equal(d.current_creation_min,"2026-12-30");assert.equal(d.current_creation_max,"2027-01-01");
 assert.equal(d.current_exact_cid,5);assert.equal(d.current_missing_exact_cid,2);
 assert.equal(r.channels.telegram.media_candidates,1);
 assert.equal(r.brands.find(x=>x.campaign_id===11).current_telegram.media_candidates,2);
 assert.equal(r.commission_verified,0);
});
test("invalid creation and future date counted rather than accidentally published",async()=>{
 const r=await diagnose({key:stubKey,now,fetchImpl:async(url)=>{
  const u=new URL(url);
  if(u.pathname.includes("/channels/"))return resp(channels[u.pathname.split("/").at(-1)]);
  if(u.pathname.endsWith("/campaigns"))return resp([base]);
  if(u.pathname.endsWith("/offers")){const cid=u.searchParams.get("channel_id");return resp([
   offer(cid,101,base,{created_at:"2027-01-01 07:00:00 UTC"}),offer(cid,102,base,{created_at:"2027-01-02T00:00:00Z"}),offer(cid,103,base,{status:"expired"}),offer(cid,104,base,{start_date:"2027-01-02"}),offer(cid,105,base,{start_date:"2026-12-01",end_date:"2026-12-31"}),offer(cid,106,base,{created_at:"2026-12-01T00:00:00Z"})]);}
  return resp(base);
 }});
 const d=r.channels.telegram.date_diagnostics;
 assert.equal(d.current_valid,3);assert.equal(d.invalid_creation_timestamp,1);assert.equal(d.parseable_noncanonical_creation,1);assert.equal(d.future_creation,1);assert.equal(d.created_older,1);assert.equal(d.status_not_live,1);assert.equal(d.not_yet_valid,1);assert.equal(d.expired,1);assert.equal(r.channels.telegram.fresh,0);assert.equal(r.commission_verified,0);
});

test("targeted Telegram discovery checks exact own channel, actual campaign permissions, current nonarchived offers, and no secret or links",async()=>{
 const allowed={...base,id:51,name:"Miraggio",domain:"miraggio.com",media:{allowed:["Telegram","Deals","Coupons"],disallowed:[]}};
 const generic={...base,id:52,name:"Sunveno",domain:"sunveno.com",media:{allowed:["Social Media","Deals"],disallowed:[]}};
 const old={...base,id:53,name:"Global republic",domain:"globalrepublic.com",media:{allowed:["Telegram","Deals","Coupons"],disallowed:[]}};
 const blocked={...base,id:54,name:"MyWellnessKart",domain:"mywellnesskart.com",access_status:"pending"};
 const calls=[];
 const r=await discoverTelegram({key:stubKey,now,fetchImpl:async(url,opts)=>{
  const u=new URL(url);calls.push(u.pathname);assert.equal(u.origin,"https://developers.cuelinks.com");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.body,undefined);
  if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
  if(u.pathname.endsWith("/campaigns")){
   if(u.searchParams.has("q"))return resp([allowed,generic,old,blocked,denied].filter(x=>x.name===u.searchParams.get("q")));
   return resp([allowed,generic,old,blocked,denied,{...base,id:99,name:"Domina",social_media_publishers_allowed:true}]);
  }
  if(u.pathname.includes("/campaigns/"))return resp(({51:allowed,52:generic,53:old})[u.pathname.split("/").at(-1)]);
  if(u.pathname.endsWith("/offers")){
   assert.equal(u.searchParams.get("channel_id"),"900101");assert.equal(u.searchParams.get("per_page"),"50");assert.equal(u.searchParams.get("page"),"1");
   const cid=Number(u.searchParams.get("campaign_id"));assert([51,53].includes(cid));
   const campaign=cid===51?allowed:old;
   return resp([
    offer(900101,100+cid,campaign,{title:"Women's Handbag",offer_type:"deal"}),
    offer(900101,200+cid,campaign,{title:"Fashion coupon",offer_type:"coupon",coupon_code:"SAVE10",created_at:"2026-12-29T07:00:00Z"}),
    offer(900101,990001,campaign,{title:"Handbag",offer_type:"deal"}),
    offer(900101,300+cid,campaign,{title:"Adult handbag",offer_type:"deal"}),
    offer(999,400+cid,campaign,{title:"Handbag",offer_type:"deal"}),
    offer(900101,500+cid,campaign,{title:"Software subscription",offer_type:"deal"}),
    offer(900101,600+cid,campaign,{title:"Handbag",offer_type:"deal",created_at:"2027-01-02T07:00:00Z"})
   ]);
  }
  throw Error("Unexpected endpoint");
 }});
 assert.equal(r.telegram_approval,"approved");assert.equal(r.offer_pages,2);assert.equal(r.offers_sampled,14);assert.equal(r.candidates.length,4);
 assert.equal(r.candidates.filter(x=>x.kind==="coupon").length,2);assert.equal(r.candidates.filter(x=>x.jan1_fresh).length,2);
 assert.equal(r.commission_verified,0);assert(!calls.some(x=>x.endsWith("/campaigns/99")||x.endsWith("/campaigns/54")));
 const out=JSON.stringify(r);for(const forbidden of [stubKey,"https:","PRIVATE_MARKER","SAVE10","990001"])assert(!out.includes(forbidden));
});
test("targeted discovery is bounded to 20 campaign details and three 50-row offer queries; stops on auth denial",async()=>{
 let details=0,offers=0,calls=0;
 const r=await discoverTelegram({key:stubKey,now,fetchImpl:async(url)=>{
  const u=new URL(url);calls++;
  if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
  if(u.pathname.endsWith("/campaigns"))return resp(u.searchParams.has("q")?[]:Array.from({length:50},(_,i)=>({...base,id:200+i,name:"Brand "+i,social_media_publishers_allowed:true})));
  if(u.pathname.includes("/campaigns/")){details++;return resp({...base,id:Number(u.pathname.split("/").at(-1)),media:{allowed:["Deals","Telegram"],disallowed:[]}});}
  offers++;return resp(Array.from({length:70},(_,i)=>offer(900101,1000+i,{...base,id:Number(u.searchParams.get("campaign_id"))},{title:"Cotton shirt",offer_type:"deal"})));
 }});
 assert.equal(details,20);assert.equal(offers,3);assert.equal(calls,30);assert.equal(r.offers_sampled,150);
 let halted=0;const h=await discoverTelegram({key:stubKey,now,fetchImpl:async()=>{halted++;return resp({},429);}});assert.equal(halted,1);assert.equal(h.status,"rate_limit");
});

test("explicit Telegram terms permit only clear affirmative, negations and conditional text held",()=>{
 assert.equal(telegramTermSignals("<p>Telegram traffic is allowed.</p>"),"positive");
 assert.equal(telegramTermSignals("<p>Telegram = allowed</p>"),"positive");
 assert.equal(telegramTermSignals("<p>Telegram / Whatsapp Groups - Allowed</p>"),"positive");
 assert.equal(telegramTermSignals("<p>Whatsapp and telegram is allowed</p>"),"positive");
 assert.equal(telegramTermSignals("<p>Social media ads are not allowed.</p>"),"not_mentioned");
 assert.equal(telegramTermSignals("<table><tr><td>Telegram</td><td>Allowed</td></tr></table>"),"positive");
 assert.equal(telegramTermSignals("<p>Allowed via Telegram.</p>"),"positive");
 assert.equal(telegramTermSignals("<p>Telegram is not allowed.</p>"),"negative");
 assert.equal(telegramTermSignals("<p>Telegram is n&#111;t allowed.</p>"),"negative");
 assert.equal(telegramTermSignals("<p>Telegram is allowed.</p><p>Telegram traffic is forbidden.</p>"),"conflict");
 assert.equal(telegramTermSignals("<p>Telegram is allowed only if prior approval is obtained.</p>"),"conditional");
 assert.equal(telegramTermSignals("<p>Social media allowed.</p>"),"not_mentioned");
 assert.equal(telegramTermSignals("<script>Telegram is allowed</script>"),"not_mentioned");
});
test("country-specific CPS search, fine-print Telegram evidence, exact CID/current offers, INR payout metadata only",async()=>{
 const ids={IN:252,US:777},regions=iso=>[{id:ids[iso],iso}],mk=(id,name,domain,iso,extra={})=>({...base,id,name,domain,campaign_type:"CPS",countries:regions(iso),payout:"4.50",payout_currency:"INR",payout_type:"Per Sale",social_media_publishers_allowed:true,deeplink_allowed:true,media:{allowed:["Social Media","Deals","Coupons"],disallowed:[]},important_info_html:"<p>Telegram traffic is allowed.</p>",...extra});
 const goodIN=mk(201,"India Store","jockey.in","IN",{access_status:"open",payout:"2%"}),goodUS=mk(202,"US Store","usstore.com","US",{payout:"8%"});
 const generic=mk(203,"Generic Store","generic.com","IN",{important_info_html:"Social media allowed.",payout_categories:[{name:"One",payout:"1%"},{name:"Other",payout:"0%"}]});
 const deny=mk(204,"Conflict Store","conflict.com","US",{media:{allowed:["Telegram","Deals"],disallowed:[]},important_info_html:"Telegram is not allowed."});
 const pending=mk(205,"Amazon India","amazon.in","IN",{access_status:"open"});
 const approved=mk(206,"Amazon US","amazon.com","US",{access_status:"approved",media:{allowed:["Telegram","Deals"],disallowed:["Telegram offers"]}});
 const adult=mk(207,"Casino Deals","casino.com","US");
 const restricted=mk(208,"Myntra","myntra.com","IN",{access_status:"approved"});
 const zero=mk(209,"Zero Store","zero.com","IN",{payout:"0%"});const review=mk(210,"Organic Store","organic.com","US",{important_info_html:"Organic promotion. Social media ads are not allowed.",payout:"3%"});const apiBan=mk(211,"Api Ban Store","apiban.com","IN",{important_info_html:"<p>Telegram = allowed</p><p>API/Data filling - Not Allowed</p>"});const all=[goodIN,goodUS,generic,deny,pending,approved,adult,restricted,zero,review,apiBan];const calls=[];
 const r=await discoverGeoCampaigns({key:stubKey,now,fetchImpl:async(url,opts)=>{
  const u=new URL(url);calls.push(u.pathname);assert.equal(u.origin,"https://developers.cuelinks.com");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.body,undefined);
  if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
  if(u.pathname.endsWith("/countries"))return resp([{id:252,iso:"IN",name:"India"},{id:777,iso:"US",name:"United States"}]);
  if(u.pathname.endsWith("/campaigns")){assert(!u.searchParams.has("q"));assert.equal(u.searchParams.get("campaign_type"),"CPS");assert.equal(u.searchParams.get("sort"),"updated_at");assert.equal(u.searchParams.get("currency"),"INR");const id=Number(u.searchParams.get("country_id"));return resp(all.filter(c=>c.countries[0].id===id&&c.access_status===u.searchParams.get("access_status")));}
  if(u.pathname.includes("/campaigns/"))return resp(all.find(c=>c.id===Number(u.pathname.split("/").at(-1))));
  if(u.pathname.endsWith("/offers")){
   assert.equal(u.searchParams.get("channel_id"),"900101");const c=all.find(c=>c.id===Number(u.searchParams.get("campaign_id")));assert([201,202,210].includes(c.id));
   return resp([offer(900101,c.id+1000,c,{offer_type:"deal",title:"Cotton shirt",updated_at:"2027-01-01T07:30:00Z"}),
    offer(900101,c.id+2000,c,{offer_type:"coupon",coupon_code:"SAVE10",title:"Fashion coupon",created_at:"2026-12-30T07:00:00Z",updated_at:"2026-12-31T07:00:00Z"}),
    offer(999,c.id+3000,c,{offer_type:"deal",title:"Cotton shirt"}),
    offer(900101,990001,c,{offer_type:"deal",title:"Cotton shirt"}),
    offer(900101,c.id+4000,c,{offer_type:"deal",title:"Casino shirt"})]);
  }throw Error("unexpected");
 }});
 assert.equal(r.status,"ok");assert.equal(r.telegram_approval,"approved");assert.equal(r.campaign_details_checked,8);
 assert.equal(r.regions.IN.country_id_verified,true);assert.equal(r.regions.US.country_id_verified,true);assert.equal(r.regions.US.country_id,777);
 assert.equal(r.offer_pages,3);assert.equal(r.candidates.length,4);assert.equal(r.generic_social_review_candidates.length,2);assert.equal(r.regions.US.generic_social_current_offers,2);assert(r.generic_social_review_candidates.every(x=>x.telegram_permission_status==="generic_social_review_only"&&x.commission_verified===false));assert.equal(r.commission_verified,0);
 for(const iso of ["IN","US"]){assert.equal(r.regions[iso].current_offers,2);assert.equal(r.regions[iso].jan1_fresh,1);assert.equal(r.regions[iso].ongoing_dec29_31,1);assert.equal(r.regions[iso].updated_within_7d,2);}
 assert.equal(r.brands.find(x=>x.campaign_id===201).telegram_permission,"explicit_terms_and_social_allowed");
 assert.equal(r.brands.find(x=>x.campaign_id===203).telegram_permission,"not_proven");assert.equal(r.brands.find(x=>x.campaign_id===203).payout_status,"mixed_or_ambiguous");assert.equal(r.brands.find(x=>x.campaign_id===209).payout_status,"no_payable");assert(r.brands.find(x=>x.campaign_id===211).telegram_gate_reasons.includes("api_terms_denied"));assert.equal(r.brands.find(x=>x.campaign_id===210).generic_social_deal_review,true);assert.equal(r.brands.find(x=>x.campaign_id===210).deal_media,false);assert.equal(r.regions.IN.positive_rate_bands.low,1);assert.equal(r.regions.US.positive_rate_bands.high,1);
 assert.equal(r.brands.find(x=>x.campaign_id===204).terms_signal,"negative");
 assert.equal(r.brands.find(x=>x.campaign_id===206).telegram_permission,"not_proven");
 assert(!calls.some(x=>x.endsWith("/campaigns/205")||x.endsWith("/campaigns/207")||x.endsWith("/campaigns/208")));
 const out=JSON.stringify(r);for(const x of [stubKey,"https:","PRIVATE_MARKER","SAVE10","important_info_html","Telegram traffic is allowed"])assert(!out.includes(x));
});
test("geo audit caps 16 campaign details and five pages, stops immediately at provider auth/rate limit",async()=>{
 let calls=0,details=0,pages=0;const ids={IN:252,US:777};const rows=Object.entries(ids).flatMap(([iso,id],j)=>Array.from({length:50},(_,i)=>({...base,id:1000+j*100+i,name:"Brand "+(j*100+i),campaign_type:"CPS",countries:[{iso,id}],payout:"1%",payout_currency:"INR",social_media_publishers_allowed:true,media:{allowed:["Telegram","Deals"],disallowed:[]},important_info_html:"Telegram allowed."})));
 const r=await discoverGeoCampaigns({key:stubKey,now,fetchImpl:async(url,opts)=>{calls++;assert.equal(opts.method,"GET");const u=new URL(url);
 if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
 if(u.pathname.endsWith("/countries"))return resp([{id:252,iso:"IN"},{id:777,iso:"US"}]);
 if(u.pathname.endsWith("/campaigns"))return resp(rows.filter(c=>c.countries[0].id===Number(u.searchParams.get("country_id"))&&c.access_status===u.searchParams.get("access_status")));
 if(u.pathname.includes("/campaigns/")){details++;return resp(rows.find(c=>c.id===Number(u.pathname.split("/").at(-1))));}
 if(u.pathname.endsWith("/offers")){pages++;return resp([]);}throw Error("unexpected");
 }});
 assert.equal(calls,27);assert.equal(details,16);assert.equal(pages,5);assert.equal(r.campaign_details_checked,16);assert.equal(r.offer_pages,5);
 for(const status of [401,403,429]){let stopped=0;const r=await discoverGeoCampaigns({key:stubKey,now,fetchImpl:async()=>{stopped++;return resp({},status);}});assert.equal(stopped,1);assert.equal(r.status,status===429?"rate_limit":"auth_denied");}
});

test("feed-first finds actual current positive organic social offers, explicit terms separately, and blocked targeted preview",async()=>{
 const region=(iso,id)=>[{iso,id}],mk=(id,name,domain,iso,extra={})=>({...base,id,name,domain,campaign_type:"CPS",access_status:"open",payout:"2%",payout_currency:"INR",countries:region(iso,iso==="IN"?252:233),social_media_publishers_allowed:true,deeplink_allowed:true,media:{allowed:["Social Media","Deals","Coupons"],disallowed:[]},platforms:{allowed:["Web"],disallowed:[]},important_info_html:"Organic deals. Social media ads are not allowed.",...extra});
 const denver=mk(1,"Denver","denver.com","IN"),us=mk(2,"US Store","usstore.com","US"),global=mk(3,"Global republic","globalrepublic.com","IN",{important_info_html:"Telegram = allowed",media:{allowed:["Deals"],disallowed:["Social Media"]},social_media_publishers_allowed:false});
 const sun=mk(4,"Sunveno","sunveno.com","IN",{important_info_html:"<p>Telegram / Whatsapp Groups - Allowed</p><p>API/Data filling - Not Allowed</p>"}),well=mk(5,"My Wellness Kart","wellness.com","IN",{important_info_html:"Whatsapp and telegram is allowed"});
 const no=mk(6,"Amazon India","amazon.in","IN"),adult=mk(7,"Casino Deals","casino.com","US"),unknown=mk(8,"No Terms Store","unknown.com","US",{important_info_html:null});
 const all=[denver,us,global,sun,well,no,adult,unknown],calls=[];
 const mkOffer=(c,id,extra={})=>offer(900101,id,c,{title:"Cotton shirt",offer_type:"deal",updated_at:"2027-01-01T07:30:00Z",...extra});
 const r=await discoverFeedFirst({key:stubKey,now,fetchImpl:async(url,opts)=>{
  const u=new URL(url);calls.push({path:u.pathname,query:u.searchParams});assert.equal(u.origin,"https://developers.cuelinks.com");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.body,undefined);
  if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
  if(u.pathname.endsWith("/countries"))return resp([{id:252,iso:"IN"},{id:233,iso:"US"}]);
  if(u.pathname.endsWith("/campaigns")){const q=u.searchParams.get("q");return resp(all.filter(x=>x.name.toLowerCase().replace(/[^a-z0-9]/g,"")===q.toLowerCase().replace(/[^a-z0-9]/g,"")));}
  if(u.pathname.includes("/campaigns/"))return resp(all.find(c=>c.id===Number(u.pathname.split("/").at(-1))));
  if(u.pathname.endsWith("/offers")){
   assert.equal(u.searchParams.get("channel_id"),"900101");
   const id=Number(u.searchParams.get("campaign_id"));
   if(id)return resp([mkOffer(all.find(c=>c.id===id),100+id)]);
   const page=Number(u.searchParams.get("page"));
   return resp(page===1?[mkOffer(denver,101),mkOffer(us,102,{created_at:"2026-12-31T06:00:00Z"}),mkOffer(no,106),mkOffer(adult,107),mkOffer(unknown,108),mkOffer(denver,990001)]:[mkOffer(denver,101),mkOffer(us,109,{tracking_url:"https://linksredirect.com/?cid=999&url=https%3A%2F%2Fusstore.com%2Fp"})]);
  }
  throw Error("unexpected");
 }});
 assert.equal(r.telegram_approval,"approved");assert.equal(r.global_offer_pages.length,2);assert.equal(r.target_offer_pages.length,3);
 assert.equal(r.candidates.length,3);assert.equal(r.blocked_target_previews.length,2);
 assert.equal(r.regions.IN.network_social,1);assert.equal(r.regions.IN.explicit_telegram,1);assert.equal(r.regions.US.network_social,1);assert.equal(r.regions.US.currently_valid_older,1);
 assert(r.candidates.every(x=>x.requires_own_affiliated_conversion&&x.commission_verified===false));
 assert(r.candidates.some(x=>x.campaign_id===5&&x.telegram_evidence==="explicit_terms_and_social_allowed"));
 assert(r.brands.find(x=>x.campaign_id===4).telegram_gate_reasons.includes("api_terms_denied"));
 assert(!r.candidates.some(x=>[3,4,6,7,8].includes(x.campaign_id)));
 assert.equal(r.commission_verified,0);assert(r.api_requests<=26);
 const out=JSON.stringify(r);for(const x of [stubKey,"https:","PRIVATE_MARKER","important_info_html","Telegram = allowed"])assert(!out.includes(x));
});
test("feed-first read-only caps 16 details/5 total offer pages and stops on provider throttling",async()=>{
 let calls=0,details=0,pages=0;const rows=Array.from({length:70},(_,i)=>({...base,id:200+i,name:"Brand "+i,campaign_type:"CPS",countries:[{iso:"IN",id:252}],access_status:"open",payout:"4%",payout_currency:"INR",social_media_publishers_allowed:true,important_info_html:"Social media ads not allowed.",media:{allowed:["Social Media","Deals"],disallowed:[]}}));
 const r=await discoverFeedFirst({key:stubKey,now,fetchImpl:async(url,opts)=>{calls++;assert.equal(opts.method,"GET");const u=new URL(url);
  if(u.pathname.endsWith("/channels/900101"))return resp(channels[900101]);
  if(u.pathname.endsWith("/countries"))return resp([{id:252,iso:"IN"},{id:233,iso:"US"}]);
  if(u.pathname.endsWith("/campaigns"))return resp([]);
  if(u.pathname.includes("/campaigns/")){details++;return resp(rows.find(x=>x.id===Number(u.pathname.split("/").at(-1))));}
  if(u.pathname.endsWith("/offers")){pages++;return resp(rows.map((c,i)=>offer(900101,500+i,c,{title:"Cotton shirt",offer_type:"deal",updated_at:"2027-01-01T07:30:00Z"})));}
  throw Error("unexpected");
 }});
 assert.equal(details,16);assert.equal(pages,2);assert(calls<=26);assert.equal(r.campaign_details_checked,16);assert.equal(r.global_offer_pages.length,2);assert(r.target_offer_pages.length<=3);
 let stopped=0;const h=await discoverFeedFirst({key:stubKey,now,fetchImpl:async()=>{stopped++;return resp({},429);}});assert.equal(stopped,1);assert.equal(h.status,"rate_limit");
});
