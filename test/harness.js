#!/usr/bin/env node
'use strict';
/* ClimateNR structural harness.
 * Asserts the invariants of the climate-tab.json flow export before release.
 * HEAT-PUMP CRITICAL: the link outs into the HeishaMoNR [WP Input] tab (incl. the
 * RTC room-temperature feed from "Woonkamer Shelly HT Temp") are asserted here.
 * Run from the repo root: node test/harness.js
 * v0.5.1: also asserts the updater catch node (clu0062 scoped to the six http
 * nodes) and its reporter, the WTW state topic placeholder, the download
 * cache-buster, and that clu-bootstrap.json stays an exact, internally-wired,
 * placeholder-free subset of the pinned tab.
 * v0.5.2: also asserts the Shelly/Domoticz topic sweep (every shellies/ and
 * domoticz/out/ mqtt-in topic is placeholderized; domoticz/in stays literal as
 * the house-independent Domoticz command topic), that the two Wall Display
 * device spellings keep distinct placeholder names (do not "fix" them into one:
 * both live values must carry over byte-identically until the real hostname is
 * verified on the device), and that carry-over against a pre-sweep instance
 * (v0.5.1 literals) returns exactly those literals.
 * v0.6.0: also asserts the WTW AUTO state machine (Sturing ventilatie): hysteresis
 * (aan 60/uit 55), direct piek >= 65 bypassing the delta gate, plateau-stop
 * (daaltempo < 1.0%/uur over 45 min, winter-tuned v0.6.8) with a 45-min pauze, MANUAL priority, and
 * the additive Status JSON reden field (backward compatible).
 * v0.6.1: also asserts the updater hardening: GitHub contents-API download
 * (base64 envelope decoded in clu0042) with a same-run version.json integrity
 * gate, 60s timeouts on the six updater http nodes, the update path routed
 * through the version check (clu0030 -> clu0010), persistent update status
 * (file store + boot restore in clu0013), and the deploy-drop catch message.
 * v0.6.3: also asserts the editor-canvas layout: the updater cluster sits in its
 * own band below the original flow on the 320x80 grid, with strictly forward
 * wires and the outputs rightmost (left-to-right reading, WP tab / Ed style).
 * v0.6.9: also asserts the MIN_DAAL dashboard setting (file-store read with a
 * 1.0 %/h fallback; W3/W4 drive the plateau threshold from the store), the
 * always-reported Daal payload field (also in MANUAL mode), the Daal segments
 * in the compact Ventilatie line and the Status JSON daal field, and the
 * merged Wall Display placeholder (supersedes the v0.5.2 distinct rule).
 * v0.6.10: also asserts the ONE shared [Check for updates] for the whole page
 * (WP update-tab v4.12.6 pattern): clu0001 moves to a full-width "Update
 * check" group (clu0068, order 5.5) above the two update groups and feeds BOTH
 * updaters directly from its single output (somfyupd.brain + clu0010). The
 * two entry contracts are compatible with one message: somfyupd.brain reads
 * msg.payload ('check'), the Climate chain reads msg.topic ('check' != the
 * 'update' that gates the download in clu0012), so no fan-out node is needed.
 * The clu0001 -> somfyupd.brain wire is the ONLY cross-tab wire.
 * v0.6.11: the shared button itself is width 6 (live-found: at width 12 it
 * rendered twice as wide as the update groups below, and explicit widget
 * widths are fixed pixels in DB1 = the v0.7.15 mobile lesson); the clu0068
 * GROUP stays full-width, that is what guarantees the own row above them.
 * v0.6.17: also asserts the floor restart gate (live-found 14/15 dec: the winter
 * floor 61.6-62% sits inside the 60-65 + delta band, so every plateau pause ended
 * in a pointless drempel restart, 45/45 flapping all night): the Sturing remembers
 * auto.vloer at the plateau stop and a drempel restart needs new moisture
 * (badkamer >= vloer + VLOER_MARGE 2.0), backward compatible with vloer-less states.
 */
const fs = require('fs');
const path = require('path');

const CFG = {
  harnessName: 'ClimateNR harness',
  tabFile: 'climate-tab.json',
  totalNodes: 140,               // v0.6.10: + clu0068 group (clu0001 moved, no new flow nodes)
  tabNodes: 137,               // flow nodes with z == tabId (ui_groups have no z)
  tabId: '4158a6db1a01f479',
  tabLabel: 'Climate',
  allowedGroups: ['11b8876a7b7e5539', 'cdd6bc3a70d5012e', '85e909c93386b7a6', 'clu0066', 'clu0068'], // owned by SomfyNR; clu0066 = update group (v0.6.4); clu0068 = full-width shared check group (v0.6.10)
  allowedBrokers: ['92e5b2c.00a8b5'],
  allowedServers: [],
  linkOutTargets: [ // link in node ids on the HeishaMoNR [WP Input] tab
    '9d14f9dbabd85620', // Domoticz_6_Consumption   <- P1 verbruik
    '25b5c6c2e35987ca', // Domoticz_5_Production   <- P1 levering
    '865f73de46d93700', // Domoticz_4_Room_Humidity
    '258b2cfa45727e1d', // Domoticz_3_Room_Temperature
    '73bf30cdf65e98ac', // Domoticz_3_Room_Temperature (2nd consumer)
    '7559389970f919c5', // Domoticz_2_Room_Zone1_Temperature (RTC feed)
  ],
  knownEmptyLinkOuts: ['f0556cd2fb75c2e1'], // Link Out Wind: .links empty in export, healed by editor on import
  criticalLinkOuts: [
    { id: 'bb68181089803dca', targets: ['258b2cfa45727e1d', '73bf30cdf65e98ac'] }, // Woonkamer Shelly HT Temp
  ],
};

let pass = 0, fail = 0;
const failures = [];
function check(cond, msg) { if (cond) pass++; else { fail++; failures.push(msg); } }

const root = path.join(__dirname, '..');
const tabPath = path.join(root, CFG.tabFile);
check(fs.existsSync(tabPath), `missing ${CFG.tabFile}`);
const nodes = JSON.parse(fs.readFileSync(tabPath, 'utf8'));

// --- shape ---
check(Array.isArray(nodes), 'tab file is not a JSON array');
check(nodes.length === CFG.totalNodes, `node count ${nodes.length} != ${CFG.totalNodes}`);

const byId = new Map();
let dup = 0;
for (const n of nodes) {
  if (byId.has(n.id)) dup++;
  byId.set(n.id, n);
}
check(dup === 0, `duplicate node ids: ${dup}`);

// --- tab node ---
const tabNode = byId.get(CFG.tabId);
check(!!tabNode, 'tab node missing');
check(tabNode && tabNode.type === 'tab', 'tab node has wrong type');
check(tabNode && tabNode.label === CFG.tabLabel, `tab label "${tabNode && tabNode.label}" != "${CFG.tabLabel}"`);
const onTab = nodes.filter(n => n.z === CFG.tabId);
check(onTab.length === CFG.tabNodes, `flow nodes on tab: ${onTab.length} != ${CFG.tabNodes}`);

// --- wires stay inside the tab ---
const wireStrays = [];
for (const n of onTab) {
  for (const w of (n.wires || [])) {
    for (const target of w) {
      if (!byId.has(target) && !(n.id === 'clu0001' && target === 'somfyupd.brain')) wireStrays.push(`${n.id} -> ${target}`);
    }
  }
}
check(wireStrays.length === 0, `wire targets outside tab set: ${wireStrays.join(', ')}`);

// --- dashboard ownership: widgets live on SomfyNR's groups, except the
// tab's own "Climate update" group (clu0066, v0.6.4) on the same page ---
check(nodes.filter(n => n.type === 'ui_tab').length === 0, 'unexpected ui_tab node');
const grpNodes = nodes.filter(n => n.type === 'ui_group');
check(grpNodes.length === 2 && grpNodes.map(n => n.id).join(',') === 'clu0066,clu0068',
  `expected exactly two ui_group nodes: clu0066 + clu0068, found ${grpNodes.map(n => n.id).join(', ') || 'none'}`);
const groupRefs = new Set(nodes.map(n => n.group).filter(Boolean));
for (const gref of groupRefs) {
  check(CFG.allowedGroups.includes(gref), `widget group ${gref} not in the allowed-group list`);
}

// --- config node references ---
const brokerRefs = new Set(nodes.map(n => n.broker).filter(Boolean));
for (const b of brokerRefs) check(CFG.allowedBrokers.includes(b), `unexpected broker config ${b}`);
const serverRefs = new Set(nodes.map(n => n.server).filter(Boolean));
for (const s of serverRefs) check(CFG.allowedServers.includes(s), `unexpected server config ${s}`);

// --- no subflow instances ---
const subflows = nodes.filter(n => (n.type || '').startsWith('subflow'));
check(subflows.length === 0, `subflow instances present: ${subflows.map(n => n.id).join(', ')}`);

// --- link contracts (HEAT-PUMP CRITICAL) ---
const linkOuts = nodes.filter(n => n.type === 'link out');
check(nodes.filter(n => n.type === 'link in').length === 0, 'unexpected link in nodes');
const allTargets = new Set();
for (const lo of linkOuts) {
  for (const t of (lo.links || [])) allTargets.add(t);
}
const missing = CFG.linkOutTargets.filter(t => !allTargets.has(t));
check(missing.length === 0, `WP Input link targets missing: ${missing.join(', ')}`);
const extra = [...allTargets].filter(t => !CFG.linkOutTargets.includes(t));
check(extra.length === 0, `unexpected link targets: ${extra.join(', ')}`);
for (const e of CFG.knownEmptyLinkOuts) {
  const lo = byId.get(e);
  check(!!lo && lo.type === 'link out', `known link out ${e} missing`);
  check(!!lo && (lo.links || []).length === 0, `known link out ${e} should have empty .links in export`);
}
for (const c of CFG.criticalLinkOuts) {
  const lo = byId.get(c.id);
  check(!!lo && lo.type === 'link out', `critical link out ${c.id} missing`);
  if (lo) {
    for (const t of c.targets) {
      check((lo.links || []).includes(t), `critical link out ${c.id} does not target ${t}`);
    }
  }
}

// --- repo hygiene ---
check(fs.existsSync(path.join(root, 'README.md')), 'README.md missing');
check(fs.existsSync(path.join(root, 'CHANGELOG.md')), 'CHANGELOG.md missing');
const versionFile = path.join(root, 'version.json');
check(fs.existsSync(versionFile), 'version.json missing');
if (fs.existsSync(versionFile)) {
  const v = JSON.parse(fs.readFileSync(versionFile, 'utf8')).version;
  check(/^\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(v || ''), `version "${v}" is not semver`);
}

// --- updater: local version marker (clu0002) must match version.json ---
const repoVersion = fs.existsSync(versionFile)
  ? JSON.parse(fs.readFileSync(versionFile, 'utf8')).version : null;
check(!!repoVersion, 'version.json unreadable');
const cluBoot = byId.get('clu0002');
check(!!cluBoot && cluBoot.type === 'inject', 'clu0002 boot inject missing');
const cluVer = cluBoot ? ((cluBoot.props || []).find(p => p.p === 'payload') || {}).v : null;
check(cluVer === repoVersion, `clu0002 local version "${cluVer}" != version.json "${repoVersion}"`);

// --- updater: catch node (v0.5.1) ---
const catchN = byId.get('clu0062');
check(!!catchN && catchN.type === 'catch', 'clu0062 catch node missing or wrong type');
if (catchN) {
  const expectedScope = ['clu0011', 'clu0041', 'clu0043', 'clu0045', 'clu0047', 'clu0051'];
  check(JSON.stringify(catchN.scope) === JSON.stringify(expectedScope),
    `clu0062 scope ${JSON.stringify(catchN.scope)} != the updater's six http nodes`);
  check(catchN.uncaught === false, 'clu0062 must not catch uncaught errors');
  check(JSON.stringify(catchN.wires || []) === JSON.stringify([['clu0063']]), 'clu0062 not wired to clu0063');
}
const repN = byId.get('clu0063');
check(!!repN && repN.type === 'function', 'clu0063 reporter missing or wrong type');
if (repN) {
  check(JSON.stringify(repN.wires || []) === JSON.stringify([['clu0049','clu0020']]), 'clu0063 not wired to toast + status');
  let repFn;
  const rfFlow = {};
  const rfMock = { get: (k) => rfFlow[k], set: (k, v) => { rfFlow[k] = v; } };
  try { repFn = new Function('flow', 'msg', repN.func + '\n'); }
  catch (e) { check(false, 'clu0063 does not parse: ' + e.message); }
  if (repFn) {
    const out = repFn(rfMock, { error: { message: 'connect ECONNREFUSED', source: { id: 'clu0045', name: 'GET /flows (admin API)' } } });
    check(String(out.payload).indexOf('Updater HTTP error') !== -1 &&
          String(out.payload).indexOf('GET /flows (admin API)') !== -1 &&
          String(out.payload).indexOf('Nothing was deployed') !== -1,
      'clu0063 reporter must name the failed node and state nothing was deployed');
  }
}

// --- updater: GitHub contents-API download instead of the raw CDN (v0.6.1) ---
const dlN = byId.get('clu0040');
check(!!dlN, 'clu0040 download prep missing');
if (dlN) {
  check(dlN.func.includes('api.github.com') && dlN.func.includes('/contents/climate-tab.json'),
    'clu0040 must fetch the tab via the GitHub contents API (single origin, no per-PoP CDN edge)');
  check(!dlN.func.includes('raw.githubusercontent.com'),
    'clu0040 must not use the raw CDN URL any more');
}

// --- updater: v0.6.1 hardening (version gate, timeouts, persistent status) ---
(function updaterV061() {
  const mem = {}, file = {};
  const flowMock = { get: (k, s) => (s === 'file' ? file[k] : mem[k]), set: (k, v, s) => { (s === 'file' ? file : mem)[k] = v; } };
  const envMock = { get: () => undefined };
  const runC = (id, m) => {
    const n = byId.get(id);
    if (!n) { check(false, id + ' missing'); return null; }
    let fn;
    try { fn = new Function('flow', 'env', 'msg', 'Buffer', n.func + '\n'); }
    catch (e) { check(false, id + ' does not parse: ' + e.message); return null; }
    return fn(flowMock, envMock, m, Buffer);
  };

  for (const id of ['clu0011', 'clu0041', 'clu0043', 'clu0045', 'clu0047', 'clu0051']) {
    const n = byId.get(id);
    check(!!n && Number(n.timeout) === 60, id + ' must carry a 60s timeout (v0.6.1)');
  }
  const dl41 = byId.get('clu0041');
  check(!!dl41 && dl41.ret === 'obj', 'clu0041 must return the GitHub API envelope as an object (decode happens in clu0042)');

  const W = (id, out) => JSON.stringify(((byId.get(id) || {}).wires || [])[out]);
  check(W('clu0030', 0) === JSON.stringify(['clu0010']), 'clu0030 must route the update through clu0010 (same-run version gate)');
  check(W('clu0012', 0) === JSON.stringify(['clu0020']) && W('clu0012', 1) === JSON.stringify(['clu0040']), 'clu0012 out2 must feed clu0040 only on the update path');
  check(W('clu0013', 0) === JSON.stringify(['clu0020']), 'clu0013 boot status must reach the status line');
  check(W('clu0042', 2) === JSON.stringify(['clu0049', 'clu0020']), 'clu0042 errors must reach toast + status');
  check(W('clu0044', 1) === JSON.stringify(['clu0049', 'clu0020']), 'clu0044 login failure must reach toast + status');
  check(W('clu0046', 1) === JSON.stringify(['clu0049', 'clu0020']), 'clu0046 errors must reach toast + status');
  check(W('clu0048', 0) === JSON.stringify(['clu0049', 'clu0020']) && W('clu0048', 1) === JSON.stringify(['clu0049', 'clu0020']), 'clu0048 outcomes must reach toast + status');
  check(W('clu0052', 1) === JSON.stringify(['clu0049', 'clu0020']), 'clu0052 refusals must reach toast + status');
  const r61 = byId.get('clu0061');
  check(!!r61 && r61.outputs === 2 && W('clu0061', 0) === JSON.stringify(['clu0049', 'clu0020']) && W('clu0061', 1) === JSON.stringify(['clu0045']), 'clu0061 must be 2-output: errors to toast+status, GET /flows prep to clu0045 (v0.6.2 fresh-rev rollback)');
  const r64 = byId.get('clu0064');
  check(!!r64 && r64.outputs === 3 && W('clu0064', 0) === JSON.stringify(['clu0047']) && W('clu0064', 1) === JSON.stringify(['clu0046']) && W('clu0064', 2) === JSON.stringify(['clu0049', 'clu0020']), 'clu0064 must be 3-output: rollback POST to clu0047, pass-through to clu0046, errors to toast+status');
  check(W('clu0045', 0) === JSON.stringify(['clu0064']), 'clu0045 must feed clu0064 (shared GET /flows for update + rollback)');
  const verW = byId.get('clu0065');
  check(!!verW && verW.type === 'ui_text' && verW.group === 'clu0066', 'clu0065 Version widget must sit in the Climate update group clu0066 (v0.6.4; was Current State)');
  check(W('clu0013', 1) === JSON.stringify(['clu0065']), 'clu0013 out2 must feed the Version widget');
  check(String((byId.get('clu0049') || {}).name) === 'Toast', 'clu0049 must be named Toast (four-repo consistency)');
  check(W('clu0063', 0) === JSON.stringify(['clu0049', 'clu0020']), 'clu0063 must reach toast + status');

  const verEnv = { content: Buffer.from(JSON.stringify({ version: repoVersion })).toString('base64'), encoding: 'base64' };
  mem.CLU_localVersion = '0.0.1';
  let r = runC('clu0012', { topic: 'update', statusCode: 200, payload: verEnv });
  check(Array.isArray(r) && r[1] && r[1].expected === repoVersion && mem.CLU_expectedVersion === repoVersion,
    'clu0012 on an update press must store and forward the expected version');
  r = runC('clu0012', { topic: 'check', statusCode: 200, payload: verEnv });
  check(Array.isArray(r) && !r[1], 'clu0012 on a check press must not trigger a download');

  const tabEnv = { content: Buffer.from(JSON.stringify(nodes)).toString('base64'), encoding: 'base64' };
  r = runC('clu0042', { statusCode: 200, payload: tabEnv, expected: repoVersion });
  check(Array.isArray(r) && r[1] && String(r[1].url).endsWith('/flows'),
    'clu0042 must decode the API envelope and proceed to GET /flows on a version match');
  r = runC('clu0042', { statusCode: 200, payload: tabEnv, expected: '9.9.9' });
  check(Array.isArray(r) && r[2] && String(r[2].payload).indexOf('Version skew') !== -1,
    'clu0042 must refuse a tab whose clu0002 marker does not match the same-run version.json');
  r = runC('clu0042', { statusCode: 200, payload: { content: 'eHl6', encoding: 'base64' }, expected: repoVersion });
  check(Array.isArray(r) && r[2] && String(r[2].payload).indexOf('not valid JSON') !== -1,
    'clu0042 must refuse a corrupt envelope');
  r = runC('clu0042', { statusCode: 200, payload: 'plain text' });
  check(Array.isArray(r) && r[2] && String(r[2].payload).indexOf('envelope') !== -1,
    'clu0042 must refuse a non-envelope payload');

  runC('clu0048', { statusCode: 200, _stats: { added: 24, updated: 113, carried: 21 } });
  check(!!file.CLU_lastUpdate && String(file.CLU_lastUpdate.text).indexOf('21 local value(s) kept') !== -1,
    'clu0048 must persist the success outcome to the file store');
  runC('clu0048', { statusCode: 409 });
  check(!!file.CLU_lastUpdate && String(file.CLU_lastUpdate.text).indexOf('Deploy failed') !== -1,
    'clu0048 must persist a failed deploy to the file store');
  runC('clu0063', { error: { message: 'connect ECONNRESET', source: { id: 'clu0047', name: 'POST /flows (deploy)' } } });
  check(!!file.CLU_lastUpdate && String(file.CLU_lastUpdate.text).indexOf('connection dropped') !== -1 &&
    String(file.CLU_lastUpdate.text).indexOf('Nothing was deployed') === -1,
    'clu0063 must treat a dropped deploy POST as probably-success');
  runC('clu0063', { error: { message: 'connect ETIMEDOUT', source: { id: 'clu0041', name: 'GitHub API: climate-tab.json' } } });
  check(!!file.CLU_lastUpdate && String(file.CLU_lastUpdate.text).indexOf('Nothing was deployed') !== -1,
    'clu0063 must keep the nothing-deployed message for non-deploy failures');

  mem.CLU_localVersion = repoVersion;
  file.CLU_lastUpdate = { t: '2026-12-10T12:00:00.000Z', text: 'Update deployed: 24 added, 113 updated, 21 local value(s) kept.' };
  r = runC('clu0013', { payload: repoVersion });
  check(Array.isArray(r) && String(r[0].payload).indexOf(repoVersion) !== -1 && String(r[0].payload).indexOf('local value(s) kept') !== -1,
    'clu0013 boot must restore version + last outcome into the status line');
  check(Array.isArray(r) && String((r[1] || {}).payload) === 'Running climate version ' + repoVersion + '.',
    'clu0013 out2 must feed the Version widget the running version (v0.6.2)');
  delete file.CLU_lastUpdate;
  r = runC('clu0013', { payload: repoVersion });
  check(Array.isArray(r) && String(r[0].payload).indexOf(repoVersion) !== -1,
    'clu0013 boot without a stored outcome must still show the version');
  // v0.6.7 boot self-heal: a Deploying marker is turned into a verdict
  file.CLU_lastUpdate = { t: 'x', text: 'Deploying ' + repoVersion + ' - flows restart now.' };
  r = runC('clu0013', { payload: repoVersion });
  check(String(r[0].payload).indexOf('verified at boot') !== -1 &&
        String(file.CLU_lastUpdate.text).indexOf('Update deployed') === 0,
    'clu0013 must heal a Deploying marker matching the running version (v0.6.7)');
  file.CLU_lastUpdate = { t: 'x', text: 'Deploying 9.9.9 - flows restart now.' };
  r = runC('clu0013', { payload: repoVersion });
  check(String(r[0].payload).indexOf('did NOT complete') !== -1,
    'clu0013 must flag a Deploying marker whose version never landed (v0.6.7)');
  file.CLU_lastUpdate = { t: 'x', text: 'Deploying rollback - flows restart now.' };
  r = runC('clu0013', { payload: repoVersion });
  check(String(r[0].payload).indexOf('Rolled back') !== -1,
    'clu0013 must recognize the rollback marker (v0.6.7)');
/* v0.6.2: fresh-rev rollback (bridge pattern) */
  mem.CLU_previous = { rev: 'stale-rev', flows: [{ id: 'x' }, { id: 'y' }] };
  mem.CLU_token = 'tk';
  r = runC('clu0061', {});
  check(Array.isArray(r) && !r[0] && r[1] && r[1].method === 'GET' && String(r[1].url).endsWith('/flows') && r[1]._cluRb === true,
    'clu0061 must prep a GET /flows for the rollback, not a direct POST (v0.6.2)');
  r = runC('clu0064', { statusCode: 200, payload: { flows: [{ id: 'a' }], rev: 'fresh' } });
  check(Array.isArray(r) && !r[0] && r[1] && r[1].statusCode === 200,
    'clu0064 must pass a non-rollback GET /flows result through to clu0046');
  r = runC('clu0064', { statusCode: 200, payload: { flows: [{ id: 'a' }], rev: 'fresh-rev' }, _cluRb: true });
  let rbBody = null; try { rbBody = JSON.parse(r[0].payload); } catch (e) {}
  check(Array.isArray(r) && r[0] && r[0].method === 'POST' && r[0].headers['Node-RED-Deployment-Type'] === 'full' &&
        rbBody && rbBody.rev === 'fresh-rev' && JSON.stringify(rbBody.flows) === JSON.stringify(mem.CLU_previous.flows) && !r[1],
    'clu0064 must POST the snapshot with the FRESH rev (v0.6.2, bridge pattern)');
  r = runC('clu0064', { statusCode: 200, payload: [1, 2, 3], _cluRb: true });
  check(Array.isArray(r) && !r[0] && !r[1] && r[2] && String(r[2].payload).indexOf('legacy array') !== -1,
    'clu0064 must refuse a legacy array response');
  delete mem.CLU_previous;
  r = runC('clu0061', {});
  check(Array.isArray(r) && r[0] && String(r[0].payload).indexOf('No snapshot') !== -1 && !r[1],
    'clu0061 without a snapshot must refuse and reach the toast');
  r = runC('clu0048', { statusCode: 409, _stats: { rolledBack: true } });
  check(Array.isArray(r) && r[1] && String(r[1].payload).indexOf('Rollback failed') !== -1,
    'clu0048 must give a rollback 409 its own actionable sentence');
})();

// --- WTW state topic placeholderized (v0.5.1) ---
const wtwN = byId.get('a51fd090f7fd4828');
check(!!wtwN && wtwN.type === 'mqtt in', 'a51fd090f7fd4828 WTW state node missing');
if (wtwN) {
  check(wtwN.topic === 'zwave/${ZW_NODE_UTILITY}/${ZW_DEVICE_WTW}/1/targetValue',
    `WTW state topic "${wtwN.topic}" must be placeholderized (carry-over protected)`);
}

// --- WTW AUTO state machine (v0.6.0): hysteresis, plateau-stop, reason field ---
const sturingN = byId.get('9a43413efc876ad0');
check(!!sturingN && sturingN.type === 'function', '9a43413efc876ad0 (Sturing ventilatie) missing');
check(sturingN && sturingN.outputs === 6, 'Sturing ventilatie must keep its six output contracts');
check(sturingN && sturingN.func.indexOf('Climate.Ventilation.Auto') !== -1 &&
      sturingN.func.indexOf('pauseTot') !== -1 &&
      sturingN.func.indexOf('TH_DIRECT') !== -1,
  'Sturing must keep the v0.6.0 AUTO state in the file store with pause + direct threshold');

(function sturingSim() {
  const node = byId.get('9a43413efc876ad0');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Sturing does not parse: ' + e.message); return; }
  const store = {};
  const g = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
  store['Climate.Humidity.Delta'] = 5;
  store['Climate.Livingroom.Humidity'] = 54;
  const realNow = Date.now;
  let t = 0;
  Date.now = () => t;
  const MIN = 60 * 1000;
  const run = (bad, opts) => {
    store['Climate.Bathroom.Humidity'] = bad;
    if (opts) for (const k of Object.keys(opts)) store[k] = opts[k];
    const out = fn(g, {});
    const red = /Reden: (\w+)/.exec(String(out[0].payload));
    return { vent: out[1].payload, reden: red ? red[1] : null, payload: String(out[0].payload) };
  };
  try {
    t = 0;
    let r = run(62);
    check(r.vent === true && r.reden === 'drempel', 'S1 cold start must switch on (drempel)');
    t = 10 * MIN; r = run(57);
    check(r.vent === true && r.reden === 'drogen', 'S2 hysteresis keeps a run on at 57%');
    t = 20 * MIN; r = run(54);
    check(r.vent === false && r.reden === 'doel', 'S3 below 55% must switch off (doel)');
    t = 22 * MIN; r = run(57);
    check(r.vent === false && r.reden === 'rust', 'S3b hysteresis must block a restart between 55 and 60');
    t = 25 * MIN; r = run(66, { 'Climate.Livingroom.Humidity': 66 });
    check(r.vent === true && r.reden === 'piek', 'S4 a >= 65 peak must switch on without the delta gate');
    t = 40 * MIN; r = run(62);
    check(r.vent === true && r.reden === 'drogen', 'S5a the run continues (drogen)');
    const start = 40;
    const flat = [62.0, 62.1, 62.0, 61.9, 62.0, 62.1, 61.9, 62.0];
    let plateauT = 0;
    for (let idx = 0; idx < flat.length && !plateauT; idx++) {
      t = (start + (idx + 1) * 10) * MIN;
      r = run(flat[idx]);
      if (r.vent === false && r.reden === 'plateau') plateauT = t;
    }
    check(!!plateauT, 'S5b a flat bathroom must trigger the plateau stop');
    const st = store['Climate.Ventilation.Auto'];
    check(st && st.pauseTot === plateauT + 45 * MIN, 'S5c the plateau pause must be exactly 45 min');
    t = plateauT + 10 * MIN; r = run(62);
    check(r.vent === false && r.reden === 'pauze', 'S6 the pause must block a restart');
    t = plateauT + 15 * MIN; r = run(66);
    check(r.vent === true && r.reden === 'piek', 'S7 a new peak must break the pause');
    check(store['Climate.Ventilation.Auto'].pauseTot === 0, 'S7b the peak must clear the pause');
    r = run(60, { 'Climate.Ventilation.ManualOverride': true, 'Climate.Ventilation.ManualState': false });
    check(r.vent === false && r.reden === 'handmatig', 'S8 MANUAL must override AUTO');
    check(r.payload.indexOf('Daal: ') !== -1,
      'S8b MANUAL mode must still report Daal (v0.6.9 hoisted rate)');
    delete store['Climate.Ventilation.ManualOverride'];
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, log: [], pauseTot: 0 };
    t = (start + 90) * MIN;
    r = run(62, { 'Climate.Livingroom.Humidity': 61 });
    check(r.vent === false && r.reden === 'rust', 'S9 the delta gate must keep the WTW off');
    r = run(62);
    check(r.payload.indexOf('Mode: AUTO') !== -1 && r.payload.indexOf('Reden: ') !== -1,
      'Sturing payload must report Mode and Reden');
    check(r.payload.indexOf('Daal: ') !== -1,
      'Sturing payload must always report Daal (v0.6.9)');
  } finally { Date.now = realNow; }
})();


// --- WTW winter tuning (v0.6.8): MIN_DAAL 0.3 -> 1.0 %/h ---
check(sturingN && sturingN.func.indexOf("var MIN_DAAL = Number(global.get('Climate.Ventilation.MIN_DAAL', \"file\")) || 1.0;") !== -1,
  'Sturing must read MIN_DAAL from the file store with the 1.0 fallback (v0.6.9 dashboard setting)');
check(sturingN && sturingN.func.indexOf('daaltempo < MIN_DAAL %/uur') !== -1,
  'Sturing doc comment must state the MIN_DAAL plateau threshold (v0.6.9)');
(function sturingSimWinter() {
  const node = byId.get('9a43413efc876ad0');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Sturing does not parse (winter sim): ' + e.message); return; }
  const store = {};
  const g = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
  store['Climate.Humidity.Delta'] = 5;
  store['Climate.Livingroom.Humidity'] = 56;
  const realNow = Date.now;
  let t = 0;
  Date.now = () => t;
  const MIN = 60 * 1000;
  const run = (bad) => {
    store['Climate.Bathroom.Humidity'] = bad;
    const out = fn(g, {});
    const red = /Reden: (\w+)/.exec(String(out[0].payload));
    return { vent: out[1].payload, reden: red ? red[1] : null };
  };
  try {
    // a winter crawl: 0.5 %/h decline must now count as a plateau (at 0.3 it kept drying for hours)
    t = 60 * MIN; run(62); // drempel start (delta 6 > 5), sinds = 60 min
    let slowStop = 0;
    for (let m = 70; m <= 180 && !slowStop; m += 10) {
      t = m * MIN;
      const r = run(62 - (m - 60) * 0.5 / 60);
      if (r.vent === false && r.reden === 'plateau') slowStop = t;
    }
    check(!!slowStop, 'W1 a 0.5 %/h decline must trigger the plateau stop (v0.6.8; at MIN_DAAL 0.3 this kept drying)');
    check(slowStop >= 105 * MIN, 'W1b the winter plateau stop must honor the 45-min minimum run (not before 45 min after the start)');
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, log: [], pauseTot: 0 };
    // a fast post-shower decline: 1.5 %/h must keep drying
    t = 200 * MIN; run(68); // piek start
    let fastStop = 0;
    for (let m = 210; m <= 320 && !fastStop; m += 10) {
      t = m * MIN;
      const r = run(68 - (m - 200) * 1.5 / 60);
      if (r.vent === false && r.reden === 'plateau') fastStop = t;
    }
    check(!fastStop, 'W2 a 1.5 %/h post-shower decline must keep drying (no plateau)');
    // W3 (v0.6.9 setting): store MIN_DAAL=0.4 -> the W1 crawl (0.5 %/h) keeps drying
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, log: [], pauseTot: 0 };
    store['Climate.Ventilation.MIN_DAAL'] = 0.4;
    t = 400 * MIN; run(62); // drempel start (delta 6 > 5)
    let w3stop = 0;
    for (let m = 410; m <= 520 && !w3stop; m += 10) {
      t = m * MIN;
      const r = run(62 - (m - 400) * 0.5 / 60);
      if (r.vent === false && r.reden === 'plateau') w3stop = t;
    }
    check(!w3stop, 'W3 MIN_DAAL=0.4 must keep the 0.5 %/h crawl drying (W1 plateaus it at 1.0)');
    // W4 (v0.6.9 setting): store MIN_DAAL=2.0 -> a 1.5 %/h decline now plateaus
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, log: [], pauseTot: 0 };
    store['Climate.Ventilation.MIN_DAAL'] = 2.0;
    t = 600 * MIN; run(63); // drempel start (delta 7 > 5)
    let w4stop = 0;
    for (let m = 610; m <= 720 && !w4stop; m += 10) {
      t = m * MIN;
      const r = run(63 - (m - 600) * 1.5 / 60);
      if (r.vent === false && r.reden === 'plateau') w4stop = t;
    }
    check(!!w4stop, 'W4 MIN_DAAL=2.0 must plateau the 1.5 %/h decline (W2 keeps drying at 1.0)');
    check(w4stop >= 645 * MIN, 'W4b the setting-driven plateau must honor the 45-min minimum run');
    delete store['Climate.Ventilation.MIN_DAAL'];
  } finally { Date.now = realNow; }
})();


// --- v0.6.8 amendment (pre-install): DeltaHum text -> compact Ventilatie line ---
(function v068b() {
  const fmt = byId.get('f0c3a8d1e57b4962');
  const st = byId.get('9a43413efc876ad0');
  const t2 = byId.get('ba83535f370b719b');
  check(!!fmt && fmt.type === 'function' && fmt.z === CFG.tabId, 'Format DeltaHum line node missing (v0.6.8 amendment)');
  check(!!st && (st.wires[0] || []).indexOf('f0c3a8d1e57b4962') !== -1 &&
        (st.wires[0] || []).indexOf('ha_vent_status_fn') !== -1 &&
        (st.wires[0] || []).indexOf('ba83535f370b719b') === -1,
    'Sturing output 1 must feed the formatter + Status JSON (raw string), not the text directly (v0.6.8 amendment)');
  check(!!fmt && Array.isArray(fmt.wires) && (fmt.wires[0] || [])[0] === 'ba83535f370b719b',
    'the formatter must feed the Ventilatie text');
  check(!!t2 && t2.label === 'Ventilatie', 'the DeltaHum text must be relabeled Ventilatie (v0.6.8 amendment)');
  check(!!fmt && typeof fmt.x === 'number' && fmt.x > 2240 && fmt.x < 2680,
    'the formatter must sit between Sturing and the text (forward reading)');
  let fn = null;
  try { fn = new Function('msg', fmt.func + '\n'); } catch (e) { fn = null; }
  check(!!fn, 'the formatter func must parse (v0.6.8 amendment)');
  if (fn) {
    const raw = { payload: 'Mode: AUTO | Bad: 60.9 | Woon: 56 | Delta: 4.9 | Daal: 1.20 | Vent: true | Hoog: false | Reden: drogen' };
    const out = fn(raw);
    check(out !== raw && out.payload === 'Bad 60.9% · Woon 56% · Δ4.9 · Daal 1.20 · AUTO · drogen',
      'the formatter must render the compact line on a FRESH msg (never mutate the shared payload)');
    check(out.payload.indexOf('Mode:') === -1 && out.payload.indexOf('Vent:') === -1,
      'the compact line must not leak raw payload fields');
    const old = fn({ payload: 'Mode: AUTO | Bad: 60.9 | Woon: 56 | Delta: 4.9 | Vent: true | Hoog: false | Reden: drogen' });
    check(old.payload === 'Bad 60.9% · Woon 56% · Δ4.9 · AUTO · drogen',
      'an old-format raw payload (no Daal) must render without a Daal segment (backward compat)');
    const dash = fn({ payload: 'Mode: AUTO | Bad: 60.9 | Woon: 56 | Delta: 4.9 | Daal: - | Vent: true | Hoog: false | Reden: drogen' });
    check(dash.payload === 'Bad 60.9% · Woon 56% · Δ4.9 · AUTO · drogen',
      'a "-" Daal must not render a Daal segment');
    const pass0 = { payload: 'something else' };
    check(fn(pass0) === pass0,
      'non-Sturing payloads must pass through untouched (same object)');
  }
})();

// --- Status JSON (v0.6.0): reden field, backward compatible ---
(function statusSim() {
  const node = byId.get('ha_vent_status_fn');
  check(!!node && node.type === 'function', 'ha_vent_status_fn missing');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Status JSON does not parse: ' + e.message); return; }
  const mk = (vals) => ({ get: (k) => vals[k], set: () => {} });
  const j = JSON.parse(fn(mk({}), { payload: 'Mode: AUTO | Bad: 62 | Woon: 54 | Delta: 8.0 | Daal: 1.20 | Vent: true | Hoog: false | Reden: piek' }).payload);
  check(j.modus === 'AUTO' && j.aan === true && j.reden === 'piek' && j.daal === 1.2,
    'Status JSON must publish the reden and daal fields (v0.6.9)');
  const j0 = JSON.parse(fn(mk({}), { payload: 'Mode: AUTO | Bad: 58 | Woon: 54 | Delta: 4.0 | Vent: false | Hoog: false' }).payload);
  check(j0.modus === 'AUTO' && j0.aan === false && j0.reden === '' && j0.daal === null,
    'Status JSON must stay backward compatible without Reden/Daal');
  const jh = JSON.parse(fn(mk({ 'Climate.Ventilation.ManualOverride': true, 'Climate.Ventilation.ManualState': true }),
    { payload: 'Mode: MANUAL | Bad: 62 | Woon: 54 | Delta: 8.0 | Daal: 0.75 | Vent: true | Hoog: true | Reden: handmatig' }).payload);
  check(jh.modus === 'OVERRIDE' && jh.hand === true && jh.aan === true && jh.reden === 'handmatig' && jh.daal === 0.75,
    'Status JSON must keep the OVERRIDE path');
})();

// --- Shelly + Domoticz topic sweep (v0.5.2) ---
const SWEEP = {
  'ef140ae02043d52d': 'shellies/${SHELLY_HT_BADKAMER}/status/humidity:0',
  '0fea65c5eb2f81b4': 'shellies/${SHELLY_HT_BADKAMER}/status/temperature:0',
  'f381c58476d5a0df': 'shellies/${SHELLY_HT_SLAAPKAMER}/status/humidity:0',
  'a81cab6a8d89b57d': 'shellies/${SHELLY_HT_SLAAPKAMER}/status/temperature:0',
  'f9065e74cc4c2b68': 'shellies/${SHELLY_HT_GYM}/status/humidity:0',
  '6c1c9b2996ba9572': 'shellies/${SHELLY_HT_GYM}/status/temperature:0',
  '8902af02c2873af1': 'shellies/${SHELLY_HT_2EVERDIEPING}/status/humidity:0',
  '7958de4eeea7b1d2': 'shellies/${SHELLY_HT_2EVERDIEPING}/status/temperature:0',
  'eca781ae2315324d': 'shellies/${SHELLY_HT_KINDERKAMER}/status/humidity:0',
  '81a10e4de0328a2a': 'shellies/${SHELLY_HT_KINDERKAMER}/status/temperature:0',
  'be95e62d3b512ecc': 'shellies/${SHELLY_WD_WOONKAMER}/status/humidity:0',
  '2ea7d0b5ec0b9dfe': 'shellies/${SHELLY_WD_WOONKAMER}/status/temperature:0',
  '6083b042d1bf2092': 'shellies/${SHELLY_WD_WOONKAMER}/status/thermostat:0',
  '75764cbd8030347a': 'domoticz/out/${DOMOTICZ_DEVICE_STROOM}',
};
for (const [id, topic] of Object.entries(SWEEP)) {
  const n = byId.get(id);
  check(!!n && n.type === 'mqtt in', `sweep node ${id} missing or not an mqtt in`);
  if (n) check(n.topic === topic, `sweep node ${id} topic "${n.topic}" != "${topic}"`);
}
// sweep completeness: no shellies/ or domoticz/out/ literal may ship in an mqtt-in topic
const sweepRe = /\$\{[^}]*\}/;
const literalSensors = nodes.filter(n => n.type === 'mqtt in' &&
  (/^shellies\//.test(n.topic || '') || /^domoticz\/out\//.test(n.topic || '')) && !sweepRe.test(n.topic || ''));
check(literalSensors.length === 0,
  `unswept literal sensor topic(s): ${literalSensors.map(n => n.id + '=' + n.topic).join(', ')}`);
// domoticz/in stays literal: the standard house-independent Domoticz command topic
const domIn = byId.get('9592eda4804d5a4a');
check(!!domIn && domIn.topic === 'domoticz/in', 'domoticz/in must stay the standard literal command topic');
// v0.6.9: the Wall Display hostname is verified (one X2i device), so humidity
// and temperature share ONE placeholder; the nodes differ by their :0 suffix
check(SWEEP['be95e62d3b512ecc'] === 'shellies/${SHELLY_WD_WOONKAMER}/status/humidity:0' &&
  SWEEP['2ea7d0b5ec0b9dfe'] === 'shellies/${SHELLY_WD_WOONKAMER}/status/temperature:0' &&
  SWEEP['be95e62d3b512ecc'] !== SWEEP['2ea7d0b5ec0b9dfe'],
  'Wall Display humidity and temp must share the merged ${SHELLY_WD_WOONKAMER} placeholder (v0.6.9)');
check(!JSON.stringify(nodes).includes('SHELLY_WD_WOONKAMER_HUM'),
  'the retired SHELLY_WD_WOONKAMER_HUM placeholder must be gone from the tab (v0.6.9)');

// --- bootstrap file (v0.5.1): one-time drop-in for an old-flow instance ---
const bootPath = path.join(root, 'clu-bootstrap.json');
check(fs.existsSync(bootPath), 'clu-bootstrap.json missing');
if (fs.existsSync(bootPath)) {
  const bootNodes = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  check(Array.isArray(bootNodes), 'bootstrap file is not a JSON array');
  const tabClu = nodes.filter(n => (n.id || '').startsWith('clu'));
  check(bootNodes.length === tabClu.length,
    `bootstrap node count ${bootNodes.length} != updater set ${tabClu.length}`);
  check(bootNodes.every(n => (n.id || '').startsWith('clu')), 'bootstrap file contains non-clu nodes');
  for (const bnode of bootNodes) {
    const tnode = byId.get(bnode.id);
    check(!!tnode, `bootstrap node ${bnode.id} not in the pinned tab`);
    if (tnode) check(JSON.stringify(tnode) === JSON.stringify(bnode), `bootstrap node ${bnode.id} differs from the tab node`);
  }
  const bIds = new Set(bootNodes.map(n => n.id));
  const bootPhRe = /\$\{[^}]*\}/;
  const bootSkip = { func: 1, info: 1, template: 1, wires: 1 };
  const bootPhCount = (o) => Object.keys(o).reduce((a, k) => {
    if (bootSkip[k]) return a;
    const v = o[k];
    if (typeof v === 'string' && bootPhRe.test(v)) return a + 1;
    if (v && typeof v === 'object') return a + bootPhCount(v);
    return a;
  }, 0);
  for (const bnode of bootNodes) {
    for (const w of (bnode.wires || [])) for (const tgt of w) {
      check(bIds.has(tgt) || (bnode.id === 'clu0001' && tgt === 'somfyupd.brain'), `bootstrap wire ${bnode.id} -> ${tgt} leaves the updater set`);
    }
    if (bnode.z) check(bnode.z === CFG.tabId, `bootstrap node ${bnode.id} z != live tab id`);
    if (bnode.group) check(CFG.allowedGroups.includes(bnode.group), `bootstrap node ${bnode.id} group not in the SomfyNR-owned allowlist`);
    check(bootPhCount(bnode) === 0, `bootstrap node ${bnode.id} ships a field placeholder`);
  }
}

// --- updater fixtures: exercise the REAL carry-over / palette / merge code ---
const PH = /\$\{[^}]*\}/;
const SKIP = { func: 1, info: 1, template: 1 };
const own = (n) => n.id === CFG.tabId || n.z === CFG.tabId;
function countPlaceholders(o) {
  let c = 0;
  for (const k of Object.keys(o)) {
    if (SKIP[k]) continue;
    const v = o[k];
    if (typeof v === 'string' && PH.test(v)) c++;
    else if (v && typeof v === 'object') c += countPlaceholders(v);
  }
  return c;
}
function anyPlaceholder(o) {
  for (const k of Object.keys(o)) {
    if (SKIP[k]) continue;
    const v = o[k];
    if (typeof v === 'string' && PH.test(v)) return k;
    if (v && typeof v === 'object') { const r = anyPlaceholder(v); if (r) return k + '.' + r; }
  }
  return null;
}
function extractBlock(func, tag) {
  const re = new RegExp('// \\[' + tag + ':begin\\]([\\s\\S]*?)// \\[' + tag + ':end\\]');
  const m = (func || '').match(re);
  check(!!m, `missing [${tag}] block in clu0046`);
  return m ? m[1] : '';
}
const clu46 = byId.get('clu0046');
check(!!clu46 && clu46.type === 'function', 'clu0046 merge node missing');
const coApi = (() => {
  try {
    const code = extractBlock(clu46 && clu46.func, 'carryOver');
    return new Function(code + '\nreturn { carryOverNode: carryOverNode, carryOverTab: carryOverTab };')();
  } catch (e) { failures.push('carryOver block does not eval: ' + e.message); fail++; return null; }
})();

const repoPhCount = nodes.reduce((a, n) => a + countPlaceholders(n), 0);
check(repoPhCount > 0, 'fixture expects the repo tab to ship placeholders');

// live fixture: the running tab = real values, no updater nodes (bootstrap state)
const live = JSON.parse(JSON.stringify(nodes))
  .filter(n => !(n.id || '').startsWith('clu'))
  .map(n => { const c = JSON.parse(JSON.stringify(n));
    (function fill(o) { for (const k of Object.keys(o)) { const v = o[k];
      if (typeof v === 'string' && PH.test(v)) o[k] = v.replace(/\$\{([^}]*)\}/g, function (mm, nn) { return 'REAL_' + nn; });
      else if (v && typeof v === 'object') fill(v); } })(c); return c; });
check(live.reduce((a, n) => a + countPlaceholders(n), 0) === 0, 'fixture: live tab still contains placeholders');

if (coApi) {
  // unit: full bootstrap carry-over keeps every instance value
  const downloaded = JSON.parse(JSON.stringify(nodes));
  const report = coApi.carryOverTab(downloaded, live, own);
  check(report.carried === repoPhCount,
    `bootstrap carry-over: carried ${report.carried} != ${repoPhCount}`);
  check(report.unfilled.length === 0,
    `bootstrap carry-over: unexpected unfilled: ${report.unfilled.map(u => u.id + ':' + u.fields.join(',')).join('; ')}`);
  const leftover = [];
  for (const n of downloaded) { const r = anyPlaceholder(n); if (r) leftover.push(n.id + '.' + r); }
  check(leftover.length === 0, `bootstrap carry-over: placeholders survived: ${leftover.join(', ')}`);

  // unit: new node with a placeholder and no local counterpart is reported
  const down2 = JSON.parse(JSON.stringify(nodes));
  down2.push({ id: 'fixture.new.node', type: 'http request', z: CFG.tabId, name: 'Fixture new',
               url: 'https://${INFLUXDB_HOST}/new', wires: [] });
  const r2 = coApi.carryOverTab(down2, JSON.parse(JSON.stringify(live)), own);
  check(r2.unfilled.length === 1 && r2.unfilled[0].id === 'fixture.new.node',
    `new-node fixture: got ${JSON.stringify(r2.unfilled)}`);

  // unit (v0.5.2 drop-in proof): an instance still running the v0.5.1 LITERAL
  // sensor topics keeps exactly those literals - the sweep changes nothing live
  const PRE_SWEEP = {
    'ef140ae02043d52d': 'shellies/shellyplusht-badkamer/status/humidity:0',
    '0fea65c5eb2f81b4': 'shellies/shellyplusht-badkamer/status/temperature:0',
    'f381c58476d5a0df': 'shellies/shellyplusht-slaapkamer/status/humidity:0',
    'a81cab6a8d89b57d': 'shellies/shellyplusht-slaapkamer/status/temperature:0',
    'f9065e74cc4c2b68': 'shellies/shellyplusht-gym/status/humidity:0',
    '6c1c9b2996ba9572': 'shellies/shellyplusht-gym/status/temperature:0',
    '8902af02c2873af1': 'shellies/shellyplusht-2everdieping/status/humidity:0',
    '7958de4eeea7b1d2': 'shellies/shellyplusht-2everdieping/status/temperature:0',
    'eca781ae2315324d': 'shellies/shellyplusht-kinderkamer/status/humidity:0',
    '81a10e4de0328a2a': 'shellies/shellyplusht-kinderkamer/status/temperature:0',
    'be95e62d3b512ecc': 'shellies/ShellyWallDisplay2xi-Woonkamer/status/humidity:0',
    '2ea7d0b5ec0b9dfe': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/temperature:0',
    '6083b042d1bf2092': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/thermostat:0',
    '75764cbd8030347a': 'domoticz/out/Stroom',
  };
  const preSweepLive = JSON.parse(JSON.stringify(live));
  for (const n of preSweepLive) {
    if (PRE_SWEEP[n.id]) n.topic = PRE_SWEEP[n.id];
  }
  const down4 = JSON.parse(JSON.stringify(nodes));
  const r4 = coApi.carryOverTab(down4, preSweepLive, own);
  check(r4.carried === repoPhCount && r4.unfilled.length === 0,
    `pre-sweep fixture: carried ${r4.carried} != ${repoPhCount} or unfilled ${r4.unfilled.length}`);
  const badSweep = [];
  for (const [id, lit] of Object.entries(PRE_SWEEP)) {
    const n = down4.find(x => x.id === id);
    if (!n || n.topic !== lit) badSweep.push(`${id}: "${n && n.topic}" != "${lit}"`);
  }
  check(badSweep.length === 0, `pre-sweep fixture: topics changed by carry-over: ${badSweep.join('; ')}`);

  // unit: code fields are never carried
  const down3 = [{ id: 'f', type: 'function', z: CFG.tabId, name: 'C', func: 'var x=/\\$\\{[^}]*\\}/;', wires: [] }];
  const live3 = [{ id: 'f', type: 'function', z: CFG.tabId, name: 'C', func: "var y='${A}';", wires: [] }];
  const r3 = coApi.carryOverTab(down3, live3, own);
  check(r3.carried === 0 && down3[0].func.indexOf('x') !== -1, 'code fixture: func must never be carried');
}

// E2E: run the REAL clu0046 merge against the live fixture
(function mergeSim() {
  const flowStore = {};
  const flowMock = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu46.func + '\n'); }
  catch (e) { check(false, 'clu0046 does not parse: ' + e.message); return; }
  flowStore.CLU_newTab = JSON.parse(JSON.stringify(nodes));
  const msgIn = { statusCode: 200, payload: JSON.parse(JSON.stringify(live)), url: '', method: '', headers: {} };
  const out = fn(flowMock, { get: () => undefined }, msgIn);
  check(Array.isArray(out) && out[0] && out[0].method === 'GET' && String(out[0].url).indexOf('/nodes') !== -1,
    'merge sim: should proceed to GET /nodes');
  check(out[0].headers && out[0].headers['Accept'] === 'application/json' && out[0].headers['Node-RED-API-Version'] === 'v2',
    'merge sim: GET /nodes must send Accept: application/json (v0.6.5: NR answers an HTML config blob without it, so the palette pre-flight dies with status 200)');
  const stats = flowStore.CLU_stats || {};
  check(stats.carried === repoPhCount, `merge sim: carried ${stats.carried} != ${repoPhCount}`);
  check(stats.added + stats.updated === nodes.length, `merge sim: added(${stats.added})+updated(${stats.updated}) != ${nodes.length}`);
  check(stats.added === nodes.filter(n => (n.id||'').startsWith('clu')).length, `merge sim: expected exactly the clu nodes to be added, got ${stats.added}`);
  const merged = flowStore.CLU_merged.flows;
  const tah = merged.find(n => n.name === 'Direct to Influx');
  check(tah && /REAL_INFLUXDB_HOST/.test(tah.url || ''), 'merge sim: deployed url must carry the instance value');
  check(merged.filter(own).reduce((a, n) => a + countPlaceholders(n), 0) === 0,
    'merge sim: merged tab still contains placeholders');
  // snapshot must be a deep copy, NOT the merged array (rollback would be a no-op)
  check(flowStore.CLU_previous && flowStore.CLU_previous.flows !== merged,
    'merge sim: CLU_previous snapshot must not alias the merged flows');
  const prevPh = flowStore.CLU_previous.flows.reduce((a, n) => a + countPlaceholders(n), 0);
  const prevHasClu = flowStore.CLU_previous.flows.some(n => (n.id || '').startsWith('clu'));
  check(prevPh === 0 && !prevHasClu, 'merge sim: snapshot must be the pre-merge state');
})();

// E2E: run the REAL clu0052 palette pre-flight against fixtures
(function paletteSim() {
  const flowStore = {};
  const flowMock = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
  const clu52 = byId.get('clu0052');
  check(!!clu52 && clu52.type === 'function', 'clu0052 palette node missing');
  if (!clu52) return;
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu52.func + '\n'); }
  catch (e) { check(false, 'clu0052 does not parse: ' + e.message); return; }
  const pal = [
    { types: ['inject', 'function', 'change', 'debug', 'catch', 'http request', 'json', 'smooth',
              'mqtt in', 'mqtt out', 'link out', 'comment', 'delay', 'trigger', 'switch'] },
    // DB1 dashboard palette also registers ui_tab/ui_group (live-verified: today's
    // Somfy update ships somfyupd.grp.update + ui_tab and passed this same check)
    { types: ['ui_spacer', 'ui_chart', 'ui_text', 'ui_button', 'ui_toast', 'ui_group', 'ui_tab'] },
    { types: ['openweathermap in'] },
  ];
  flowStore.CLU_newTab = nodes;
  flowStore.CLU_merged = { rev: null, flows: [] };
  flowStore.CLU_adminBase = 'http://127.0.0.1:1880';
  flowStore.CLU_token = null;
  const out = fn(flowMock, { get: () => undefined }, { statusCode: 200, payload: pal, url: '', method: '', headers: {} });
  check(Array.isArray(out) && out[0] && out[0].method === 'POST',
    'palette sim: full palette must proceed to POST');
  const out2 = fn(flowMock, { get: () => undefined }, { statusCode: 200, payload: pal.slice(0, 2), url: '', method: '', headers: {} });
  check(Array.isArray(out2) && out2[1] && String(out2[1].payload).indexOf('openweathermap in') !== -1,
    'palette sim: missing openweathermap must refuse');
  check(String(out2[1].payload).indexOf('tab') === -1 && String(out2[1].payload).indexOf('group') === -1,
    'palette sim: tab/group must be exempt from the palette check');
})();

// E2E: clu0048 result message reports carried values and unfilled placeholders
(function resultSim() {
  const clu48 = byId.get('clu0048');
  check(!!clu48 && clu48.type === 'function', 'clu0048 result node missing');
  if (!clu48) return;
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu48.func + '\n'); }
  catch (e) { check(false, 'clu0048 does not parse: ' + e.message); return; }
  const rsFlow = {};
  const rsMock = { get: (k) => rsFlow[k], set: (k, v) => { rsFlow[k] = v; } };
  const out = fn(rsMock, null, { statusCode: 200, _stats: { added: 18, updated: 111, carried: 6 } });
  check(String(out[0].payload).indexOf('6 local value(s) kept') !== -1,
    'result sim: success message must mention carried values');
  const out2 = fn(rsMock, null, { statusCode: 200, _stats: { added: 1, updated: 0, carried: 0,
    unfilled: [{ id: 'x', name: 'New node', fields: ['url'] }] } });
  check(String(out2[0].payload).indexOf('UNFILLED') !== -1 && String(out2[0].payload).indexOf('New node') !== -1,
    'result sim: unfilled placeholders must be reported');
})();

// --- v0.6.3: editor-canvas layout (four-repo consistency: logical, human, left to right) ---
// The updater cluster is a guest on the original Climate tab: it sits in its own
// clear band BELOW the original flow (y >= 2400; the original flow ends at y 2260),
// on the 320x80 grid, reads left to right in three bands (update chain, rollback +
// catch, boot + outputs), and every cluster wire runs strictly forward, matching
// the WP Update tab / Ed's HeishaMoNR band style. The original flow's own canvas
// layout (incl. its backward wires in the WTW/vent logic) is untouched by design.
(function layoutChecks() {
  const clu = nodes.filter(n => (n.id || '').startsWith('clu') && typeof n.x === 'number');
  const orig = nodes.filter(n => !(n.id || '').startsWith('clu') && n.id !== CFG.tabId && typeof n.x === 'number');
  check(clu.length === 26, `updater cluster must have 26 nodes, found ${clu.length}`);
  const lowBand = clu.filter(n => n.y < 2400).map(n => n.id);
  check(lowBand.length === 0, `updater nodes must sit below the original flow (y >= 2400): ${lowBand.join(', ')}`);
  const intruders = orig.filter(n => n.y >= 2400).map(n => n.id);
  check(orig.every(n => n.y < 2400), `original flow nodes intrude into the updater band: ${intruders.join(', ')}`);
  const offGrid = clu.filter(n => (n.x - 60) % 320 !== 0 || n.y % 80 !== 0).map(n => `${n.id}@(${n.x},${n.y})`);
  check(offGrid.length === 0, `updater nodes off the 320x80 grid: ${offGrid.join(', ')}`);
  const cells = new Map(); const collisions = [];
  for (const n of nodes.filter(n2 => typeof n2.x === 'number')) {
    const k = n.x + ',' + n.y;
    if (cells.has(k)) collisions.push(`${n.id} vs ${cells.get(k)} @(${k})`); else cells.set(k, n.id);
  }
  check(collisions.length === 0, `canvas cell collisions: ${collisions.join('; ')}`);
  const backward = [];
  for (const n of clu) {
    for (const w of (n.wires || [])) for (const t of w) {
      const tn = byId.get(t);
      if (tn && tn.x <= n.x) backward.push(`${n.id}@${n.x} -> ${t}@${tn.x}`);
    }
  }
  check(backward.length === 0, `updater wires must run strictly left to right: ${backward.join(', ')}`);
  // outputs are the rightmost column of the band: every source feeds them forward
  for (const id of ['clu0049', 'clu0020', 'clu0065']) {
    const o = byId.get(id);
    check(!!o && o.x === 5180, `${id} must sit in the rightmost output column (x 5180)`);
  }
  // bootstrap keeps mirroring the tab exactly (positions included)
})();

// --- v0.6.4: labeled "Climate update" group (clu0066) on the Zonneschermen page ---
// The updater buttons previously had no label field (DB1 rendered them blank) and
// the widgets sat in Somfy-owned groups next to Somfy's own Update group ("two
// sets of updates on one page"). v0.6.4 gives the kit its own group, mirroring
// the somfyupd.grp.update pattern, and requires label + tooltip on every widget.
(function v064() {
  const grp = byId.get('clu0066');
  check(!!grp && grp.type === 'ui_group' && grp.name === 'Climate update' &&
        grp.tab === '21daaeaaf5421973' && grp.order === 7 && grp.width === 6,
    'clu0066 ui_group wrong shape (v0.6.6: Climate update, Somfy page, order 7 next to Somfy Update, width 6)');
  const expect = [
    ['clu0065', 'ui_text',   'Version',              1],
    ['clu0020', 'ui_text',   'Update status',        2],
    ['clu0030', 'ui_button', 'Update from GitHub',   3],
    ['clu0060', 'ui_button', 'Rollback last update', 4],
  ];
  for (const [id, type, label, order] of expect) {
    const w = byId.get(id);
    check(!!w && w.type === type, `${id} must stay type ${type}`);
    check(!!w && w.label === label, `${id} must carry label "${label}" (v0.6.4: buttons rendered blank without it)`);
    check(!!w && w.group === 'clu0066' && w.order === order, `${id} must sit in clu0066 with order ${order}`);
    if (type === 'ui_button') {
      check(!!w && typeof w.tooltip === 'string' && w.tooltip.length > 40, `${id} must carry a tooltip (somfyupd.btn.* pattern)`);
      check(!!w && w.width === 6 && w.height === 1, `${id} must be width 6 / height 1 (somfyupd.btn.* pattern)`);
    } else {
      check(!!w && w.width === 6 && w.height === 2 && w.layout === 'col-left', `${id} must mirror somfyupd.ui.* sizing (width 6, height 2, col-left)`);
    }
  }
  // the group must ride along in the one-time bootstrap too (exact copy)
  const boot = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  const bgrp = boot.find(n => n.id === 'clu0066');
  check(!!bgrp && JSON.stringify(bgrp) === JSON.stringify(grp), 'clu-bootstrap.json must carry an exact clu0066 copy');
  const bgrp2 = boot.find(n => n.id === 'clu0068');
  const grp2 = byId.get('clu0068');
  check(!!bgrp2 && JSON.stringify(bgrp2) === JSON.stringify(grp2), 'clu-bootstrap.json must carry an exact clu0068 copy (v0.6.10)');
  check(boot.length === 28, `bootstrap must now carry 28 nodes (v0.6.10: + clu0068 group, fan-out dropped), found ${boot.length}`);
})();

// --- v0.6.10: ONE shared [Check for updates] for the whole page (WP pattern) ---
// The Zonwering & Klimaat page showed two check buttons (somfyupd.btn.check +
// clu0001). v0.6.10 moves the Climate check into a full-width "Update check"
// group ABOVE the two update groups. The shared button feeds BOTH updaters
// directly from its single output: somfyupd.brain reads msg.payload ('check'),
// and the Climate chain runs its check on any press because clu0010 has no
// dispatch and clu0012 only continues to a download when msg.topic === 'update'
// (the button sends topic 'check'). No fan-out node is needed, which also keeps
// the updater cluster at 26 nodes on the untouched 320x80 grid. SomfyNR v0.7.19
// removes its own check button (its merge drops local-only owned nodes).
(function v0610() {
  const grp = byId.get('clu0068');
  check(!!grp && grp.type === 'ui_group' && grp.name === 'Update check' &&
        grp.tab === '21daaeaaf5421973' && grp.order === 5.5 && grp.width === 12,
    'clu0068 ui_group wrong shape (v0.6.10: full-width row between Chart (order 5) and Somfy update (order 6))');
  const btn = byId.get('clu0001');
  check(!!btn && btn.group === 'clu0068' && btn.order === 1 && btn.width === 6 && btn.height === 1,
    'clu0001 must sit in clu0068 at order 1, width 6 (v0.6.11: visually aligned with the update groups below)');
  check(!!btn && !!grp && grp.width === 12 && btn.width === 6,
    'v0.6.11 pairing: clu0068 group full-width (own-row guarantee) + clu0001 button width 6 (no fixed-pixel mobile overflow)');
  check(!!btn && /both/i.test(btn.tooltip || ''),
    'clu0001 tooltip must say it checks both tabs (v0.6.10)');
  // the button's fixed message must satisfy BOTH entry contracts in one press
  check(!!btn && btn.payload === 'check' && btn.payloadType === 'str' && btn.topic === 'check',
    'clu0001 must send payload "check" (somfyupd.brain dispatch) AND topic "check" (climate check marker, v0.6.10)');
  check(!!btn && JSON.stringify(btn.wires) === JSON.stringify([['somfyupd.brain', 'clu0010']]),
    'clu0001 single output must feed both somfyupd.brain and clu0010 (v0.6.10)');
  const cross = [];
  for (const n of nodes) for (const w of (n.wires || [])) for (const t of w)
    if (!byId.has(t)) cross.push(n.id + ' -> ' + t);
  check(JSON.stringify(cross) === JSON.stringify(['clu0001 -> somfyupd.brain']),
    'exactly one cross-tab wire is allowed: clu0001 -> somfyupd.brain (v0.6.10), found: ' + cross.join(', '));
  check(!byId.has('clu0067'),
    'the v0.6.10 fan-out node clu0067 must NOT exist (one compatible message makes it redundant)');
  // the climate check must NOT continue into the download: clu0012 gates on topic 'update'
  const cmp = byId.get('clu0012');
  check(!!cmp && /topic\s*===?\s*'update'/.test(cmp.func || ''),
    'clu0012 must keep gating the download on msg.topic === "update" (shared check sends topic "check")');
})();

// --- v0.6.5: admin API GETs must request JSON (live-found regression) ---
// The live 0.6.4 pilot died in the palette pre-flight ("Palette pre-flight failed
// (status 200)"): clu0046 built GET /nodes without Accept: application/json, so
// Node-RED answered with an HTML config blob and clu0052 refused the non-array
// payload. clu0042's GET /flows had the same gap. Both now mirror the somfyupd
// brain's proven header set. The sims missed it because the palette mocks feed
// clu0052 a proper array directly.
(function v065() {
  for (const id of ['clu0042', 'clu0046']) {
    const n = byId.get(id);
    check(!!n && n.func.indexOf("var h={'Accept':'application/json','Node-RED-API-Version':'v2'};") !== -1,
      id + ' must build its admin request headers with Accept: application/json first (v0.6.5)');
  }
  const boot = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  for (const id of ['clu0042', 'clu0046']) {
    const b = boot.find(n => n.id === id);
    check(!!b && b.func === byId.get(id).func, 'clu-bootstrap.json must carry the exact fixed ' + id + ' copy (v0.6.5)');
  }
})();

// --- v0.6.6: dashboard re-layout follow-up (with NR-Somfy v0.7.14) ---
// Somfy renamed the shared page "Zonwering & Klimaat" and re-laid-out its groups
// (page id unchanged, so this tab's references are untouched). Climate's share of
// the work: its two Current State texts and the Humidity chart get explicit sizes,
// the Climate update group moves to the bottom (order 7, beside Somfy's Update),
// and the two spacer widgets inside Somfy's Control group are dropped.
(function v066() {
  const t1 = byId.get('d80123d77e2abca0'), t2 = byId.get('ba83535f370b719b');
  check(!!t1 && t1.group === 'cdd6bc3a70d5012e' && t1.width === 0 && t1.order === 8,
    'Windsnelheid text: full-width (v0.6.7 responsive revert, was width 4) and order 8, after all six Somfy Current State texts (their orders are 1,2,4,5,6,7 - bff78000d0158a48 owns order 7, so 7 is NOT free; the pre-amend order-7 pick tied with it)');
  check(!!t2 && t2.group === 'cdd6bc3a70d5012e' && t2.width === 0 && t2.order === 9,
    'DeltaHum text: full-width (v0.6.7 responsive revert, was width 4) and order 9, right behind Windsnelheid (pre-amend order 8 would have tied with Windsnelheid after its move)');
  const ch = byId.get('696454602d32b139');
  check(!!ch && ch.group === '85e909c93386b7a6' && ch.width === 14 && ch.height === 5,
    'Humidity chart must be 14x5 like the other charts (v0.6.6, was width 0)');
  check(!byId.get('e11e395809ffeeaa') && !byId.get('f7052620bb07dad8'),
    'the two Control-group spacers must be gone (v0.6.6)');
  check(!nodes.some(n => n.type === 'ui_spacer'), 'no ui_spacer left on this tab (v0.6.6)');
})();

// --- v0.6.7: deploy-restart status self-heal (live-found with NR-Somfy v0.7.15) ---
// A SUCCESSFUL deploy restarts the flows before clu0048 can persist the
// outcome to the file store, so the Update status kept showing the last
// RECORDED outcome forever (the v0.6.4 palette failure) while the Version
// widget already ran the new version. clu0052 / clu0064 now write a
// 'Deploying <target>' marker BEFORE the POST; clu0013 turns it into a
// verdict at boot (target == running version -> ok).
(function v067() {
  const f52 = (byId.get('clu0052') || {}).func || '';
  check(f52.indexOf("'Deploying '+tgt") !== -1 &&
        f52.indexOf("'Deploying '+tgt") < f52.indexOf("msg.url=base+'/flows'; msg.method='POST';"),
    'clu0052 must write the Deploying marker to the file store BEFORE building the deploy POST (v0.6.7)');
  const f64 = (byId.get('clu0064') || {}).func || '';
  check(f64.indexOf("'Deploying rollback - flows restart now.'") !== -1 &&
        f64.indexOf("'Deploying rollback - flows restart now.'") < f64.indexOf("msg.url=base+'/flows'; msg.method='POST';"),
    'clu0064 must write the Deploying rollback marker BEFORE the rollback POST (v0.6.7)');
  const f13 = (byId.get('clu0013') || {}).func || '';
  check(f13.indexOf("rec.indexOf('Deploying ') === 0") !== -1 && f13.indexOf('did NOT complete') !== -1,
    'clu0013 boot must turn a Deploying marker into a verdict (match / rollback / incomplete) (v0.6.7)');
  // the bootstrap must carry the healed copies
  const boot = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  for (const id of ['clu0013', 'clu0052', 'clu0064']) {
    const b = boot.find(n => n.id === id);
    check(!!b && b.func === byId.get(id).func, 'clu-bootstrap.json must carry the exact healed ' + id + ' copy (v0.6.7)');
  }
})();


// --- v0.6.17: floor restart gate (night-flap fix, live-found 14/15 dec) ---
// After a plateau the bathroom is PROVEN at its floor; in December that floor
// (61.6-62%) sits inside the 60-65 + delta band, so every 45-min pause ended in
// a pointless drempel restart (45/45 flapping from 01:07 to 07:07). The Sturing
// now remembers auto.vloer (bathroom % at the plateau stop); a drempel restart
// requires new moisture (badkamer >= vloer + VLOER_MARGE) or no known floor yet
// (backward compatible with v0.6.16 states without the vloer key).
check(sturingN && sturingN.func.indexOf('var VLOER_MARGE = 2.0;') !== -1,
  'Sturing must define the VLOER_MARGE floor margin (v0.6.17)');
check(sturingN && sturingN.func.indexOf('auto.vloer = Number(BadkamerHum);') !== -1,
  'Sturing must store the proven floor at the plateau stop (v0.6.17)');
check(sturingN && sturingN.func.indexOf('BadkamerHum >= auto.vloer + VLOER_MARGE') !== -1,
  'Sturing must gate drempel restarts on new moisture above the floor (v0.6.17)');
(function sturingSimFloor() {
  const node = byId.get('9a43413efc876ad0');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Sturing does not parse (floor sim): ' + e.message); return; }
  const store = {};
  const g = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
  store['Climate.Humidity.Delta'] = 5;
  store['Climate.Livingroom.Humidity'] = 56;
  const realNow = Date.now;
  let t = 0;
  Date.now = () => t;
  const MIN = 60 * 1000;
  const run = (bad) => {
    store['Climate.Bathroom.Humidity'] = bad;
    const out = fn(g, {});
    const red = /Reden: (\w+)/.exec(String(out[0].payload));
    return { vent: out[1].payload, reden: red ? red[1] : null };
  };
  try {
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, log: [], pauseTot: 0 };
    t = 900 * MIN;
    const r0 = run(61.6);
    check(r0.vent === true && r0.reden === 'drempel',
      'W5a a state without a known floor must still start via drempel (backward compat, vloer 0)');
    let plateauT = 0;
    for (let m = 910; m <= 1000 && !plateauT; m += 10) {
      t = m * MIN;
      const r = run(61.6);
      if (r.vent === false && r.reden === 'plateau') plateauT = t;
    }
    check(!!plateauT && store['Climate.Ventilation.Auto'].vloer === 61.6,
      'W5b the plateau at the floor must store auto.vloer = the bathroom %');
    t = plateauT + 50 * MIN;
    const r1 = run(61.6);
    check(r1.vent === false && r1.reden === 'rust',
      'W5c after a plateau a restart on the same floor must be rust, not drempel (night-flap regression)');
    let flapped = false;
    for (let m = 1; m <= 5; m++) {
      t = plateauT + (50 + 45 * m) * MIN;
      const r = run(61.6);
      if (r.vent === true) flapped = true;
    }
    check(!flapped, 'W5d repeated runs at the stored floor must never flap again');
    t = plateauT + 400 * MIN;
    const r2 = run(64.5);
    check(r2.vent === true && r2.reden === 'drempel',
      'W6 new moisture at/above vloer + VLOER_MARGE must restart via drempel');
    let plateau2 = 0;
    for (let m = 10; m <= 120 && !plateau2; m += 10) {
      t = plateauT + (400 + m) * MIN;
      const r = run(62.0);
      if (r.vent === false && r.reden === 'plateau') plateau2 = t;
    }
    check(!!plateau2 && store['Climate.Ventilation.Auto'].vloer === 62,
      'W6b the next plateau must refresh auto.vloer to the new floor');
  } finally { Date.now = realNow; }
})();

console.log(`${CFG.harnessName}: pass=${pass} fail=${fail}`);
for (const f of failures) console.log(`  FAIL: ${f}`);
process.exit(fail === 0 ? 0 : 1);
