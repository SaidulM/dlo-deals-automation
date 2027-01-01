"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {loadRuntimeConfig}=require("../lib/runtime-config.cjs");
const fixture={AUTOMATION_ENABLED:"1",AFFILIATE_WEBSITE_CHANNEL_ID:"101",AFFILIATE_WEBSITE_SOURCE_URL:"https://website.example/",AFFILIATE_TELEGRAM_CHANNEL_ID:"102",AFFILIATE_TELEGRAM_SOURCE_URL:"https://telegram.example/channel",AFFILIATE_FACEBOOK_CHANNEL_ID:"103",AFFILIATE_FACEBOOK_SOURCE_URL:"https://social.example/page"};
test("disabled by default and does not read configuration",()=>{
 assert.deepEqual(loadRuntimeConfig(),{enabled:false});
 assert.deepEqual(loadRuntimeConfig({AUTOMATION_ENABLED:"0"}),{enabled:false});
});
test("valid isolated destination configuration",()=>{
 const x=loadRuntimeConfig(fixture);assert.equal(x.enabled,true);
 assert.equal(x.destinations.telegram.channelId,102);assert(Object.isFrozen(x.destinations.telegram));
});
test("invalid or overlapping identities and URLs fail closed without exposing values",()=>{
 for(const patch of [
  {AFFILIATE_WEBSITE_CHANNEL_ID:"0"},
  {AFFILIATE_WEBSITE_CHANNEL_ID:"102"},
  {AFFILIATE_WEBSITE_CHANNEL_ID:"9007199254740993"},
  {AFFILIATE_WEBSITE_SOURCE_URL:"http://website.example/"},
  {AFFILIATE_WEBSITE_SOURCE_URL:["https://name:password","website.example/"].join("@")},
  {AFFILIATE_WEBSITE_SOURCE_URL:"https://website.example/#fragment"},
  {AFFILIATE_TELEGRAM_SOURCE_URL:""}
 ])assert.throws(()=>loadRuntimeConfig({...fixture,...patch}),err=>!err.message.includes("password"));
});
