import {test} from "node:test";
import assert from "node:assert/strict";
import {validateConfig,configureText} from "./configure.mjs";
const cfg={runRepository:"demo-run/project",privateStateRepository:"demo-run/state",telegramCid:"700001",websiteCid:"700002",facebookCid:"700003",telegramChatId:"-1007000000001",telegramHandle:"@FixtureDeals",facebookProfileId:"70000000000001",websiteOrigin:"https://example-shop.pages.dev",relayOrigin:"https://example-relay.workers.dev",archivedOfferIds:[101,102],historyCutoff:"2026-01-01T00:00:00Z",pinterestHandle:"fixturepins"};
test("validated configuration pins owner destinations without private fixture leakage",()=>{
 const input='demo-owner/demo-automation demo-owner/demo-state DemoDealsChannel 900101 900102 900103 https://demo-source-worker.fixture.workers.dev';
 assert.equal(configureText(input,cfg),'demo-run/project demo-run/state FixtureDeals 700001 700002 700003 https://example-relay.workers.dev');
});
test("fail closed on missing IDs, insecure URLs, duplicate channel IDs, malformed archive",()=>{
 for(const p of [{telegramCid:""},{websiteOrigin:"http://localhost"},{relayOrigin:cfg.websiteOrigin},{websiteCid:cfg.telegramCid},{telegramHandle:"@wrong/route"},{privateStateRepository:"../../private"},{archivedOfferIds:["x"]}])assert.throws(()=>validateConfig({...cfg,...p}));
});

// Exercise the CLI, deterministic bundle, actual diagnostic and a mismatch with a non-owner fixture.
test("configured Worker diagnostic uses the configured destination, not the template handle",async()=>{
 const {mkdtemp,cp,rm,readFile}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {fileURLToPath,pathToFileURL}=await import("node:url");
 const {execFileSync}=await import("node:child_process");
 const root=await mkdtemp(join(tmpdir(),"affiliate-config-test-"));
 try{
  const src=fileURLToPath(new URL(".",import.meta.url));
  await cp(join(src,"runtime"),join(root,"runtime"),{recursive:true});
  await cp(join(src,"configure.mjs"),join(root,"configure.mjs"));
  const args={cwd:root,env:{...process.env,DLO_CONFIG_JSON:JSON.stringify(cfg)},encoding:"utf8"};
  assert.match(execFileSync(process.execPath,["configure.mjs"],args),/activation remains disabled/);
  const file=join(root,".runtime","worker","worker.js");
  const code=await readFile(file,"utf8");
  assert(!code.includes("DemoDealsChannel"));
  const worker=await import(pathToFileURL(file).href);
  const db={prepare(){return {first:async()=>({blocked_until:Date.now()+60000})}},batch:async()=>[]};
  const oldFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error("unexpected network");};
  try{
   const env={ENABLE_SHARED_DEAL_SOURCE:"1",DLO_SHARED_DB:db,CUELINKS_TELEGRAM_CHANNEL_ID:cfg.telegramCid};
   for(const [handle,expected] of [["@FixtureDeals",true],["@fixturedeals",true],["@DemoDealsChannel",false],["",false]]){
    const report=await worker.runSharedTick({...env,CHANNEL_ID:handle});
    assert.equal(report.telegram_config.handle_match,expected);
    assert.equal(report.telegram_config.cid_match,true);
   }
   const mismatch=await worker.runSharedTick({...env,CHANNEL_ID:"@WrongDeals",TELEGRAM_CHANNEL_HANDLE:"@FixtureDeals"});
   assert.equal(mismatch.telegram_config.handle_match,false);
   assert.equal(calls,0);
  }finally{globalThis.fetch=oldFetch;}
 }finally{await rm(root,{recursive:true,force:true});}
});
test("state repository must be distinct even with case differences",()=>{
 assert.throws(()=>validateConfig({...cfg,privateStateRepository:cfg.runRepository.toUpperCase()}));
});
