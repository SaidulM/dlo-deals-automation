// Node-only deterministic standalone Worker build. No network or dependencies.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=name=>readFileSync(new URL(name,import.meta.url),"utf8");
const target=new URL("./worker.js",import.meta.url);
const worker=readFileSync(target,"utf8");
function wrapped(module,namespace,exportNames){
 let body=module;const match=body.match(/\nexport \{([^}]*)\};\s*$/);
 if(match){exportNames=match[1];body=body.slice(0,match.index);}else body=body.replace(/^import \{TARGETS,normalizeOffer,exactOwnedChannel,channelProof,resolveOfferMarket,campaignDomainMatches,proofForDestination,ingestSource\} from "\.\/shared-deal-source\.mjs";\n/m,"const {TARGETS,normalizeOffer,exactOwnedChannel,channelProof,resolveOfferMarket,campaignDomainMatches,proofForDestination,ingestSource}=sharedSource;\n").replace(/^import \{resolveOfferMarket,officialOfferGeo,sourceAgeMode\} from "\.\/shared-deal-source\.mjs";\n/m,"const {resolveOfferMarket,officialOfferGeo,sourceAgeMode}=sharedSource;\n").replace(/^import \{reviewedPositiveCommission\} from "\.\/cuelinks-commission-policy\.mjs";\n/m,"const {reviewedPositiveCommission}=commissionPolicy;\n").replace(/^export (?=(?:const|async function|function) )/gm,"");
 return "const "+namespace+"=(()=>{\n"+body+"\nreturn {"+exportNames+"};\n})();\n";
}
const block="// BEGIN GENERATED SHARED SOURCE (build-worker.mjs)\n"+wrapped(read("./shared-deal-source.mjs"),"sharedSource")+wrapped(read("./cuelinks-commission-policy.mjs"),"commissionPolicy","positiveCuelinksCommission,commissionEvidenceFingerprint,commissionReviews,commissionProofCurrent,reviewedPositiveCommission")+wrapped(read("./source-relay.mjs"),"sourceRelay","handleSourceRelay,loadRelayProof")+wrapped(read("./facebook-ranking.mjs"),"facebookRanking","rankFacebookCandidates")+wrapped(read("./facebook-publisher.js"),"facebookPublisher","FB_CUE_CHANNEL_ID,FB_SOURCE_URL,facebookTermsFingerprint,preflightFacebookCandidate,runFacebookPublisher")+wrapped(read("./facebook-receipts.js"),"facebookReceipts","createFacebookReceiptStore,facebookSlot")+"// END GENERATED SHARED SOURCE\n";
const marker=/\/\/ BEGIN GENERATED SHARED SOURCE \(build-worker\.mjs\)[\s\S]*?\/\/ END GENERATED SHARED SOURCE\n/;
if(!marker.test(worker))throw Error("Worker generated block missing");
const generated=worker.replace(marker,()=>block);
if(process.argv.includes("--write"))writeFileSync(target,generated);
else if(generated!==worker)throw Error("Worker bundle is stale; run node upstream-worker/build-worker.mjs --write");
console.log(createHash("sha256").update(generated).digest("hex"));
