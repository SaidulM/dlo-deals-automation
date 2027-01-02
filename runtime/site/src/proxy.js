import {renderStorefront,renderApprovedRSS,archivedOfferId,CATEGORY_PAGES,COUNTRY_PAGES} from "./storefront.js";
import {pinterestEnabled,renderPinterestRSS,readPinterestPNG} from "./pinterest-feed.js";
export async function handleRequest(request,env,next){
  const brand="DLO Deals", fullname="Discount Loot Offers", title="DLO Deals | Online Shopping Offers in India & the United States", desc="Discover verified online shopping offers and budget finds for India and the United States. Confirm current prices and terms at the merchant before buying.";
  const guideDesc="A practical India online shopping guide: compare final prices, sizes, seller terms and coupon eligibility before ordering.";
  const publicPaths=new Set(["/","/index.html","/rss.xml","/feed.xml","/pinterest.xml","/robots.txt","/sitemap.xml"]);
  const assets=new Map([["/brand-icon.svg","/brand-icon.svg"],["/social-card.png","/social-card.png"],["/pin-guide.png","/pin-guide.png"],["/legal.css","/legal.css"],["/storefront.css","/storefront.css"],["/about","/about"],["/about.html","/about"],["/affiliate-disclosure","/affiliate-disclosure"],["/affiliate-disclosure.html","/affiliate-disclosure"],["/privacy","/privacy"],["/privacy.html","/privacy"],["/shopping-guide","/shopping-guide"],["/shopping-guide.html","/shopping-guide"]]);
  const keys=new Set(["id","deal","src","type","category","country","freshness","store","q","page","sort","search","ref","utm_source","utm_medium","utm_campaign","utm_term","utm_content","utm_id"]);
  const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const regex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  function origin(v){try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.pathname==="/"&&!u.search&&!u.hash?u:null;}catch{return null;}}
  function send(body,status,type="text/plain; charset=utf-8",cache="no-store",noindex=true,extra={}){
    const headers=new Headers({"Content-Type":type,"Cache-Control":cache,"X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","X-Frame-Options":"DENY","Permissions-Policy":"camera=(), microphone=(), geolocation=()","Content-Security-Policy":"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",...extra});
    if(noindex)headers.set("X-Robots-Tag","noindex, nofollow");
    return new Response(request.method==="HEAD"?null:body,{status,headers});
  }
  const unavailable=(reason="unknown")=>{
    // Only fixed internal phase codes; never log request URLs, contents or exception messages.
    console.warn("dlo_frontend_unavailable",reason);
    return send('<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DLO Deals | Temporarily unavailable</title></head><body><main><h1>DLO Deals</h1><p>Deals are temporarily unavailable. Please check back soon.</p></main></body></html>',503,"text/html; charset=utf-8","no-store",true,{"Retry-After":"120"});
  };
  if(!["GET","HEAD"].includes(request.method))return send("Method not allowed",405,undefined,undefined,true,{Allow:"GET, HEAD"});
  const url=new URL(request.url), path=url.pathname;
  const countryPage=COUNTRY_PAGES.find(c=>path==="/country/"+c[0]);
  const categoryPage=CATEGORY_PAGES.find(c=>path==="/category/"+c[0]);
  const pinId=/^\/pin-card\/(cue-[1-9]\d*)\.png$/.exec(path)?.[1];
  const dealId=/^\/deal\/(cue-[1-9]\d*)$/.exec(path)?.[1];
  if((dealId&&archivedOfferId(dealId))||(pinId&&archivedOfferId(pinId)))return send("Not found",404);
  if(!publicPaths.has(path)&&!assets.has(path)&&!categoryPage&&!countryPage&&!dealId&&!pinId)return send("Not found",404);
  if((path==="/"||path==="/index.html")&&[url.searchParams.get("deal"),url.searchParams.get("id")].some(archivedOfferId))return send("Not found",404);
  const site=origin(env.PUBLIC_SITE_URL),up=origin(env.UPSTREAM_ORIGIN);
  if(!site||!up||!up.hostname.endsWith(".workers.dev")||up.hostname.split(".").length!==4||up.origin===site.origin||typeof env.DEALS_ORIGIN?.fetch!=="function")return unavailable("config");
  const preview=url.origin!==site.origin,identity=up.hostname.split(".")[1];
  const pinEnabled=pinterestEnabled(env);
  if(path==="/pinterest.xml"&&!pinEnabled)return send(renderPinterestRSS([],site,identity,Date.now(),false),200,"application/rss+xml; charset=utf-8","no-store",true);
  if(pinId&&!pinEnabled)return send("Not found",404);
  const query=new URLSearchParams();
  for(const [k,v] of url.searchParams)if(keys.has(k)&&!query.has(k)&&v.length<=240&&!/[\u0000-\u001f\u007f]/.test(v))query.append(k,v);
  if(countryPage){for(const k of ["search","q","id","deal","category","type","freshness"])query.delete(k);query.set("country",countryPage[1]);}
  if(categoryPage){query.delete("country");query.delete("freshness");query.delete("search");query.delete("q");query.delete("id");query.delete("deal");query.set("category",categoryPage[1]);query.set("type",categoryPage[1]==="Coupons"?"coupons":categoryPage[1]==="Sales"?"sales":"products");}
  if(dealId){query.delete("country");query.delete("freshness");query.delete("search");query.delete("q");query.delete("category");query.delete("id");query.set("type","all");query.set("deal",dealId);}
  function rewrite(s){
    const r=s.replace(new RegExp(regex(encodeURIComponent(up.origin)),"gi"),encodeURIComponent(site.origin))
      .replace(new RegExp("(?<![a-z0-9.-])"+regex(up.hostname)+"(?![a-z0-9.-])","gi"),site.hostname)
      .replace(/Discount Loot Offers(?!Official)/gi,brand);
    return r.toLowerCase().includes(identity.toLowerCase())||r.toLowerCase().includes(up.hostname.toLowerCase())?null:r;
  }
  function metadata(path="/",documentTitle=title,documentDescription=desc){
    const canonical=site.origin+path, img=site.origin+"/social-card.png";
    return '<title>'+esc(documentTitle)+'</title><meta name="description" content="'+esc(documentDescription)+'"><link rel="canonical" href="'+esc(canonical)+'"><link rel="icon" href="/brand-icon.svg" type="image/svg+xml"><meta property="og:type" content="website"><meta property="og:site_name" content="'+brand+'"><meta property="og:title" content="'+esc(documentTitle)+'"><meta property="og:description" content="'+esc(documentDescription)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:image" content="'+esc(img)+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="DLO Deals, Discount Loot Offers"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(documentTitle)+'"><meta name="twitter:description" content="'+esc(documentDescription)+'"><meta name="twitter:image" content="'+esc(img)+'">';
  }
  function clearHead(head){
    return head.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi,"")
      .replace(/<meta\b[^>]*>/gi,t=>/\b(?:name|property)\s*=\s*["']?(?:description|robots|google-site-verification|p:domain_verify|msvalidate\.01|og:[a-z:_-]+|twitter:[a-z:_-]+)["'\s/>]/i.test(t)?"":t)
      .replace(/<link\b[^>]*>/gi,t=>/\brel\s*=\s*["']?(?:canonical|(?:shortcut\s+)?icon|apple-touch-icon)["'\s/>]/i.test(t)?"":t)
      .replace(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script\s*>/gi,"");
  }
  async function boundedText(r){
    const limit=4000000;
    if(Number(r.headers.get("content-length"))>limit)throw Error("oversized");
    const reader=r.body?.getReader();if(!reader)return "";
    let text="",bytes=0;const decoder=new TextDecoder();
    try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw Error("oversized");}text+=decoder.decode(value,{stream:true});}return text+decoder.decode();}
    finally{reader.releaseLock();}
  }
  if(path==="/robots.txt"){
    const body=preview?"User-agent: *\nDisallow: /\n":"User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /publish\nDisallow: /run-cuelinks-now\nSitemap: "+site.origin+"/sitemap.xml\n";
    return send(body,200,undefined,"public, max-age=300",preview);
  }
  if(path==="/sitemap.xml"){
    let dealPaths=[];
    try{const r=await env.DEALS_ORIGIN.fetch(new Request(new URL("/deals.json",up),{headers:{Accept:"application/json"},redirect:"manual"}));if(r.ok&&(r.headers.get("Content-Type")||"").toLowerCase().includes("application/json"))dealPaths=renderStorefront(JSON.parse(await boundedText(r)),site,new URLSearchParams(),identity,{},Date.now(),{sitemap:true})||[];}catch{/* evergreen pages remain discoverable if upstream is unavailable */}
    const items=["/","/about","/affiliate-disclosure","/privacy","/shopping-guide",...dealPaths].map(p=>"<url><loc>"+esc(site.origin+p)+"</loc></url>").join("");
    return send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+items+"</urlset>",200,"application/xml; charset=utf-8","public, max-age=300",preview);
  }
  if(assets.has(path)){
    if(typeof next!=="function")return unavailable("asset_binding");
    try{
      const a=await next(new Request(new URL(assets.get(path),url.origin),{method:"GET",headers:{Accept:"*/*"}}));
      if(!a.ok)return send("Asset unavailable",a.status===404?404:503);
      const type=a.headers.get("Content-Type")||"application/octet-stream";
      if(type.includes("text/html")){
        const p=path.replace(/\.html$/,""), body=await boundedText(a);
        const t=(body.match(/<title>([^<]*)<\/title>/i)||[])[1]||brand;
        return send(body.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i,h=>clearHead(h).replace(/<\/head\s*>/i,metadata(p,t,p==="/shopping-guide"?guideDesc:desc)+"</head>")),200,"text/html; charset=utf-8","public, max-age=300",preview);
      }
      if(request.method==="HEAD"){await a.body?.cancel();return send(null,200,type,"public, max-age=86400",preview);}
      return send(a.body,200,type,"public, max-age=86400",preview);
    }catch{return unavailable("asset_read");}
  }
  const isHtml=path==="/"||path==="/index.html"||!!categoryPage||!!countryPage||!!dealId;
  // This internal read is the upstream's explicit public projection. It is
  // never a routable JSON endpoint on this facade; unknown /deals.json stays 404.
  // Build our own complete document instead of passing through the upstream's
  // implicit-head/body legacy markup or trusting product CTA text.
  const target=new URL("/deals.json",up);
  let phase="origin_fetch";
  try{
    const r=await env.DEALS_ORIGIN.fetch(new Request(target,{method:"GET",headers:{Accept:"application/json"},redirect:"manual"}));
    if(r.status===404)return send("Not found",404);
    if(r.status!==200)return unavailable("origin_status");
    const type=(r.headers.get("Content-Type")||"").toLowerCase();
    if(!type.includes("application/json"))return unavailable("origin_mime");
    phase="origin_body";
    let body=await boundedText(r);
    if(path==="/pinterest.xml"||pinId){
      phase="pinterest_projection";const data=JSON.parse(body);if(!Array.isArray(data))return unavailable("projection_shape");
      if(pinId){phase="pinterest_card";const png=await readPinterestPNG(pinId,data,site,identity,Date.now(),pinEnabled);if(!png)return send("Not found",404);return send(png,200,"image/png","no-store",preview);}
      body=renderPinterestRSS(data,site,identity,Date.now(),pinEnabled);
    }else if(isHtml){
      phase="projection_parse";
      const data=JSON.parse(body);
      if(!Array.isArray(data))return unavailable("projection_shape");
      phase="storefront_render";
      // Escaped server-rendered template validates explicit affiliate status,
      // HTTPS tracking host, date and privacy. Do not reparse via a second
      // runtime-only HTMLRewriter stream; no untrusted HTML is passed through.
      body=renderStorefront(data,site,query,identity,
        !preview&&path==="/"?{google:env.GOOGLE_SITE_VERIFICATION,pinterest:env.PINTEREST_DOMAIN_VERIFICATION}:{},Date.now(),{category:categoryPage,country:countryPage,deal:dealId});
      if(dealId&&body===null)return send("Not found",404);
    }else{
      phase="feed_render";
      const data=JSON.parse(body);
      if(!Array.isArray(data))return unavailable("projection_shape");
      body=renderApprovedRSS(data,site,identity);
    }
    if(body===null||body.toLowerCase().includes(identity.toLowerCase()))return unavailable("privacy_guard");
    phase="response";
    const facet=isHtml&&!categoryPage&&!countryPage&&!dealId&&["deal","id","category","type","country","freshness","store","q","search","sort","page"].some(k=>query.has(k));
    return send(body,200,isHtml?"text/html; charset=utf-8":"application/xml; charset=utf-8","no-store",preview,!preview&&facet?{"X-Robots-Tag":"noindex, follow"}:{});
  }catch{return unavailable(phase);}
}
