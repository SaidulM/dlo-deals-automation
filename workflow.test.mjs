// Static, credential-free checks for the intentionally dormant workflow template.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const source=readFileSync(new URL("./examples/telegram-sender.workflow.yml",import.meta.url),"utf8");
const lines=source.split("\n").filter(line=>!line.trimStart().startsWith("#")).join("\n");
test("template remains outside installed workflows; no active schedule or manual publisher",()=>{
 assert(!existsSync(new URL("./.github/workflows/telegram-sender.workflow.yml",import.meta.url)));
 assert(!/^\s*schedule:/m.test(lines));
 assert.match(lines,/workflow_dispatch:\s*\{\}/);
 assert.match(lines,/github\.event_name == 'schedule'/);
 assert.match(lines,/github\.ref == 'refs\/heads\/main'/);
 assert.match(lines,/cancel-in-progress: false/);
});
test("only read permission and explicit isolated receipt token; all launch and ownership gates required",()=>{
 assert.match(lines,/permissions:\s*\n\s+contents: read/);
 assert(!/contents: write|write-all|pull_request_target|upload-artifact|cache: true/.test(lines));
 assert.match(lines,/persist-credentials: false/);
 for(const gate of ["DLO_TELEGRAM_GITHUB_PRIMARY","DLO_CLOUDFLARE_TELEGRAM_DISARMED","DLO_TELEGRAM_RECEIPT_SNAPSHOT_VERIFIED","DLO_GITHUB_MINUTE_BUDGET_VERIFIED","DLO_NATIVE_SOURCE_SEPARATION_CONFIRMED","DLO_SOURCE_RELAY_ENABLED"])
  assert(lines.includes("vars."+gate+" == '1'"));
 for(const name of ["DLO_CONFIG_JSON","DLO_STATE_TOKEN","BOT_TOKEN","CHANNEL_ID","CUELINKS_API_KEY","DLO_SOURCE_RELAY_SECRET","DLO_SOURCE_RELAY_URL","DLO_TELEGRAM_OWNERSHIP_EPOCH"])
  assert(lines.includes(name+": ${{ secrets."+name+" }}"));
 assert(!lines.includes("secrets.GITHUB_TOKEN"));
 assert.equal([...lines.matchAll(/uses: actions\/[^@\s]+@([a-f0-9]{40})\s*$/gm)].length,2);
 assert.match(lines,/node configure\.mjs\s*\n\s*unset DLO_CONFIG_JSON\s*\n\s*node \.runtime\/sender\/telegram-github-primary\.cjs/);
});
