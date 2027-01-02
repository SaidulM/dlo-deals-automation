import {test} from "node:test";
import assert from "node:assert/strict";
import worker,{safeUrl,trackingUrl,merchantUrl,offerMerchant,priceFields,detectCategory,permits,publicDeal,safeJson,runOffers,runTelegramOffers,telegramEligibilityDiagnostic,effectiveRecords} from "./worker.js";
const base="https://worker.example.com", admin="x".repeat(48);
const kv=(initial={})=>({data:new Map(Object.entries(initial)),writes:[],async get(k){return this.data.get(k)??null;},async put(k,v){this.writes.push(k);this.data.set(k,v);}});
const environment=()=>({ADMIN_SECRET:admin,DEALS_KV:kv(),CUELINKS_API_KEY:"fake-key",BOT_TOKEN:"fake-token",CHANNEL_ID:"@test",FB_PAGE_ID:"never",FB_PAGE_ACCESS_TOKEN:"never"});
const fakeDb=()=>({rows:[],mode:"ok",prepare(sql){assert.match(sql,/INSERT OR IGNORE INTO telegram_delivery_receipts/);return {bind:(cid,id,key,ts)=>({run:async()=>{if(this.mode==="throw")throw Error("unavailable");if(this.mode==="uncertain")return {success:false};assert.match(key,/^[a-f0-9]{64}$/);if(this.mode==="duplicate"||this.rows.some(x=>x.cid===cid&&(x.id===id||x.key===key)))return {success:true,meta:{changes:0}};this.rows.push({cid,id,key,ts});return {success:true,meta:{changes:1}};}})}}});
const mockedBotProof=url=>{
 if(url.includes("/getMe"))return response({ok:true,result:{id:12345,is_bot:true}});
 if(url.includes("/getChatMember"))return response({ok:true,result:{user:{id:12345},status:"administrator",can_post_messages:true}});
 if(url.includes("/getChat?"))return response({ok:true,result:{id:-100123456789,type:"channel",username:"testchannel"}});
 return null;
};
const cutover=()=>({TELEGRAM_EXPECTED_CHAT_ID:"-100123456789",TELEGRAM_PUBLISHER_MODE:"worker",CUELINKS_NATIVE_AUTOPUBLISH_DISABLED:"1",TELEGRAM_NATIVE_OFF_AFTER:new Date(Date.now()-3600000).toISOString(),TELEGRAM_DELIVERY_DB:fakeDb()});
const freshness=()=>({start_date:new Date(Date.now()-86400000).toISOString().slice(0,10),end_date:new Date(Date.now()+86400000).toISOString().slice(0,10),created_at:new Date(Date.now()-60000).toISOString()});
const privateProjection=async env=>(await effectiveRecords(env)).map(x=>publicDeal(x,env)).filter(Boolean);
const req=(p,opts={})=>new Request(base+p,opts);
const post=(p,body,auth,origin=base)=>req(p,{method:"POST",headers:{"Content-Type":"application/json",...(origin?{Origin:origin}:{}),...(auth?{Authorization:"Bearer "+auth}:{})},body:JSON.stringify(body)});
const c={access_status:"approved",social_media_publishers_allowed:true,platforms:{allowed:["Web","Mobile Web"],disallowed:["iOS App"]},media:{allowed:["Deals","Telegram"],disallowed:["POP Traffic"]}};
const sample={...freshness(),id:42,status:"live",campaign_id:1,title:"Jockey Men's Cotton Boxer Brief",campaign_name:"Jockey",description:"Cotton basics",tracking_url:"https://linksredirect.com/?url="+encodeURIComponent("https://jockey.in/product/42"),image_url:"https://images.example.com/shirt.jpg",discount_price:299,percent_off:20};
const response=x=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
test("all public write routes fail closed without secret or authorization",async()=>{
 const env=environment();let count=0;const orig=globalThis.fetch;globalThis.fetch=()=>{count++;throw Error("unexpected network");};
 try{
  for(const path of ["/publish","/run-cuelinks-now","/admin/publish","/admin/run","/admin/reconcile","/admin/logout"]){
   assert.equal((await worker.fetch(post(path,{},undefined),env)).status,401);
   assert.equal((await worker.fetch(post(path,{},admin),{...env,ADMIN_SECRET:""})).status,503);
   assert.equal((await worker.fetch(post(path,{},admin,"https://evil.com"),env)).status,403);
   assert.equal((await worker.fetch(req(path,{method:"OPTIONS"}),env)).status,401);
  }
  assert.equal((await worker.fetch(req("/admin"),env)).headers.get("Location"),"/admin/login");
  assert.equal((await worker.fetch(req("/deals.json",{method:"POST"}),env)).status,405);
  assert.equal(count,0);assert.equal(env.DEALS_KV.writes.length,0);
 }finally{globalThis.fetch=orig;}
});
test("signed owner session has secure cookie, tamper protection, strict origin and logout",async()=>{
 const env=environment();let login=await worker.fetch(req("/admin/login",{method:"POST",headers:{Origin:base,"Content-Type":"application/x-www-form-urlencoded"},body:"password="+admin}),env);
 assert.equal(login.status,303);const sc=login.headers.get("Set-Cookie");assert.match(sc,/HttpOnly; Secure; SameSite=Strict/);
 const cookie=sc.split(";")[0];assert.equal((await worker.fetch(req("/admin",{headers:{Cookie:cookie}}),env)).status,200);
 assert.equal((await worker.fetch(req("/admin",{headers:{Cookie:cookie+"x"}}),env)).status,303);
 assert.equal((await worker.fetch(req("/admin/run",{method:"POST",headers:{Cookie:cookie,Origin:"https://evil.com","Content-Type":"application/x-www-form-urlencoded"},body:"a=b"}),env)).status,403);
 const logout=await worker.fetch(req("/admin/logout",{method:"POST",headers:{Cookie:cookie,Origin:base,"Content-Type":"application/x-www-form-urlencoded"},body:""}),env);
 assert.equal(logout.status,303);assert.match(logout.headers.get("Set-Cookie"),/Max-Age=0/);
});
test("strict URLs reject unsafe, lookalikes and wrapping",()=>{
 for(const x of ["http://amazon.in","javascript:alert(1)","https://127.0.0.1/","https://2130706433/","https://foo.local/","https://amazon.in:8443/","https://foo:bar@amazon.in/"])assert.equal(safeUrl(x),null,x);
 assert.equal(merchantUrl("https://amazon.in.evil.com"),null);assert.equal(trackingUrl("https://evilclnk.in/x"),null);assert.equal(merchantUrl("https://clnk.in/abcdef"),null);
 assert.equal(offerMerchant("https://clnk.in/x",{}),null);
 assert.equal(offerMerchant(sample.tracking_url,{}),"https://jockey.in/product/42");
});
test("category and price classification ignores store bleed and gift thresholds",()=>{
 for(const [title,category] of [["Jockey Men's Boxer Brief","Outfits & Fashion"],["Free gift worth ₹500 on purchase above ₹999",""],["Kashmiri Wool Shawl","Outfits & Fashion"],["Leather Satchel","Outfits & Fashion"],["Sirona Menstrual Cup","Beauty & Cosmetics"]])assert.equal(detectCategory({title,store:"Amazon",description:""}),category,title);
 assert.equal(priceFields({title:"Free gift worth ₹500 on order above ₹999",discount_price:500}).price,"");
 assert.equal(priceFields({title:"Save ₹300",discount_price:300}).price,"");
 assert.equal(priceFields({title:"Shawl from ₹499",discount_price:499}).price,"");
 assert.equal(priceFields({title:"Satchel",discount_price:799}).price,"₹799");
});
test("campaign permissions and public projection fail closed",()=>{
 assert.equal(permits(c,"website"),true);assert.equal(permits(c,"telegram"),true);
 assert.equal(permits({...c,access_status:"pending"},"website"),false);
 assert.equal(permits({...c,media:{allowed:["Deals"]}},"telegram"),false);
 const d=publicDeal({id:"legacy",title:"Jockey Briefs",url:"https://jockey.in/p",price:"₹99",image_url:"javascript:alert(1)",secret:"private"});
 assert.equal(d.url,"");assert.equal(d.affiliate_verified,false);assert.equal(d.price,"");assert.equal(d.image_url,"");assert.equal(d.secret,undefined);
 assert(!safeJson({x:"</script><script>alert(1)</script>"}).includes("<"));
});
test("authenticated direct, wrapped and invalid requests don't reach conversion or KV",async()=>{
 const env=environment();const old=globalThis.fetch;globalThis.fetch=()=>{throw Error("unexpected network")};
 try{
 for(const body of [{title:"Jockey Brief",url:"http://jockey.in/x"},{title:"Jockey Boxer",url:"https://clnk.in/x"},{title:"Shawl",url:"https://amazon.in/x",link_mode:"direct"},{title:"Satchel",url:"https://amazon.in/x",image_url:"javascript:bad"}])assert.equal((await worker.fetch(post("/publish",body,admin),env)).status,400);
 assert.equal(env.DEALS_KV.writes.length,0);
 }finally{globalThis.fetch=old;}
});

test("conversion failures and closed campaigns cannot silently save direct fallback",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"},old=globalThis.fetch;
 for(const scenario of ["not_affiliated","wrong_host","pending","wrong_cid","wrong_original"]){
 globalThis.fetch=async(url)=>{const proof=mockedBotProof(url);if(proof)return proof;
  if(url.endsWith("/channels/22"))return response({data:{id:22,status:"approved",source_url:"https://shop.example.com/",category:"Website / Blog"}});
  if(url.endsWith("/links/convert"))return response({data:{affiliated:scenario!=="not_affiliated",tracking_url:scenario==="wrong_host"?"https://amazon.in/p":pinned("https://jockey.in/product/42",scenario==="wrong_cid"?"23":"22"),original_url:scenario==="wrong_original"?"https://jockey.in/product/99":"https://jockey.in/product/42",campaign:{id:1}}});
  if(new URL(url).pathname.endsWith("/campaigns/1"))return response({data:{...c,access_status:scenario==="pending"?"pending":"approved"}});
  throw Error("unexpected network");
 };
 const r=await worker.fetch(post("/publish",{title:"Jockey Boxer",url:"https://jockey.in/product/42"},admin),env);
 assert.equal(r.status,422);assert.equal(env.DEALS_KV.writes.length,0);
 }
 globalThis.fetch=old;
});
test("malicious legacy title cannot break HTML or JSON, unverified link hidden",async()=>{
 const env=environment();env.DEALS_KV.data.set("deals_list",JSON.stringify([{id:"bad",title:"Jockey Boxer </script><script>alert(1)</script>",description:'" onclick="evil()"',url:"javascript:alert(1)",image_url:"https://img.example.com/a.jpg"}]));
 const page=await (await worker.fetch(req("/"),env)).text();assert(!page.includes("<script>"));assert(!page.includes('href="javascript:'));assert(!page.includes("Jockey Boxer"));assert(!page.includes('onclick="evil'));
 const j=await (await worker.fetch(req("/deals.json"),env)).json();assert.deepEqual(j,[]);
});
test("documented clnk URL with encoded merchant can be re-converted; opaque link cannot",()=>{
 const x="https://clnk.in/?cid=1&source=api&url="+encodeURIComponent("https://jockey.in/product/42");
 assert.equal(offerMerchant(x,{}),"https://jockey.in/product/42");
 assert.equal(offerMerchant("https://clnk.in/?url="+encodeURIComponent("https://evil.com/x"),{}),null);
});

test("expired verified historical record stays but CTA disabled",()=>{
 const d=publicDeal({id:"expired",title:"Shawl",url:"https://clnk.in/abc",affiliate_verified:true,end_date:"2020-01-01",image_url:"https://images.example.com/p.jpg"});
 assert.equal(d.id,"expired");assert.equal(d.url,"");assert.equal(d.affiliate_verified,false);
});
test("owner dashboard includes all stored inventory, truthful counts, and no raw credentials",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"};
 env.DEALS_KV.data.set("deals_list",JSON.stringify([
  {id:"cue-a",title:"Wool Shawl",store:"Demo",affiliate_verified:true,url:"https://clnk.in/now?cid=22",affiliate_checked_at:new Date().toISOString(),affiliate_channel_id:"22",affiliate_site:"https://shop.example.com",discount_price:299,price:"₹299",price_source:"cuelinks_discount_price",added_at:"2026-12-29",merchant_url:"https://jockey.in/private-product",secret:"dont-expose"},
  {id:"manual-b",title:"Jockey Brief </script><script>test</script>",store:'<img onerror="test">',url:"javascript:bad",added_at:"2026-12-30"},
  {id:"old-c",title:"Legacy unknown item",url:"https://evil.com/x",added_at:"2025-01-01"},
  {id:"expired-d",title:"Leather Satchel",url:"https://clnk.in/expired",affiliate_verified:true,end_date:"2020-01-01"}
 ]));
 env.DEALS_KV.data.set("posted_ids",JSON.stringify(["cue-a","manual-b","old-c","expired-d"]));
 const unauth=await worker.fetch(req("/admin"),env);assert.equal(unauth.status,303);assert.equal(await unauth.text(),"");
 const r=await worker.fetch(req("/admin",{headers:{Authorization:"Bearer "+admin}}),env);
 assert.equal(r.status,200);assert.match(r.headers.get("X-Robots-Tag"),/noindex/);assert.match(r.headers.get("Cache-Control"),/no-store/);
 const h=await r.text();
 for(const expected of ["DLO Deals owner dashboard","Stored records","Verified links","Dedup history IDs","Wool Shawl","Jockey Brief","Legacy unknown item","Not publicly listed","Expired","Cuelinks offer","Owner manual","Legacy/imported","₹299","2026-12-30","/admin/publish","/admin/run","not collected by this Worker"])assert(h.includes(expected),expected);
 for(const hidden of ["https://clnk.in/now?cid=22","https://clnk.in/expired","javascript:bad","https://evil.com/x","private-product","dont-expose","fake-key","fake-token","<script>","<img onerror",admin])assert(!h.includes(hidden),hidden);
 const pub=await worker.fetch(req("/deals.json"),env);assert.equal(pub.status,200);assert(!((await pub.text()).includes("DLO Deals owner dashboard")));
 assert.equal(env.DEALS_KV.writes.length,0);
});
test("login endpoint throttles repeated invalid attempts without KV writes",async()=>{
 const env=environment(),login=()=>worker.fetch(req("/admin/login",{method:"POST",headers:{Origin:base,"Content-Type":"application/x-www-form-urlencoded","CF-Connecting-IP":"192.0.2.40"},body:"password=bad"}),env);
 for(let i=0;i<8;i++)assert.equal((await login()).status,401);
 const limited=await login();assert.equal(limited.status,429);assert.equal(limited.headers.get("Retry-After"),"60");assert.equal(env.DEALS_KV.writes.length,0);
});
test("optional edge rate limiter explicitly rejects login before issuing a cookie",async()=>{
 const env={...environment(),ADMIN_LOGIN_RATE_LIMITER:{async limit({key}){assert(!key.includes("192.0.2.41"));return {success:false};}}};
 const res=await worker.fetch(req("/admin/login",{method:"POST",headers:{Origin:base,"Content-Type":"application/x-www-form-urlencoded","CF-Connecting-IP":"192.0.2.41"},body:"password="+admin}),env);
 assert.equal(res.status,429);assert.equal(res.headers.get("Set-Cookie"),null);
});
const reconcileReq=(offset="0",limit="5",auth=admin,origin=base)=>req("/admin/reconcile",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Origin:origin,...(auth?{Authorization:"Bearer "+auth}:{})},body:new URLSearchParams({offset,limit})});
const legacy=(id,title,url,extra={})=>({id,title,url,description:"Current store terms",store:"Demo",added_at:"2026-12-29",...extra});
const wrapped=(path)=>"https://linksredirect.com/?url="+encodeURIComponent(path);
const pinned=(path,cid="22")=>"https://linksredirect.com/?cid="+cid+"&source=api&url="+encodeURIComponent(path);
test("reconciliation is bounded, authenticated and requires explicit approved owned website channel",async()=>{
 const env=environment(),orig=globalThis.fetch;let n=0;globalThis.fetch=()=>{n++;throw Error("unexpected network")};
 try{
 assert.equal((await worker.fetch(reconcileReq("0","5",null),env)).status,401);
 assert.equal((await worker.fetch(reconcileReq("0","5",admin,"https://evil.com"),env)).status,403);
 assert.equal((await worker.fetch(reconcileReq("0","6"),env)).status,400);
 assert.equal((await worker.fetch(reconcileReq("0","5"),env)).status,422);
 assert.equal(n,0);assert.equal(env.DEALS_KV.writes.length,0);
 }finally{globalThis.fetch=orig;}
});

test("reconciliation rejects wrong owner channel, mismatched CID, closed campaign, and mismatched offer",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"};
 const product="https://jockey.in/product/42";env.DEALS_KV.data.set("deals_list",JSON.stringify([legacy("cue-42","Jockey Boxer",wrapped(product))]));
 const orig=globalThis.fetch;
 try{
 for(const scenario of ["source_mismatch","unapproved_channel","offer_mismatch","campaign_pending","wrong_cid","opaque","false_affiliated","wrong_original"]){
 globalThis.fetch=async(url)=>{const proof=mockedBotProof(url);if(proof)return proof;
 if(url.endsWith("/channels/22"))return response({data:{id:22,status:scenario==="unapproved_channel"?"pending":"approved",source_url:scenario==="source_mismatch"?"https://other.example.com/":"https://shop.example.com/",category:"Website / Blog"}});
 if(url.includes("/offers/42?"))return response({data:{id:42,title:scenario==="offer_mismatch"?"Completely unrelated":"Jockey Boxer",status:"live",campaign_id:1,tracking_url:pinned(product),end_date:"2099-01-01"}});
 if(new URL(url).pathname.endsWith("/campaigns/1"))return response({data:{...c,access_status:scenario==="campaign_pending"?"pending":"approved"}});
 if(url.endsWith("/links/convert"))return response({data:{affiliated:scenario!=="false_affiliated",tracking_url:scenario==="opaque"?"https://clnk.in/opaque":pinned(product,scenario==="wrong_cid"?"23":"22"),original_url:scenario==="wrong_original"?"https://jockey.in/product/other":product,campaign:{id:1}}});
 throw Error("unexpected");
 };
 const r=await worker.fetch(reconcileReq("0","1"),env),out=await r.json();
 if(scenario==="source_mismatch"||scenario==="unapproved_channel")assert.equal(r.status,422);else assert.equal(out.verified,0,scenario);
 assert.equal(env.DEALS_KV.writes.length,0,scenario);
 assert.equal((await privateProjection(env))[0].url,"");
 }
 }finally{globalThis.fetch=orig;}
});



test("old storefront redirects only to configured canonical origin, preserving safe search and deal parameters",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com"};
 const qs="?deal=cue-42&q=men%27s+boxers&category=Outfits+%26+Fashion&redirect=https%3A%2F%2Fevil.com&token=private";
 const r=await worker.fetch(req("/"+qs),env);assert.equal(r.status,301);
 const location=new URL(r.headers.get("Location"));assert.equal(location.origin,"https://shop.example.com");assert.equal(location.pathname,"/");assert.equal(location.searchParams.get("deal"),"cue-42");assert.equal(location.searchParams.get("q"),"men's boxers");assert.equal(location.searchParams.get("category"),"Outfits & Fashion");assert.equal(location.searchParams.has("redirect"),false);assert.equal(location.searchParams.has("token"),false);
 const head=await worker.fetch(req("/index.html?deal=%2F%2Fevil.com&q=%0d%0a", {method:"HEAD"}),env);assert.equal(head.status,301);assert.equal(head.headers.get("Location"),"https://shop.example.com/");assert.equal(await head.text(),"");
 assert.equal((await worker.fetch(new Request("https://shop.example.com/"),env)).status,200);
 assert.equal((await worker.fetch(req("/"),{...env,PUBLIC_SITE_URL:"javascript:bad"})).status,200);
 assert.equal((await worker.fetch(req("/admin"),env)).headers.get("Location"),"/admin/login");
 assert.equal((await worker.fetch(req("/admin"),{...env,ADMIN_SECRET:""})).status,503);
 assert.equal(env.DEALS_KV.writes.length,0);
});
test("old data and feeds remain readable and noindex; robots permits redirects and sitemap is canonical",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com"};
 for(const path of ["/deals.json","/rss.xml","/feed.xml"]){
   for(const method of ["GET","HEAD"]){
     const r=await worker.fetch(req(path,{method}),env);assert.equal(r.status,200);assert.equal(r.headers.get("X-Robots-Tag"),"noindex, follow");
     if(method==="HEAD")assert.equal(await r.text(),"");
     const canon=await worker.fetch(new Request("https://shop.example.com"+path,{method}),env);assert.equal(canon.status,200);assert.equal(canon.headers.get("X-Robots-Tag"),null);
   }
 }
 const robots=await (await worker.fetch(req("/robots.txt"),env)).text();assert.match(robots,/Disallow: \/admin/);assert(!robots.includes("Disallow: /\n"));assert.match(robots,/Sitemap: https:\/\/shop.example.com\/sitemap.xml/);
 const sitemap=await (await worker.fetch(req("/sitemap.xml"),env)).text();assert.match(sitemap,/<loc>https:\/\/shop.example.com\/<\/loc>/);
});
test("coupon projection is separate from physical items and never treats conditional value as product price",()=>{
 const raw={id:"legacy-c",title:"Free gift worth ₹500 on purchase above ₹999",url:"https://evil.com",discount_price:500,price_source:"cuelinks_discount_price",price:"₹500"};
 const coupon=publicDeal(raw);assert.equal(coupon.offer_kind,"coupon");assert.equal(coupon.category,"Coupons");assert.equal(coupon.price,"");assert.equal(coupon.url,"");
 const official=publicDeal({id:"c2",offer_type:"coupon",title:"Extra 10% off order",percent_off:10});assert.equal(official.offer_kind,"coupon");
 const actual=publicDeal({id:"p",title:"Kashmiri Wool Shawl",discount_price:799,price_source:"cuelinks_discount_price",price:"₹799"});assert.equal(actual.offer_kind,"product");assert.equal(actual.category,"Outfits & Fashion");assert.equal(actual.price,"₹799");
 const code=publicDeal({id:"c3",title:"Jockey Boxer – use coupon code",discount_price:499});assert.equal(code.offer_kind,"coupon");assert.equal(code.price,"");
 assert.equal(publicDeal({id:"unknown",title:"Exclusive offer"}),null);
 assert.equal(publicDeal({id:"digital",offer_type:"coupon",title:"Web hosting coupon"}),null);
});
test("generic BOGO and storewide promotions are coupons; specific discounted physical items stay products",()=>{
 for(const title of [
 "Sugar Beauty Rush | Get 2 and Get 1 Free",
 "Fyva Buy 1 Get 1 FREE on Clothing",
 "BOGO sale on cosmetics",
 "B1G1 — Fashion Weekend",
 "Flat 30% Off on Clothing",
 "Up to 60% Off on Shoes",
 "20% storewide discount",
 "15% off on all orders",
 "Get 10% off on your cart",
 "Save more across the entire collection",
 "2+1 Free on Skincare"
 ]){
   const p=publicDeal({id:"promo",title,discount_price:499,price_source:"cuelinks_discount_price",price:"₹499"});assert.equal(p?.offer_kind,"coupon",title);assert.equal(p.price,"",title);
 }
 for(const title of ["Jockey Men's Cotton Boxer Brief - 20% off","Kashmiri Wool Shawl at 30% discount","Leather Satchel","Sirona Menstrual Cup","Samsung Galaxy smartphone – 10% off","Running Shoes 15% Off"]){
   assert.equal(publicDeal({id:"item",title})?.offer_kind,"product",title);
 }
 for(const title of ["Sugar Beauty Rush","Fyva Clothing Collection","Jockey Weekend","Electronics clearance","Exclusive savings"]){
   assert.equal(publicDeal({id:"unknown",title}),null,title);
 }
});
test("specific cotton briefs BOGO remains product with conditional price hidden",()=>{
 const d=publicDeal({id:"real-title",title:"Up to 60% Off Men's Cotton Briefs + BOGO Special!",description:"Enjoy up to 60% off men's cotton briefs and a buy one get one offer.",discount_price:499,price_source:"cuelinks_discount_price",price:"₹499"});
 assert.equal(d.offer_kind,"product");assert.equal(d.category,"Outfits & Fashion");assert.equal(d.price,"");
 for(const title of ["Sirona Year End Buy 2 Get 1 Free + Free Gift on Spend Above Rs999","Sugar Christmas Sale + Free Gift on Order Above Rs549","Fyva Buy 1 Get 1 FREE on Clothing","Sugar Beauty Rush | Get 2 and Get 1 Free","Glamour 50% Off All Styles"]){
  assert.equal(publicDeal({id:"promo",title})?.offer_kind,"coupon",title);
 }
});



test("raw verified flag cannot bypass current website channel, proof TTL or safe owner dashboard",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"};
 const product="https://jockey.in/product/42",fresh={affiliate_verified:true,affiliate_channel_id:"22",affiliate_site:"https://shop.example.com",affiliate_checked_at:new Date().toISOString()};
 const fixture=[
  {id:"manual-current",title:"Current Jockey Boxer",url:pinned(product),...fresh},
  {id:"manual-no-cid",title:"No CID Jockey Boxer",url:wrapped(product),...fresh},
  {id:"manual-wrong-cid",title:"Wrong CID Jockey Boxer",url:pinned(product,"23"),...fresh},
  {id:"manual-no-proof",title:"No proof Jockey Boxer",url:pinned(product),affiliate_verified:true},
  {id:"manual-old",title:"Old Jockey Boxer",url:pinned(product),...fresh,affiliate_checked_at:new Date(Date.now()-8*86400000).toISOString()},
  {id:"manual-future",title:"Future Jockey Boxer",url:pinned(product),...fresh,affiliate_checked_at:new Date(Date.now()+86400000).toISOString()},
  {id:"manual-wrong-site",title:"Wrong site Jockey Boxer",url:pinned(product),...fresh,affiliate_site:"https://other.example.com"},
  {id:"manual-wrong-channel",title:"Wrong channel Jockey Boxer",url:pinned(product),...fresh,affiliate_channel_id:"23"},
  {id:"manual-invalid-date",title:"Invalid date Jockey Boxer",url:pinned(product),...fresh,end_date:"bogus"}
 ];
 const reviewedAt=Date.now()-1000,fingerprint="a".repeat(64),reviews={};for(let i=0;i<fixture.length;i++){const d=fixture[i];d.id="cue-"+(900000+i);d.campaign_id=123;d.commission_proof={fingerprint,reviewedAt,verifiedCategory:""};reviews["website:"+(900000+i)]={campaignId:123,termsVerified:true,fingerprint,reviewedAt};}env.DLO_COMMISSION_REVIEWS_JSON=JSON.stringify(reviews);
 const raw=JSON.stringify(fixture);env.DEALS_KV.data.set("deals_list",raw);
 const orig=globalThis.fetch;globalThis.fetch=()=>{throw Error("public read must not do network")};
 try{
  const data=await privateProjection(env);
  assert.equal(data.length,fixture.length);assert.equal(data.filter(x=>x.affiliate_verified).length,1);assert.equal(data[0].url,pinned(product));
  assert(data.slice(1).every(x=>x.url===""&&!x.affiliate_verified));
  assert(data.every(x=>x.affiliate_channel_id===undefined&&x.affiliate_site===undefined));
  const dashboard=await (await worker.fetch(req("/admin",{headers:{Authorization:"Bearer "+admin}}),env)).text();
  assert.equal((dashboard.match(/>Affiliate link<\/a>/g)||[]).length,1);
  assert(!dashboard.includes("cid=23"));assert(!dashboard.includes(wrapped(product)));
  for(const changed of [{CUELINKS_WEBSITE_CHANNEL_ID:"99"},{PUBLIC_SITE_URL:"https://new.example.com"},{CUELINKS_WEBSITE_CHANNEL_ID:""}]){
   const view=await privateProjection({...env,...changed});assert(view.every(x=>!x.url&&!x.affiliate_verified));
  }
  assert.equal(env.DEALS_KV.data.get("deals_list"),raw);assert.equal(env.DEALS_KV.writes.length,0);
 }finally{globalThis.fetch=orig;}
});



test("explicit merchant policy and Telegram permission take precedence over generic media",()=>{
 assert.equal(permits({...c,media:{allowed:["Social Media"]}},"telegram","https://amazon.in/dp/abc"),true);
 assert.equal(permits({...c,social_media_publishers_allowed:false,media:{allowed:["Social Media"]}},"telegram","https://amazon.in/dp/abc"),false);
 assert.equal(permits({...c,media:{allowed:["Telegram"],disallowed:["Social Media"]}},"telegram","https://amazon.in/dp/abc"),false);
 assert.equal(permits(c,"telegram","https://amazon.in/dp/abc"),true);
 assert.equal(permits(c,"telegram","https://flipkart.com/p/abc"),true);
 for(const merchant of ["myntra.com","ajio.com","meesho.com"])assert.equal(permits(c,"telegram","https://"+merchant+"/p/abc"),false);
 assert.equal(permits(c,"website","https://myntra.com/p/abc",true),true);
 assert.equal(permits(c,"website","https://ajio.com/p/abc",true),false);
 assert.equal(permits(c,"website","https://ajio.com/p/abc",false),false);
 assert.equal(permits(c,"website","https://meesho.com/p/abc",false),false);
 assert.equal(permits(c,"website","https://meesho.com/",true),false);
 assert.equal(permits(c,"website","https://meesho.com/",false),true);
 assert.equal(permits({...c,payout_categories:[{name:"Electronics & Devices",payout:"0"},{name:"Other",payout:"4"}]},"website","https://amazon.in/dp/abc",true,"","Electronics & Devices"),false);
 assert.equal(permits({...c,payout_categories:[{name:"All",payout:"0.00"}]},"website","https://amazon.in/dp/abc"),false);
});
test("generic any-item BOGO is coupon; numeric individual BOGO never fabricates price",()=>{
 const generic=publicDeal({id:"generic",title:"Buy any 2 shirts get 1 free",discount_price:300,price_source:"cuelinks_discount_price",price:"₹300"});
 assert.equal(generic.offer_kind,"coupon");assert.equal(generic.price,"");
 const item=publicDeal({id:"specific",title:"Buy 1 Get 1 Men's Cotton Briefs",discount_price:299,price_source:"cuelinks_discount_price",price:"₹299"});
 assert.equal(item.offer_kind,"product");assert.equal(item.price,"");
});







test("Telegram eligibility diagnostic is independent GET-only fresh source scan, never conversion or delivery",async()=>{
 const orig=globalThis.fetch,now=Date.parse("2027-01-01T08:00:00Z"),calls=[],product="https://jockey.in/product/42";
 const env={...environment(),TELEGRAM_PUBLISHER_MODE:"native",CUELINKS_TELEGRAM_CHANNEL_ID:"23",CHANNEL_ID:"@testchannel",CUELINKS_WEBSITE_CHANNEL_ID:""};
 const offer={...sample,created_at:"2027-01-01T07:59:00Z",start_date:"2027-01-01",end_date:"2027-01-02",tracking_url:pinned(product,"23")};
 globalThis.fetch=async(url,opts)=>{const proof=mockedBotProof(url);if(proof)return proof;
  calls.push(url);assert.equal(opts.method??"GET","GET");assert.equal(opts.headers.Authorization,"Token fake-key");
  if(url.endsWith("/channels/23"))return response({data:{id:23,status:"approved",source_url:"https://t.me/testchannel",category:"Telegram"}});
  if(url.includes("/offers?")){const q=new URL(url).searchParams;assert.equal(q.get("channel_id"),"23");assert.equal(q.get("sort"),"created_at");assert.equal(q.get("valid_on"),"2027-01-01");return response({data:[offer,offer,{...offer,id:43,tracking_url:pinned(product,"22")},{...offer,id:44,created_at:"2026-12-29T08:00:00Z"},{...offer,id:45,end_date:undefined},{...offer,id:46,campaign_id:2},{...offer,id:47,tracking_url:pinned("https://myntra.com/fashion","23")} ]});}
  if(new URL(url).pathname.endsWith("/campaigns/1"))return response({data:c});
  if(url.endsWith("/campaigns/2"))return response({data:{...c,media:{allowed:["Deals"]}}});
  throw Error("unexpected");
 };
 try{
 const result=await telegramEligibilityDiagnostic(env,now);
 assert.deepEqual(result,{status:"eligibility_only_cutover_unconfirmed",fetched:7,fresh:2,media_candidates:1,conversion_verified:0,telegram_credential:"configuration_required"});
 assert.equal(calls.length,4);assert.equal(env.DEALS_KV.writes.length,0);assert(!calls.some(x=>x.includes("telegram.org")||x.includes("/links/convert")));
 }finally{globalThis.fetch=orig;}
});

test("actual scheduled entry point runs optional independent Telegram eligibility scan only on explicit opt-in",async()=>{
 const orig=globalThis.fetch,log=console.log,calls=[],logs=[],env={...environment(),CUELINKS_TELEGRAM_CHANNEL_ID:"23",CHANNEL_ID:"@testchannel"};
 globalThis.fetch=async(url,opts)=>{const proof=mockedBotProof(url);if(proof)return proof;
  calls.push(url);assert.equal(opts.method??"GET","GET");
  if(url.endsWith("/channels/23"))return response({data:{id:23,status:"approved",source_url:"https://t.me/testchannel",category:"Telegram"}});
  if(url.includes("/offers?"))return response({data:[{...sample,tracking_url:pinned("https://jockey.in/product/42","23")}]});
  if(new URL(url).pathname.endsWith("/campaigns/1"))return response({data:c});
  throw Error("unexpected");
 };
 console.log=(...args)=>logs.push(args);
 const tick=async()=>{let p;await worker.scheduled({},env,{waitUntil(x){p=x;}});await p;};
 try{
  await tick();assert.equal(calls.length,0);assert.equal(logs.length,0);
  env.ENABLE_TELEGRAM_ELIGIBILITY_DIAGNOSTIC="1";
  await tick();
  assert.equal(calls.length,3);assert.equal(env.DEALS_KV.writes.length,0);
  assert.deepEqual(logs,[["Telegram eligibility diagnostic",JSON.stringify({status:"eligibility_only_cutover_unconfirmed",fetched:1,fresh:1,media_candidates:1,conversion_verified:0,telegram_credential:"configuration_required"})]]);
 }finally{globalThis.fetch=orig;console.log=log;}
});

test("all owner archive IDs stay private even with current source and affiliate proof; no data or ledger deletions",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"};
 const old=["cue-990001","cue-990002","cue-990003","cue-990004","cue-990005","cue-990006","cue-990007","cue-990008","cue-990009","cue-990010","cue-990011","cue-990012","cue-990013","cue-990014"];
 const mk=id=>({id,title:"Cotton Shirt "+id,store:"Jockey",offer_type:"deal",source_offer_created_at:new Date(Date.now()-60000).toISOString(),source_offer_start_date:new Date(Date.now()-86400000).toISOString().slice(0,10),end_date:new Date(Date.now()+86400000).toISOString().slice(0,10),added_at:new Date().toISOString().slice(0,10),url:pinned("https://jockey.in/product/"+id),merchant_url:"https://jockey.in/product/"+id,affiliate_verified:true,affiliate_channel_id:"22",affiliate_site:"https://shop.example.com",affiliate_checked_at:new Date().toISOString()});
 const rows=[...old.map(mk),mk("cue-999999"),{...mk("cue-999998"),source_offer_created_at:"2026-12-31T05:00:00Z"},{...mk("cue-999997"),affiliate_verified:false},{...mk("cue-999996"),end_date:""}];
 const reviewedAt=Date.now()-1000,fingerprint="b".repeat(64),reviews={};for(const d of rows){d.campaign_id=123;d.commission_proof={fingerprint,reviewedAt,verifiedCategory:""};reviews["website:"+d.id.slice(4)]={campaignId:123,termsVerified:true,fingerprint,reviewedAt};}env.DLO_COMMISSION_REVIEWS_JSON=JSON.stringify(reviews);
 env.DEALS_KV.data.set("deals_list",JSON.stringify(rows));env.DEALS_KV.data.set("posted_ids",JSON.stringify(old));
 const pub=await(await worker.fetch(req("/deals.json"),env)).json();assert.deepEqual(pub.map(x=>x.id),["cue-999999"]);
 const rss=await(await worker.fetch(req("/rss.xml"),env)).text();assert.match(rss,/cue-999999/);for(const id of old){assert(!rss.includes(id));assert.equal((await worker.fetch(req("/?deal="+id),env)).status,404);}
 const adminPage=await(await worker.fetch(req("/admin",{headers:{Authorization:"Bearer "+admin}}),env)).text();for(const id of old)assert(adminPage.includes(id));assert.match(adminPage,/Archived — private history/);
 assert.equal(env.DEALS_KV.data.get("deals_list"),JSON.stringify(rows));assert.equal(env.DEALS_KV.data.get("posted_ids"),JSON.stringify(old));assert.equal(env.DEALS_KV.writes.length,0);
});

test("five owner-identified campaigns require explicit approval rather than open; existing restrictions retained",()=>{
 for(const [name,url] of [["Amazon","https://amazon.in/dp/a"],["Flipkart","https://flipkart.com/p/a"],["Myntra","https://myntra.com/p/a"],["Meesho","https://meesho.com/"],["AJIO","https://ajio.com/p/a"]]){
  for(const access_status of ["pending","open","rejected"])assert.equal(permits({...c,name,access_status},"website",url,false),false,name+access_status);
  assert.equal(permits({...c,name,access_status:"approved"},"website",url,false),name!=="AJIO");
 }
 assert.equal(permits({...c,name:"Meesho"},"website","https://meesho.com/",true),false);
 assert.equal(permits({...c,access_status:"open"},"website","https://jockey.in/product/42",true),true);
});



test("independent lane blocks wrong CID, wrong conversion target, archive, stale and missing approval",async()=>{
 const product="https://jockey.in/product/42",old=globalThis.fetch;
 try{
 for(const scenario of ["wrong_list","wrong_conversion","wrong_target","not_affiliated","archive","stale","pending","hold","bad_media"]){
  const env={...environment(),...cutover(),CUELINKS_TELEGRAM_CHANNEL_ID:"23",CHANNEL_ID:"@testchannel"};if(scenario==="hold")env.CUELINKS_NATIVE_AUTOPUBLISH_DISABLED="0";
  let sends=0,calls=0;globalThis.fetch=async(url,opts={})=>{const proof=mockedBotProof(url);if(proof)return proof;
    calls++;
    if(url.endsWith("/channels/23"))return response({data:{id:23,status:scenario==="pending"?"pending":"approved",source_url:"https://t.me/testchannel",category:"Telegram"}});
    if(url.includes("/offers?"))return response({data:[{...sample,id:scenario==="archive"?990001:42,created_at:scenario==="stale"?new Date(Date.now()-2*86400000).toISOString():sample.created_at,tracking_url:pinned(product,scenario==="wrong_list"?"22":"23")}]});
    if(new URL(url).pathname.endsWith("/campaigns/1"))return response({data:scenario==="bad_media"?{...c,media:{allowed:["Social Media"]}}:c});
    if(url.endsWith("/links/convert"))return response({data:{affiliated:scenario!=="not_affiliated",tracking_url:pinned(scenario==="wrong_target"?"https://jockey.in/product/99":product,scenario==="wrong_conversion"?"22":"23"),original_url:product,campaign:{id:1}}});
    if(url.includes("api.telegram.org"))sends++;
    throw Error("unexpected");
  };
  await runTelegramOffers(env);assert.equal(sends,0,scenario);assert.equal(env.TELEGRAM_DELIVERY_DB.rows.length,0,scenario);assert.equal(env.DEALS_KV.writes.length,0);if(scenario==="hold")assert.equal(calls,0);
 }
 }finally{globalThis.fetch=old;}
});







test("eligibility diagnostic proves bot credentials even with zero offers, no conversion or writes",async()=>{
 const env={...environment(),...cutover(),CUELINKS_TELEGRAM_CHANNEL_ID:"23",CHANNEL_ID:"@testchannel"},orig=globalThis.fetch,seen=[];
 globalThis.fetch=async(url,opts={})=>{
  seen.push(url);assert.equal(opts.method??"GET","GET");const proof=mockedBotProof(url);if(proof)return proof;
  if(url.endsWith("/channels/23"))return response({data:{id:23,status:"approved",source_url:"https://t.me/testchannel",category:"Telegram"}});
  if(url.includes("/offers?"))return response({data:[]});
  throw Error("unexpected");
 };
 try{const out=await telegramEligibilityDiagnostic(env);assert.equal(out.telegram_credential,"verified");assert.equal(out.fetched,0);assert.equal(out.conversion_verified,0);assert.equal(seen.length,5);assert.equal(env.DEALS_KV.writes.length,0);assert.equal(env.TELEGRAM_DELIVERY_DB.rows.length,0);}
 finally{globalThis.fetch=orig;}
});



// Legacy positive-delivery fixtures moved to shared-scheduler.test.mjs: they no longer
// describe a production publication path. These tests explicitly exercise retired surfaces.
test("legacy direct entry points cannot bypass the reviewed shared source even with full native cutover configuration",async()=>{
 const env={...environment(),...cutover(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22",CUELINKS_TELEGRAM_CHANNEL_ID:"23",CHANNEL_ID:"@testchannel"};
 const old=globalThis.fetch;let calls=0;globalThis.fetch=()=>{calls++;throw Error("network must not run")};
 try{assert.deepEqual(await runOffers(env,true),{ok:false,error:"commission_review_required"});assert.equal((await runTelegramOffers(env)).status,"commission_review_required");
 assert.equal((await worker.fetch(post("/publish",{title:"Jockey Boxer",url:"https://jockey.in/product/42"},admin),env)).status,422);
 const out=await (await worker.fetch(post("/run-cuelinks-now",{},admin),env)).json();assert.equal(out.error,"commission_review_required");
 assert.equal(calls,0);assert.equal(env.DEALS_KV.writes.length,0);assert.equal(env.TELEGRAM_DELIVERY_DB.rows.length,0);
 }finally{globalThis.fetch=old;}
});
test("legacy reconciliation remains read-only and cannot authorize stale/mismatched URLs or mutate raw history",async()=>{
 const env={...environment(),PUBLIC_SITE_URL:"https://shop.example.com",CUELINKS_WEBSITE_CHANNEL_ID:"22"};
 const product="https://jockey.in/product/42",raw=JSON.stringify([legacy("cue-42","Jockey Boxer",wrapped(product)),legacy("manual-1","Jockey Brief",pinned(product,"23"))]);env.DEALS_KV.data.set("deals_list",raw);env.DEALS_KV.data.set("posted_ids","[]");
 const old=globalThis.fetch;let calls=[];globalThis.fetch=async url=>{calls.push(url);assert(url.endsWith("/channels/22"));return response({data:{id:22,status:"approved",source_url:"https://shop.example.com/",category:"Website / Blog"}});};
 try{const out=await (await worker.fetch(reconcileReq("0","2"),env)).json();assert.equal(out.verified,0);assert.deepEqual(out.results.map(x=>x.status),["commission_review_required","commission_review_required"]);assert.equal(calls.length,1);assert.equal(env.DEALS_KV.data.get("deals_list"),raw);assert.equal(env.DEALS_KV.data.get("posted_ids"),"[]");assert.equal(env.DEALS_KV.writes.length,0);assert((await privateProjection(env)).every(x=>!x.url));}finally{globalThis.fetch=old;}
});
