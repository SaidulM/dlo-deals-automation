// Generate private deployment files only; never commit generated runtime or config.
// Node 24, no dependencies or network.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=path.dirname(fileURLToPath(import.meta.url));
const fail=()=>{throw Error("Invalid or incomplete deployment configuration (values redacted)");};
const id=v=>typeof v==="string"&&/^[1-9]\d{0,14}$/.test(v)&&Number.isSafeInteger(Number(v));
const repo=v=>typeof v==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(v);
function origin(v){try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.pathname==="/"&&!u.search&&!u.hash&&/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)&&!/\.(?:local|internal|localhost|invalid|test|example|onion|home|lan)$/.test(u.hostname)?u.origin:null;}catch{return null;}}
export function validateConfig(c){
 if(!c||typeof c!=="object"||!repo(c.runRepository)||!repo(c.privateStateRepository)||c.runRepository.toLowerCase()===c.privateStateRepository.toLowerCase()||!id(c.telegramCid)||!id(c.websiteCid)||!id(c.facebookCid)||new Set([c.telegramCid,c.websiteCid,c.facebookCid]).size!==3||!/^-[1-9]\d{7,15}$/.test(c.telegramChatId)||!/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(c.telegramHandle)||!id(c.facebookProfileId)||!origin(c.websiteOrigin)||!origin(c.relayOrigin)||origin(c.websiteOrigin)===origin(c.relayOrigin)||!Array.isArray(c.archivedOfferIds)||c.archivedOfferIds.length>10000||c.archivedOfferIds.some(x=>!Number.isSafeInteger(x)||x<=0)||new Set(c.archivedOfferIds).size!==c.archivedOfferIds.length||typeof c.historyCutoff!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(c.historyCutoff)||!Number.isFinite(Date.parse(c.historyCutoff))||Date.parse(c.historyCutoff)>Date.now())fail();
 if(c.pinterestHandle!=null&&!/^[A-Za-z0-9_-]{1,50}$/.test(c.pinterestHandle))fail();
 return c;
}
const oldIds=Array.from({length:14},(_,i)=>990001+i);
export function configureText(text,c){
 c=validateConfig(c);
 const pairs=[
 ["demo-owner/demo-automation",c.runRepository],["demo-owner/demo-state",c.privateStateRepository],
 ["-1009001000001",c.telegramChatId],["DemoDealsChannel",c.telegramHandle.slice(1)],
 ["90010000000001",c.facebookProfileId],["900101",c.telegramCid],["900102",c.websiteCid],["900103",c.facebookCid],
 ["https://demo-shop.pages.dev",origin(c.websiteOrigin)],["https://demo-source-worker.fixture.workers.dev",origin(c.relayOrigin)],
 ["https://www.pinterest.com/demo-pins/",c.pinterestHandle?"https://www.pinterest.com/"+c.pinterestHandle+"/":origin(c.websiteOrigin)+"/"],
 ["2027-01-01T00:00:00Z",c.historyCutoff]
 ];
 const exact=new Map(pairs);
 const re=new RegExp(pairs.map(([k])=>k.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&")).sort((a,b)=>b.length-a.length).join("|"),"g");
 // Archive state is a private owner-supplied array, not a public fixture list.
 text=text.replace(re,k=>exact.get(k)).replaceAll("["+oldIds.join(",")+"]","["+c.archivedOfferIds.join(",")+"]").replaceAll("["+oldIds.map(x=>JSON.stringify("cue-"+x)).join(",")+"]","["+c.archivedOfferIds.map(x=>JSON.stringify("cue-"+x)).join(",")+"]");
 return text;
}
function runtimeFiles(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==="tests"?[]:runtimeFiles(path.join(dir,e.name))):e.isFile()&&!/\.test\.[cm]?js$/.test(e.name)?[path.join(dir,e.name)]:[]);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const c=validateConfig(JSON.parse(process.env.DLO_CONFIG_JSON||"null"));
  const out=path.join(root,".runtime");if(fs.existsSync(out))throw Error("Output exists");
  fs.mkdirSync(out,{mode:0o700});
  for(const f of runtimeFiles(path.join(root,"runtime"))){
   const dest=path.join(out,path.relative(path.join(root,"runtime"),f));fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
   const v=fs.readFileSync(f,"utf8");fs.writeFileSync(dest,configureText(v,c),{mode:0o600});
  }
  execFileSync(process.execPath,[path.join(out,"worker/build-worker.mjs")],{stdio:"ignore"});
  console.log("Private deployment files generated; activation remains disabled.");
 }catch{console.error("Configuration held. Verify fields, output directory and deterministic build; no values logged.");process.exitCode=1;}
}
