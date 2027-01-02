"use strict";
// Read-only cross-provider authorization proof. No publication, conversion or persistent state.
const CUE_CID=900101, EXPECTED_CHAT="-1009001000001", HANDLE="@DemoDealsChannel";
const API="https://developers.cuelinks.com/pub_api/v3", TG="https://api.telegram.org/bot";
const readMethods=new Set(["getMe","getChat","getChatMember"]);
function validDestination(raw){
 const x=String(raw||"").trim();
 return x===EXPECTED_CHAT||x.toLowerCase()===HANDLE.toLowerCase()||x.toLowerCase().replace(/\/$/,"")==="https://t.me/"+HANDLE.slice(1).toLowerCase();
}
function channelMatches(c){
 try{const u=new URL(c?.source_url);return c?.id===CUE_CID&&c.status==="approved"&&String(c.category).trim().toLowerCase()==="telegram"&&u.origin==="https://t.me"&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.toLowerCase().replace(/\/$/,"")==="/"+HANDLE.slice(1).toLowerCase();}catch{return false;}
}
async function getJSON(fetchImpl,url,headers={}){
 try{
  const r=await fetchImpl(url,{method:"GET",headers,redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!r.ok)return {status:r.status===429?"rate_limited":r.status===401||r.status===403?"auth_denied":"provider_unavailable"};
  if(Number(r.headers?.get?.("content-length"))>100000||!r.body)return {status:"invalid_response"};
  const reader=r.body.getReader();let size=0,txt="";const decoder=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>100000){await reader.cancel();return {status:"invalid_response"};}txt+=decoder.decode(value,{stream:true});}const j=JSON.parse(txt+decoder.decode());return j&&typeof j==="object"?{status:"ok",data:j}:{status:"invalid_response"};}finally{reader.releaseLock();}
 }catch{return {status:"provider_unavailable"};}
}
async function preflight(env,fetchImpl=fetch){
 const report={telegram:"not_checked",cuelinks:"not_checked",ready:false};
 const token=String(env.BOT_TOKEN||"").trim(),key=String(env.CUELINKS_API_KEY||"").trim();
 if(!token||!key||!validDestination(env.CHANNEL_ID)){report.telegram="configuration_required";return report;}
 async function tg(method,params={}){
  if(!readMethods.has(method))return {status:"invalid_method"};
  const q=new URLSearchParams(params),r=await getJSON(fetchImpl,TG+token+"/"+method+(q.size?"?"+q:""));
  if(r.status!=="ok")return r;
  if(r.data?.error_code===429)return {status:"rate_limited"};
  return r.data?.ok===true&&r.data.result?{status:"ok",data:r.data.result}:{status:"telegram_unverified"};
 }
 const me=await tg("getMe");
 if(me.status!=="ok"){report.telegram=me.status;return report;}
 if(me.data.is_bot!==true||!Number.isSafeInteger(me.data.id)||me.data.id<=0){report.telegram="bot_identity_unverified";return report;}
 const chat=await tg("getChat",{chat_id:HANDLE});
 if(chat.status!=="ok"){report.telegram=chat.status;return report;}
 if(chat.data.type!=="channel"||String(chat.data.id)!==EXPECTED_CHAT||String(chat.data.username||"").toLowerCase()!==HANDLE.slice(1).toLowerCase()){report.telegram="chat_identity_mismatch";return report;}
 const member=await tg("getChatMember",{chat_id:EXPECTED_CHAT,user_id:String(me.data.id)});
 if(member.status!=="ok"){report.telegram=member.status;return report;}
 if(String(member.data.user?.id)!==String(me.data.id)||!["administrator","creator"].includes(member.data.status)||member.data.can_post_messages!==true){report.telegram="posting_permission_unverified";return report;}
 report.telegram="verified";
 const cue=await getJSON(fetchImpl,API+"/channels/"+CUE_CID,{Authorization:"Token "+key,Accept:"application/json"});
 if(cue.status!=="ok"){report.cuelinks=cue.status;return report;}
 report.cuelinks=channelMatches(cue.data?.data)?"verified":"channel_approval_unverified";
 report.ready=report.telegram==="verified"&&report.cuelinks==="verified";
 return report;
}
if(require.main===module)preflight(process.env).then(r=>{console.log(JSON.stringify(r));if(!r.ready)process.exitCode=1;}).catch(()=>{console.log('{"ready":false,"status":"preflight_unavailable"}');process.exitCode=1;});
module.exports={preflight,validDestination,channelMatches};
