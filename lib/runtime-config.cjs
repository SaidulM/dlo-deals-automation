"use strict";
// Configuration boundary for future runtime adapters. Never log its returned values.
const nonempty = (env, key) => {
  const value = env[key];
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) throw new Error("Missing or invalid setting: " + key);
  return value;
};
const positiveId = (env, key) => {
  const value=nonempty(env,key), id=Number(value);
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(id)) throw new Error("Invalid setting: " + key);
  return id;
};
const secureUrl = (env, key) => {
  const value=nonempty(env,key); let u;
  try { u=new URL(value); } catch { throw new Error("Invalid setting: " + key); }
  if (u.protocol!=="https:" || u.username || u.password || u.port || u.hash || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) throw new Error("Invalid setting: " + key);
  return u.href;
};
function loadRuntimeConfig(env={}) {
  if (env.AUTOMATION_ENABLED!=="1") return Object.freeze({enabled:false});
  const destinations={};
  for(const lane of ["website","telegram","facebook"]){
    const prefix="AFFILIATE_"+lane.toUpperCase();
    destinations[lane]=Object.freeze({channelId:positiveId(env,prefix+"_CHANNEL_ID"),source:secureUrl(env,prefix+"_SOURCE_URL")});
  }
  if(new Set(Object.values(destinations).map(x=>x.channelId)).size!==3) throw new Error("Destination channel IDs must be distinct");
  return Object.freeze({enabled:true,destinations:Object.freeze(destinations)});
}
module.exports={loadRuntimeConfig};
