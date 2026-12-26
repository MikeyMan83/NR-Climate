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
 * through the version check (clu0010, driven by the Flow manager row button;
 * v0.6.19 retired the dashboard update buttons), persistent update status
 * (file store + boot restore in clu0013), and the deploy-drop catch message.
 * v0.6.3: also asserts the editor-canvas layout: the updater cluster sits in its
 * own band below the original flow on the 320x80 grid, with strictly forward
 * wires and the outputs rightmost (left-to-right reading, WP tab / Ed style).
 * v0.6.9: also asserts the MIN_DAAL dashboard setting (file-store read with a
 * 1.0 %/h fallback; W3/W4 drive the plateau threshold from the store), the
 * always-reported Daal payload field (also in MANUAL mode), the Daal segments
 * in the compact Ventilatie line and the Status JSON daal field, and the
 * merged Wall Display placeholder (supersedes the v0.5.2 distinct rule).
 * v0.6.10/v0.6.11 (history): the ONE shared [Check for updates] button
 * (clu0001, full-width clu0068 group) fed both updaters from one output;
 * its wire to somfyupd.brain was the only cross-tab wire.
 * v0.6.18: that button + group are RETIRED - NR-FlowManager owns checking
 * (its [Check all flows] covers every flow, its Climate row button drives
 * this updater, and since FM v0.5.15 a silent boot check refreshes the
 * report after every restart): the tab now asserts ZERO cross-tab wires.
 * v0.6.17: also asserts the floor restart gate (live-found 14/15 dec: the winter
 * floor 61.6-62% sits inside the 60-65 + delta band, so every plateau pause ended
 * in a pointless drempel restart, 45/45 flapping all night): the Sturing remembers
 * auto.vloer at the plateau stop and a drempel restart needs new moisture
 * (badkamer >= vloer + VLOER_MARGE 2.0), backward compatible with vloer-less states.
 * v0.6.20: also asserts the boot dead-node sweep (NR-Somfy v0.7.23/24 pattern;
 * the merge NEVER deletes local-only nodes, so the retired update UI kept
 * rendering on instances that rode v0.6.18/v0.6.19 - live-found 15 dec):
 * clu0069 (+8 s) -> clu0070 (one-time verdict toast + GET /flows prep, or the
 * adminAuth token-first hop) -> clu0064's _cluBs arm (exact RETIRED list,
 * bsPending marker BEFORE the deploy POST, silent failure paths), the silent
 * bs arms in clu0044/clu0048/clu0063, and the CLU_bsBusy update-press guard
 * CLU_bsBusy update-press guard in clu0042.
 * v0.6.21: also asserts the orphan-aware rule for f158f20182dfa7d7 (the
 * v0.3.0 OWM-consolidation leftover): swept only when nothing in the full
 * live flows wires into it; a still-fed candidate is KEPT, recorded in the
 * marker (kept + feeder ids) and reported via toast + node.warn so a next
 * release can pin the feeder(s).
 * v0.6.26: also asserts the piek-duration guard: a parked >= 65 piek run
 * (live-found 26 dec: 3 h without a single point of progress in saturated
 * December weather) stops as a piek-plateau after 45 min without decline and
 * without an active rise (a shower's rise blocks the stop); the stored floor
 * is capped at TH_DIRECT so a normal shower (67+) always re-triggers, and a
 * new piek needs new moisture (vloer + VLOER_MARGE) like the drempel branch.
 * v0.6.27: also asserts the vloer undercut reset (a floor from damp weather
 * expires as soon as the bathroom, machine off, dries below vloer - marge:
 * the climate changed, stale floors must not mute legitimate drempel runs;
 * the Dec 15 night-flap case stays held at 60.6 vs vloer 61.6) and sensor
 * validity (the change nodes stamp _ts per MQTT report; a frozen sensor
 * older than 90 min blocks NEW AUTO starts with Reden "sensor" + a throttled
 * node.warn, a running run self-stops via the plateau path, stale woonkamer
 * blocks only the drempel branch, and missing stamps stay valid = the ride
 * has no start gap).
 * v0.6.28: REGIME CHANGE, delta-only controller (Claude design): the
 * absolute-threshold machine (drempel/piek/vloer/plateau/pauze/Daal) is
 * retired. Start: armed && delta > trigger (Climate.Humidity.Delta dashboard
 * value, fallback 10). Stop: delta < trigger/2 or after 60 minutes. Re-arm:
 * delta < trigger - 2 once. Stale (90 min) or zero on EITHER sensor blocks or
 * stops (Reden sensor, no warn). New 5-minute tick inject drives the cap and
 * the re-arm between sensor reports. The S/W (v0.6.0/0.6.8/0.6.17) and P/V
 * (v0.6.26/0.6.27) fixture sections were replaced by the D/E series,
 * including the measured 25 Dec shower-cluster replay (04:02-night no-start,
 * 12:25 start, 13:25 cap, 14:43 re-trigger).
 * v0.6.29: audit fixes pinned: the admin token requests (clu0042 validate-prep
 * and clu0070 boot-sweep prep) must post the client_id/grant_type form
 * Node-RED's /auth/token endpoint requires (the legacy {type:'credentials'}
 * body would 401 with adminAuth on; all four sibling updaters already sent
 * the correct form), and function 34 must compare msg.payload.idx with ===
 * (the assignment let every mqtt message pass the filter).
 */
const fs = require('fs');
const path = require('path');

const CFG = {
  harnessName: 'ClimateNR harness',
  tabFile: 'climate-tab.json',
  totalNodes: 140,               // v0.6.28: delta-only controller (Claude design) + 5-min Sturing tick inject               // v0.6.27: vloer undercut reset + sensor validity stamps (v0.6.26: piek-duration guard (parked >= 65 piek run stops as piek-plateau, floor capped at TH_DIRECT); v0.6.25: writer plausibility gate (rejects off-day results, keeps the previous globals); v0.6.24: NOAA-writer day-fix (ceil -> round; dimmer stuck in the night branch); v0.6.23: OWM trigger inject revives the dormant OpenWeatherMap cluster (v0.6.22 added the sun-times inject; v0.6.20 the sweep pair; v0.6.19 retired the update/status UI, v0.6.18 the shared check button)
  tabNodes: 138,               // flow nodes with z == tabId (ui_groups have no z)
  tabId: '4158a6db1a01f479',
  tabLabel: 'Climate',
  allowedGroups: ['11b8876a7b7e5539', 'cdd6bc3a70d5012e', '85e909c93386b7a6', 'clu0066'], // owned by SomfyNR; clu0066 = Climate status group (v0.6.19); clu0068 retired (v0.6.18)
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
      if (!byId.has(target)) wireStrays.push(`${n.id} -> ${target}`);
    }
  }
}
check(wireStrays.length === 0, `wire targets outside tab set: ${wireStrays.join(', ')}`);

// --- dashboard ownership: widgets live on SomfyNR's groups, except the
// tab's own "Climate status" group (clu0066, renamed v0.6.19) on the same page ---
check(nodes.filter(n => n.type === 'ui_tab').length === 0, 'unexpected ui_tab node');
const grpNodes = nodes.filter(n => n.type === 'ui_group');
check(grpNodes.length === 1 && grpNodes.map(n => n.id).join(',') === 'clu0066',
  `expected exactly one ui_group node: clu0066 (v0.6.18: clu0068 retired), found ${grpNodes.map(n => n.id).join(', ') || 'none'}`);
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
  check(JSON.stringify(repN.wires || []) === JSON.stringify([['clu0049']]), 'clu0063 must be wired to the toast only (v0.6.19: the status text retired)');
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
  // v0.6.19: the dashboard update buttons are retired (the Flow manager's
  // Climate row button drives clu0010 with {payload:'update', topic:'update'});
  // clu0030/clu0060/clu0020 must be gone, every status-line wire cut, the
  // machine (incl. the rollback chain, now dead code) kept intact.
  check(!byId.has('clu0030') && !byId.has('clu0060') && !byId.has('clu0020'),
    'v0.6.19: the [Update from GitHub] / [Rollback last update] buttons and the Update status text must NOT exist');
  check(!!byId.get('clu0010') && !!byId.get('clu0012') && !!byId.get('clu0046') && !!byId.get('clu0052'),
    'v0.6.19: the update machine itself must stay (the FM row button depends on it)');
  check(W('clu0012', 0) === JSON.stringify([]) && W('clu0012', 1) === JSON.stringify(['clu0040']), 'clu0012 out1 (status) unwired v0.6.19, out2 feeds clu0040 on the update path');
  check(W('clu0013', 0) === JSON.stringify([]), 'clu0013 boot status output unwired (v0.6.19)');
  check(W('clu0042', 2) === JSON.stringify(['clu0049']), 'clu0042 errors must reach the toast (v0.6.19)');
  check(W('clu0044', 1) === JSON.stringify(['clu0049']), 'clu0044 login failure must reach the toast (v0.6.19)');
  check(W('clu0046', 1) === JSON.stringify(['clu0049']), 'clu0046 errors must reach the toast (v0.6.19)');
  check(W('clu0048', 0) === JSON.stringify(['clu0049']) && W('clu0048', 1) === JSON.stringify(['clu0049']), 'clu0048 outcomes must reach the toast (v0.6.19)');
  check(W('clu0052', 1) === JSON.stringify(['clu0049']), 'clu0052 refusals must reach the toast (v0.6.19)');
  const r61 = byId.get('clu0061');
  check(!!r61 && r61.outputs === 2 && W('clu0061', 0) === JSON.stringify(['clu0049']) && W('clu0061', 1) === JSON.stringify(['clu0045']), 'clu0061 must be 2-output: errors to toast, GET /flows prep to clu0045 (v0.6.2 fresh-rev rollback; kept as dead code v0.6.19)');
  const r64 = byId.get('clu0064');
  check(!!r64 && r64.outputs === 3 && W('clu0064', 0) === JSON.stringify(['clu0047']) && W('clu0064', 1) === JSON.stringify(['clu0046']) && W('clu0064', 2) === JSON.stringify(['clu0049']), 'clu0064 must be 3-output: rollback POST to clu0047, pass-through to clu0046, errors to toast (kept as dead code v0.6.19)');
  check(W('clu0045', 0) === JSON.stringify(['clu0064']), 'clu0045 must feed clu0064 (shared GET /flows for update + rollback)');
  const verW = byId.get('clu0065');
  check(!!verW && verW.type === 'ui_text' && verW.group === 'clu0066', 'clu0065 Version widget must sit in the Climate status group clu0066 (v0.6.19)');
  check(W('clu0013', 1) === JSON.stringify(['clu0065']), 'clu0013 out2 must feed the Version widget');
  check(String((byId.get('clu0049') || {}).name) === 'Toast', 'clu0049 must be named Toast (four-repo consistency)');
  check(W('clu0063', 0) === JSON.stringify(['clu0049']), 'clu0063 must reach the toast (v0.6.19)');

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

// --- WTW AUTO state machine (v0.6.28): delta-only controller (Claude design) ---
// The absolute-threshold regime (drempel 60-65 + piek >= 65 + vloer + plateau
// + pauze + Daal) is retired. The machine runs on the badkamer-minus-woonkamer
// delta alone: start when armed and delta > the dashboard trigger
// (Climate.Humidity.Delta, fallback 10), stop at delta < trigger/2 or after
// 60 minutes, re-arm once the delta has dipped below trigger - 2. A stale
// (90 min) or zero reading on EITHER sensor blocks new starts and stops a
// running run (Reden sensor, no warn). MANUAL keeps priority; the brein owns
// both relays (middel via msg1, hoog via msg5, AUTO never drives hoog).
const sturingN = byId.get('9a43413efc876ad0');
check(!!sturingN && sturingN.type === 'function', '9a43413efc876ad0 (Sturing ventilatie) missing');
check(sturingN && sturingN.outputs === 6, 'Sturing ventilatie must keep its six output contracts');
check(sturingN && sturingN.func.indexOf('Climate.Ventilation.Auto') !== -1 &&
      sturingN.func.indexOf('scherp') !== -1 &&
      sturingN.func.indexOf('|| 10;') !== -1,
  'Sturing must keep the delta regime: file-store state with scherp and the 10 fallback trigger');
check(sturingN && (sturingN.wires[5] || []).indexOf('5726d425457f0b6f') !== -1,
  'Sturing output 6 must keep driving the hoog relay (the brein owns both relays)');

(function sturingSimDelta() {
  const node = byId.get('9a43413efc876ad0');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Sturing does not parse: ' + e.message); return; }
  const store = {};
  const g = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
  store['Climate.Humidity.Delta'] = 10;
  store['Climate.Livingroom.Humidity'] = 55;
  const realNow = Date.now;
  let t = 0;
  Date.now = () => t;
  const MIN = 60 * 1000;
  const fresh = () => { store['Climate.Bathroom.Humidity_ts'] = t - 5 * MIN; store['Climate.Livingroom.Humidity_ts'] = t - 5 * MIN; };
  const run = (bad, woon, cmd) => {
    fresh();
    store['Climate.Bathroom.Humidity'] = bad;
    if (woon !== undefined) store['Climate.Livingroom.Humidity'] = woon;
    const out = fn(g, cmd === undefined ? {} : { payload: cmd });
    const red = /Reden: ([\w-]+)/.exec(String(out[0].payload));
    return { vent: out[1].payload, hoog: (out[5].payload || {}).value, reden: red ? red[1] : null, payload: String(out[0].payload) };
  };
  const state = () => store['Climate.Ventilation.Auto'];
  try {
    fresh();
    // D1 the 04:02 night (26 dec, live-measured): badkamer 65.5, woonkamer 59 -> NO start
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    let r = run(65.5, 59);
    check(r.vent === false && r.reden === 'rust',
      'D1 the parked 04:02 night (delta 6.5) must never start (the failure this regime removes)');
    // D2 the dead band (delta 5-10) must not start either
    r = run(62, 55);
    check(r.vent === false && r.reden === 'rust', 'D2 a delta-7 damp bathroom must stay off (no absolute threshold anymore)');
    // D3 a shower crosses the trigger
    t = 10 * MIN; r = run(66, 55);
    check(r.vent === true && r.reden === 'douche', 'D3 delta 11 must start the run (douche)');
    const st = state();
    check(st.aan === true && st.scherp === false && st.sinds === t,
      'D3b the start must arm the run exactly: {aan, sinds: now, scherp: false}');
    // D4 a run keeps drying above the stop line
    t = 25 * MIN; r = run(63, 55);
    check(r.vent === true && r.reden === 'drogen', 'D4 delta 8 mid-run must keep drying');
    // D5 stop at delta < STOP (5)
    t = 30 * MIN; r = run(59, 55);
    check(r.vent === false && r.reden === 'doel', 'D5 delta 4 must stop the run (doel)');
    check(state().aan === false, 'D5b the stop must clear aan');
    // D6 the 60-minute cap, evaluated on 5-minute ticks
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    t = 100 * MIN; r = run(66, 55);
    let capT = 0;
    for (let m = 105; m <= 175 && !capT; m += 5) {
      t = m * MIN; r = run(64, 55);
      if (r.vent === false && r.reden === 'maxtijd') capT = m;
    }
    check(capT === 160, 'D6 the cap must stop the run exactly at the 60-min tick (got ' + capT + ')');
    check(state().scherp === false, 'D6b a capped run must leave the trigger disarmed');
    // D7 re-arm hysteresis: a post-cap shower must NOT fire until delta < 8 once
    t = 165 * MIN; r = run(67, 55);
    check(r.vent === false && r.reden === 'rust', 'D7 a disarmed machine must ignore a fresh shower (delta 12, no re-arm yet)');
    t = 170 * MIN; r = run(61, 55);
    check(state().scherp === true, 'D7b delta 6 (< trigger - 2) must re-arm the trigger');
    t = 175 * MIN; r = run(67, 55);
    check(r.vent === true && r.reden === 'douche', 'D7c the re-armed trigger must fire again on delta 12');
    // D8 the 9-10 hover must not cycle
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: false };
    t = 300 * MIN; r = run(64, 55);
    check(r.vent === false && state().scherp === false, 'D8 a delta-9 hover must neither start nor re-arm (no cycling)');
    // D9 MANUAL keeps priority and owns the hoog relay
    store['Climate.Ventilation.ManualOverride'] = true;
    store['Climate.Ventilation.ManualState'] = false;
    r = run(67, 55, 'hoog');
    check(r.vent === false && r.reden === 'handmatig', 'D9 MANUAL must override AUTO (handmatig)');
    check(r.hoog === true, 'D9b cmd hoog must drive the hoog relay while ManualOverride is on');
    check(state().aan === false, 'D9c MANUAL must clear the AUTO run state');
    delete store['Climate.Ventilation.ManualOverride'];
    // D10 AUTO never drives hoog
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    t = 400 * MIN; r = run(67, 55);
    check(r.vent === true && r.hoog === false, 'D10 AUTO must never drive the hoog relay');
    // D11 the dashboard trigger is honored (9: start > 9, stop < 4.5)
    store['Climate.Humidity.Delta'] = 9;
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    t = 500 * MIN; r = run(64.5, 55);
    check(r.vent === true && r.reden === 'douche', 'D11 trigger 9 must start at delta 9.5');
    t = 510 * MIN; r = run(59.2, 55);
    check(r.vent === false && r.reden === 'doel', 'D11b trigger 9 must stop at delta < 4.5');
    store['Climate.Humidity.Delta'] = 10;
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
      check(bIds.has(tgt), `bootstrap wire ${bnode.id} -> ${tgt} leaves the updater set`);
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
  check(clu.length === 24, `updater cluster must have 24 nodes (v0.6.20 adds the sweep pair clu0069/clu0070; v0.6.19 retired clu0020/clu0030/clu0060), found ${clu.length}`);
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
  for (const id of ['clu0049', 'clu0065']) {
    const o = byId.get(id);
    check(!!o && o.x === 5180, `${id} must sit in the rightmost output column (x 5180)`);
  }
  check(!byId.has('clu0020'), 'clu0020 Update status must NOT exist (v0.6.19 retirement)');
  // bootstrap keeps mirroring the tab exactly (positions included)
})();

// --- v0.6.4 group, RESHAPED by v0.6.19: "Climate status" (clu0066) ---
// v0.6.4 labeled the updater group "Climate update" with Version / Update
// status / [Update from GitHub] / [Rollback last update]. v0.6.19 retires the
// buttons + status text bridge-style (FM's Climate row button drives the
// machine via clu0010): the group keeps only the Version widget, renamed
// "Climate status". The rollback machine stays as protected dead code.
(function v064() {
  const grp = byId.get('clu0066');
  check(!!grp && grp.type === 'ui_group' && grp.name === 'Climate status' &&
        grp.tab === '21daaeaaf5421973' && grp.order === 7 && grp.width === 6,
    'clu0066 ui_group wrong shape (v0.6.19: Climate status, Somfy page, order 7, width 6)');
  const expect = [
    ['clu0065', 'ui_text', 'Version', 1],
  ];
  for (const [id, type, label, order] of expect) {
    const w = byId.get(id);
    check(!!w && w.type === type, `${id} must stay type ${type}`);
    check(!!w && w.label === label, `${id} must carry label "${label}"`);
    check(!!w && w.group === 'clu0066' && w.order === order, `${id} must sit in clu0066 with order ${order}`);
    check(!!w && w.width === 6 && w.height === 2 && w.layout === 'col-left', `${id} must mirror somfyupd.ui.* sizing (width 6, height 2, col-left)`);
  }
  for (const id of ['clu0020', 'clu0030', 'clu0060']) {
    check(!byId.has(id), `${id} must NOT exist (v0.6.19: dashboard update UI retired, FM drives the machine)`);
  }
  // the group must ride along in the one-time bootstrap too (exact copy)
  const boot = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  const bgrp = boot.find(n => n.id === 'clu0066');
  check(!!bgrp && JSON.stringify(bgrp) === JSON.stringify(grp), 'clu-bootstrap.json must carry an exact clu0066 copy');
  check(!boot.some(n => n.id === 'clu0001' || n.id === 'clu0068'), 'clu-bootstrap.json must no longer carry the retired check button + group (v0.6.18)');
  check(!boot.some(n => n.id === 'clu0020' || n.id === 'clu0030' || n.id === 'clu0060'), 'clu-bootstrap.json must NOT carry the retired update UI (v0.6.19)');
  check(boot.length === 25, `bootstrap must carry 25 nodes (v0.6.20 adds clu0069/clu0070; v0.6.19 retired the update UI), found ${boot.length}`);
})();

// --- v0.6.18: the shared [Check for updates] is RETIRED (FM owns checking) ---
// v0.6.10 introduced the shared full-width check button (clu0001 -> both
// updaters). NR-FlowManager has covered checking since its own first
// release ([Check all flows] reads every flow incl. this one, its Climate
// row button drives this updater), and since FM v0.5.15 a silent boot check
// even refreshes the report after every restart or ride - so the per-page
// button + its group are gone, and the tab keeps ZERO cross-tab wires.
// somfyupd.brain keeps its 'check' dispatch as harmless dead code (the
// SomfyNR harness protects it).
(function v0618() {
  check(!byId.has('clu0001'), 'clu0001 must NOT exist (v0.6.18: FM owns checking)');
  check(!byId.has('clu0068'), 'the clu0068 "Update check" group must NOT exist (v0.6.18)');
  check(!byId.has('clu0067'),
    'the v0.6.10 fan-out node clu0067 must NOT exist (one compatible message makes it redundant)');
  const cross = [];
  for (const n of nodes) for (const w of (n.wires || [])) for (const t of w)
    if (!byId.has(t)) cross.push(n.id + ' -> ' + t);
  check(cross.length === 0,
    'the tab must have ZERO cross-tab wires (v0.6.18: the clu0001 -> somfyupd.brain wire retired with the button), found: ' + cross.join(', '));
  // the update path stays gated: clu0012 only downloads on topic 'update'
  // (the FM row button sends {payload:'update', topic:'update'})
  const cmp = byId.get('clu0012');
  check(!!cmp && /topic\s*===?\s*'update'/.test(cmp.func || ''),
    'clu0012 must keep gating the download on msg.topic === "update" (the FM row button sends it)');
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


// --- v0.6.20: boot dead-node sweep (NR-Somfy v0.7.23/24 pattern) ---
// The merge NEVER deletes local-only nodes, so the update UI retired in
// v0.6.18/v0.6.19 kept rendering on instances that rode those releases
// (live-found 15 dec: a stale status line + dead buttons inside the renamed
// "Climate status" group). The sweep runs at boot (+8 s, clu0069 ->
// clu0070): GET /flows -> clu0064's _cluBs arm strips the RETIRED ids and
// redeploys once with a fresh rev; the verdict toast fires exactly once at
// the next boot (done-marker). Every failure path is SILENT (no toast, no
// CLU_lastUpdate pollution - retried at the next boot); update presses
// during the sweep window are refused by the CLU_bsBusy guard in clu0042.
(function v0620() {
  const W = (id, out) => JSON.stringify(((byId.get(id) || {}).wires || [])[out]);
  const inj69 = byId.get('clu0069');
  check(!!inj69 && inj69.type === 'inject' && inj69.once === true && Number(inj69.onceDelay) === 8 &&
        JSON.stringify(inj69.wires) === JSON.stringify([['clu0070']]),
    'v0.6.20: clu0069 must be a boot inject (once, 8s delay) feeding clu0070');
  const sw70 = byId.get('clu0070');
  check(!!sw70 && sw70.type === 'function' && sw70.outputs === 3 &&
        W('clu0070', 0) === JSON.stringify(['clu0049']) && W('clu0070', 1) === JSON.stringify(['clu0045']) &&
        W('clu0070', 2) === JSON.stringify(['clu0043']),
    'v0.6.20: clu0070 must be 3-output: verdict toast to clu0049, GET /flows prep to clu0045, adminAuth token hop to clu0043');
  const f64 = (byId.get('clu0064') || {}).func || '';
  check(f64.indexOf("var RETIRED = ['clu0001', 'clu0068', 'clu0020', 'clu0030', 'clu0060'];") !== -1,
    'v0.6.20: clu0064 must pin the exact RETIRED sweep list (v0.6.18 + v0.6.19 retirements)');
  check(f64.indexOf("flow.set('CLU_bsPending'") !== -1 &&
        f64.indexOf("flow.set('CLU_bsPending'") < f64.indexOf('msg.url = bsBase2'),
    'v0.6.20: clu0064 must write the bsPending marker BEFORE the sweep deploy POST (restart race)');
  check((byId.get('clu0042') || {}).func.indexOf("msg.topic === 'update' && flow.get('CLU_bsBusy'") !== -1,
    'v0.6.20: clu0042 must guard update presses against the boot-sweep window');

  const mem = {}, file = {};
  const logs = [];
  const nodeMock = { log: (m) => logs.push('log: ' + m), warn: (m) => logs.push('warn: ' + m) };
  const flowMock = { get: (k, s) => (s === 'file' ? file[k] : mem[k]), set: (k, v, s) => { (s === 'file' ? file : mem)[k] = v; } };
  const envMock = { get: () => undefined };
  const runB = (id, m, env) => {
    const n = byId.get(id);
    if (!n) { check(false, id + ' missing'); return null; }
    let fn;
    try { fn = new Function('flow', 'env', 'msg', 'node', 'Buffer', n.func + '\n'); }
    catch (e) { check(false, id + ' does not parse (v0.6.20): ' + e.message); return null; }
    return fn(flowMock, env || envMock, m, nodeMock, Buffer);
  };

  // clu0070 clean boot: no verdict toast, GET prep with _cluBs, bsBusy set
  mem.CLU_adminBase = 'http://127.0.0.1:1880';
  let r = runB('clu0070', { payload: 'boot-sweep' });
  check(Array.isArray(r) && r[0] === null && r[1] && r[1]._cluBs === true &&
        String(r[1].url).endsWith('/flows') && r[1].headers['Accept'] === 'application/json' &&
        r[2] === null && mem.CLU_bsBusy === true,
    'v0.6.20: clu0070 clean boot (no auth) must prep the admin GET /flows (_cluBs) and set CLU_bsBusy, no toast');

  // clu0070 with adminAuth creds and no token: token-first hop (clu0042 pattern)
  r = runB('clu0070', { payload: 'boot-sweep' },
    { get: (k) => (k === 'CLIMATE_ADMIN_USER' ? 'admin' : (k === 'CLIMATE_ADMIN_PASS' ? 'pw' : undefined)) });
  check(Array.isArray(r) && r[1] === null && r[2] && String(r[2].url).endsWith('/auth/token') &&
        r[2].method === 'POST' && r[2]._cluBs === true,
    'v0.6.20: clu0070 with creds and no token must take the token-first hop (memory is always empty at boot)');

  // clu0070 verdict: pending marker not done -> one-time toast, done written
  file.CLU_bsPending = { t: 'x', names: ['ui_text Update status', 'ui_button Update from GitHub'] };
  r = runB('clu0070', { payload: 'boot-sweep' });
  check(Array.isArray(r) && r[0] && String(r[0].payload).indexOf('removed 2 dead node(s) automatically') !== -1 &&
        file.CLU_bsPending.done === true,
    'v0.6.20: clu0070 must toast the previous boot cleanup verdict exactly once (done-marker)');
  r = runB('clu0070', { payload: 'boot-sweep' });
  check(Array.isArray(r) && r[0] === null,
    'v0.6.20: clu0070 must not repeat the verdict toast (done-marker is sticky)');

  // clu0064 sweep: dirty fixture -> POST without the RETIRED ids, marker written
  mem.CLU_bsBusy = true;
  const dirty = { rev: 'r9', flows: [
    { id: 'clu0020', type: 'ui_text', name: 'Update status' },
    { id: 'f158f20182dfa7d7', type: 'openweathermap in', name: 'OWM' },
    { id: 'clu0001', type: 'ui_button', name: 'Check for updates' },
    { id: 'some innocent node', type: 'debug' },
  ] };
  r = runB('clu0064', { statusCode: 200, payload: dirty, _cluBs: true });
  let body = null; try { body = JSON.parse(r[0].payload); } catch (e) {}
  // v0.6.21: the unfed f158f20182dfa7d7 in this fixture is orphaned, so it is
  // swept along with the widgets (the fed case is covered in the v0621 section)
  check(Array.isArray(r) && r[0] && r[0].method === 'POST' && r[0].headers['Node-RED-Deployment-Type'] === 'full' &&
        r[0]._cluBsPost === true && body && body.rev === 'r9' &&
        !body.flows.some(n => ['clu0001', 'clu0068', 'clu0020', 'clu0030', 'clu0060'].concat(['f158f20182dfa7d7']).indexOf(n.id) !== -1) &&
        body.flows.length === 1 && !r[1] && !r[2],
    'v0.6.21: clu0064 sweep must POST the swept flows with the fresh rev; an ORPHANED f158f20182dfa7d7 is swept too');
  check(file.CLU_bsPending && Array.isArray(file.CLU_bsPending.names) && file.CLU_bsPending.names.length === 3,
    'v0.6.20: clu0064 sweep must record the removed node names in the bsPending marker');
  check(logs.some(l => l.indexOf('boot cleanup: sweeping 3 dead node(s)') !== -1),
    'v0.6.20: clu0064 sweep must leave a node.log trace');

  // clu0064 sweep: clean instance -> fully silent, bsBusy cleared
  mem.CLU_bsBusy = true;
  delete file.CLU_bsPending;
  r = runB('clu0064', { statusCode: 200, payload: { rev: 'r10', flows: [{ id: 'x' }] }, _cluBs: true });
  check(Array.isArray(r) && r[0] === null && r[1] === null && r[2] === null &&
        mem.CLU_bsBusy !== true && !file.CLU_bsPending,
    'v0.6.20: clu0064 sweep on a clean instance must be fully silent and clear CLU_bsBusy');

  // clu0064 sweep: 401 / non-200 / legacy shapes -> silent skips (retried next boot)
  mem.CLU_token = 'tk';
  mem.CLU_bsBusy = true;
  r = runB('clu0064', { statusCode: 401, _cluBs: true });
  check(Array.isArray(r) && !r[0] && !r[1] && !r[2] && mem.CLU_token === null && mem.CLU_bsBusy !== true &&
        logs.some(l => l.indexOf('skipped (admin API refused, status 401)') !== -1),
    'v0.6.20: clu0064 sweep on 401 must skip silently and clear the stale token');
  r = runB('clu0064', { statusCode: 500, _cluBs: true });
  check(Array.isArray(r) && !r[0] && !r[2] && logs.some(l => l.indexOf('skipped (GET /flows status 500)') !== -1),
    'v0.6.20: clu0064 sweep must skip silently on a GET /flows error');
  r = runB('clu0064', { statusCode: 200, payload: [1, 2, 3], _cluBs: true });
  check(Array.isArray(r) && !r[0] && !r[2] && logs.some(l => l.indexOf('legacy /flows array shape') !== -1),
    'v0.6.20: clu0064 sweep must skip silently on a legacy /flows array');

  // clu0044: token hop carries _cluBs; bs login failure is silent
  mem.CLU_adminBase = 'http://127.0.0.1:1880';
  mem.CLU_bsBusy = true;
  r = runB('clu0044', { statusCode: 200, payload: { access_token: 'NT' }, _cluBs: true });
  check(Array.isArray(r) && r[0] && r[0]._cluBs === true && String(r[0].url).endsWith('/flows') && mem.CLU_token === 'NT',
    'v0.6.20: clu0044 must carry the _cluBs phase marker across the token hop');
  r = runB('clu0044', { statusCode: 401, _cluBs: true });
  check(Array.isArray(r) && !r[0] && !r[1] && mem.CLU_bsBusy !== true && !file.CLU_lastUpdate,
    'v0.6.20: clu0044 must stay silent on a boot-cleanup login failure (no toast, no lastUpdate)');

  // clu0048: bs deploy result is silent; 2xx keeps the marker, failures clear it
  mem.CLU_bsBusy = true;
  file.CLU_bsPending = { t: 'x', names: ['a'] };
  r = runB('clu0048', { statusCode: 200, _cluBsPost: true });
  check(Array.isArray(r) && !r[0] && !r[1] && file.CLU_bsPending && file.CLU_bsPending.names.length === 1,
    'v0.6.20: clu0048 must treat a landed bs deploy 2xx silently and keep the marker for the verdict');
  r = runB('clu0048', { statusCode: 409, _cluBsPost: true });
  check(Array.isArray(r) && !r[0] && !r[1] && file.CLU_bsPending === null,
    'v0.6.20: clu0048 must clear the marker on a landed bs deploy failure (nothing was removed)');

  // clu0063: bs catch is silent
  mem.CLU_bsBusy = true;
  r = runB('clu0063', { _cluBs: true, error: { message: 'connect ECONNREFUSED', source: { id: 'clu0045' } } });
  check(r === null && mem.CLU_bsBusy !== true && !file.CLU_lastUpdate,
    'v0.6.20: clu0063 must stay silent on a boot-cleanup HTTP error (retried next boot)');

  // clu0042: update presses during the sweep window are refused
  const tabEnv = { content: Buffer.from(JSON.stringify(nodes)).toString('base64'), encoding: 'base64' };
  mem.CLU_bsBusy = true;
  r = runB('clu0042', { statusCode: 200, payload: tabEnv, expected: repoVersion, topic: 'update' });
  check(Array.isArray(r) && !r[0] && !r[1] && r[2] && String(r[2].payload).indexOf('Boot cleanup is still running') !== -1,
    'v0.6.20: clu0042 must refuse an update press during the sweep window (toast hint)');
  delete mem.CLU_bsBusy;
  r = runB('clu0042', { statusCode: 200, payload: tabEnv, expected: repoVersion, topic: 'update' });
  check(Array.isArray(r) && r[1] && String(r[1].url).endsWith('/flows'),
    'v0.6.20: clu0042 must proceed normally once the sweep window is over');
})();

// --- v0.6.21: orphan-aware sweep for the v0.3.0 OWM leftover ---
// f158f20182dfa7d7 was removed from the repo in the v0.3.0 OWM consolidation;
// its replacement chain (5bb48226c0d0aa58 -> 1a48aedc1dea6edb -> link out
// 0750629ff55b363f -> WP Input buittentemperatuur) is repo-pinned and live,
// so the live leftover can only be dead weight. But the sweep cannot know the
// live wiring from the repo - so it decides IN-FLIGHT on the full live flows:
// sweep when orphaned, KEEP + report the feeder(s) when still wired.
(function v0621() {
  const f64 = (byId.get('clu0064') || {}).func || '';
  check(f64.indexOf("var ORPHANS = ['f158f20182dfa7d7'];") !== -1,
    'v0.6.21: clu0064 must pin the exact ORPHANS list (f158f20182dfa7d7 only)');
  const mem = {}, file = {};
  const logs = [];
  const nodeMock = { log: (m) => logs.push('log: ' + m), warn: (m) => logs.push('warn: ' + m) };
  const flowMock = { get: (k, s) => (s === 'file' ? file[k] : mem[k]), set: (k, v, s) => { (s === 'file' ? file : mem)[k] = v; } };
  const runB = (id, m) => {
    const n = byId.get(id);
    if (!n) { check(false, id + ' missing'); return null; }
    let fn;
    try { fn = new Function('flow', 'env', 'msg', 'node', 'Buffer', n.func + '\n'); }
    catch (e) { check(false, id + ' does not parse (v0.6.21): ' + e.message); return null; }
    return fn(flowMock, { get: () => undefined }, m, nodeMock, Buffer);
  };
  mem.CLU_adminBase = 'http://127.0.0.1:1880';

  // fed f158f + one widget: widget swept, f158f KEPT, marker records kept + feeder
  mem.CLU_bsBusy = true;
  const fed = { rev: 'r11', flows: [
    { id: 'old-owm-input', type: 'openweathermap in', name: 'Old OWM', wires: [['f158f20182dfa7d7']] },
    { id: 'f158f20182dfa7d7', type: 'function', name: 'OWM old', wires: [['0750629ff55b363f']] },
    { id: 'clu0030', type: 'ui_button', name: 'Update from GitHub' },
    { id: 'innocent', type: 'debug' },
  ] };
  let r = runB('clu0064', { statusCode: 200, payload: fed, _cluBs: true });
  let body = null; try { body = JSON.parse(r[0].payload); } catch (e) {}
  check(Array.isArray(r) && r[0] && r[0].method === 'POST' && body && !body.flows.some(n => n.id === 'clu0030') &&
        body.flows.some(n => n.id === 'f158f20182dfa7d7') && body.flows.length === 3,
    'v0.6.21: a still-fed f158f20182dfa7d7 must be KEPT in the sweep deploy (widgets still swept)');
  check(file.CLU_bsPending && Array.isArray(file.CLU_bsPending.kept) && file.CLU_bsPending.kept.length === 1 &&
        String(file.CLU_bsPending.kept[0]).indexOf('fed by old-owm-input') !== -1,
    'v0.6.21: the bsPending marker must record the kept candidate with its feeder id');
  check(logs.some(l => l.indexOf('kept 1 still-wired orphan candidate') !== -1),
    'v0.6.21: the sweep must node.warn the kept candidate');

  // verdict toast reports the kept candidate (one-time, done-marker)
  r = runB('clu0070', { payload: 'boot-sweep' });
  check(Array.isArray(r) && r[0] && String(r[0].payload).indexOf('Kept 1 still-wired node(s)') !== -1 &&
        file.CLU_bsPending.done === true,
    'v0.6.21: the verdict toast must report kept still-wired candidates (one-time)');

  // fed f158f ONLY: no deploy, one direct toast, no marker, bsBusy cleared
  delete file.CLU_bsPending;
  mem.CLU_bsBusy = true;
  const fedOnly = { rev: 'r12', flows: [
    { id: 'old-owm-input', type: 'openweathermap in', name: 'Old OWM', wires: [['f158f20182dfa7d7']] },
    { id: 'f158f20182dfa7d7', type: 'function', name: 'OWM old' },
  ] };
  r = runB('clu0064', { statusCode: 200, payload: fedOnly, _cluBs: true });
  check(Array.isArray(r) && !r[0] && r[2] &&
        String(r[2].payload).indexOf('nothing to remove; kept 1 still-wired node(s) (f158f20182dfa7d7)') !== -1 &&
        !file.CLU_bsPending && mem.CLU_bsBusy !== true,
    'v0.6.21: kept-only must NOT deploy - one direct toast (no marker), bsBusy cleared');
})();

// --- v0.6.22: local sunrise/sunset (bathroom dimmer fix) ---
// The dimmer logic on the Licht Custom tab (function 21) reads global
// Sunrise/Sunset; the only writer (656772f9309ef7ea "Sunrise and Sunset") was
// orphaned (nothing fed it, live and in the repo) and its intended source - the
// openweathermap in node 5bb48226c0d0aa58 - has no trigger at all, so the
// globals were never written and the dimmer always fell back to its dusk level.
// v0.6.22 makes the writer self-contained (NOAA sunrise equation, fixed
// Zoetermeer coordinates) and gives it a trigger: inject d7a536261028922f
// (daily at 03:00 + once ~20 s after boot) with payload = current timestamp.
// The dormant OWM cluster stays untouched (retirement is a later release).
(function v0622() {
  const NEWID = 'd7a536261028922f';
  const inj = byId.get(NEWID);
  check(!!inj && inj.type === 'inject', 'v0.6.22: sun-times inject node missing');
  check(inj && inj.crontab === '00 03 * * *', 'v0.6.22: inject must fire daily at 03:00');
  check(inj && inj.once === true && Number(inj.onceDelay) === 20, 'v0.6.22: inject must fire once ~20 s after boot');
  check(inj && JSON.stringify(inj.wires) === JSON.stringify([['656772f9309ef7ea']]), 'v0.6.22: inject must feed the sun writer');
  check(inj && inj.props && inj.props[0] && inj.props[0].vt === 'date', 'v0.6.22: inject payload must be the current timestamp (vt date)');
  check(inj && inj.g === '3e2aec1e567395b5' && inj.x === 170 && inj.y === 260 && inj.x < 530,
    'v0.6.22: inject sits left of the writer inside the Weerinformatie group');
  const grp = byId.get('3e2aec1e567395b5');
  check(grp && grp.nodes.indexOf(NEWID) !== -1, 'v0.6.22: inject in the Weerinformatie group membership list');

  const w = byId.get('656772f9309ef7ea');
  const f = (w || {}).func || '';
  check(f.indexOf('msg.payload.sunrise') === -1, 'v0.6.22: writer must not depend on the OWM payload anymore');
  check(f.indexOf('0.98560028') !== -1 && f.indexOf('102.9372') !== -1, 'v0.6.22: writer must implement the NOAA sunrise equation');
  check(f.indexOf('global.set("Sunrise"') !== -1 && f.indexOf('"file"') !== -1, 'v0.6.22: writer must store Sunrise/Sunset in the file store');
  check(JSON.stringify((w || {}).wires) === JSON.stringify([['e5ce9837cdaed83e']]), 'v0.6.22: writer output wire unchanged (debug node)');
  check(f.indexOf('52.0575') !== -1 && f.indexOf('4.4930') !== -1, 'v0.6.22: writer pins the Zoetermeer coordinates');

  // behavior sim: run the REAL writer func with mocked global + fixed timestamps
  // (pinned NOAA references for Zoetermeer 52.0575N 4.4930E, +-2 min tolerance;
  //  the noon epochs are calendar-date-stable in both UTC and Europe/Amsterdam;
  //  v0.6.24: pins recomputed with the round fix - rise/set now land on the SAME
  //  calendar day as the noon payload (ceil shifted them +1 day))
  const file = {};
  const globalMock = { get: (k, s) => file[k], set: (k, v, s) => { file[k] = v; } };
  const nodeMock = { warn: (m) => { throw new Error('unexpected node.warn: ' + m); } };
  let fn = null;
  try { fn = new Function('global', 'node', 'msg', f + '\n'); }
  catch (e) { check(false, 'v0.6.22: writer func does not parse: ' + e.message); }
  if (fn) {
    const cases = [
      { noon: 1797418800000, rise: 1797407084957, set: 1797435026033, label: '2026-12-16 (08:44/16:30 CET)'},
      { noon: 1813572000000, rise: 1813548081446, set: 1813608359240, label: '2027-06-21 (05:21/22:05 CEST)'},
      { noon: 1805540400000, rise: 1805521555723, set: 1805565203997, label: '2027-03-20 (06:45/18:53 CET)'},
    ];
    for (const c of cases) {
      file.Sunrise = undefined; file.Sunset = undefined;
      const r = fn(globalMock, nodeMock, { payload: c.noon });
      check(r && file.Sunrise instanceof Date && Math.abs(file.Sunrise.getTime() - c.rise) < 120000,
        'v0.6.22: Sunrise for ' + c.label + ' within 2 min of the NOAA reference');
      check(r && file.Sunset instanceof Date && Math.abs(file.Sunset.getTime() - c.set) < 120000,
        'v0.6.22: Sunset for ' + c.label + ' within 2 min of the NOAA reference');
      check(r && Math.abs(file.Sunrise.getTime() - c.noon) < 43200000,
        'v0.6.24: Sunrise on the same calendar day as the noon payload for ' + c.label);
      check(r && Math.abs(file.Sunset.getTime() - c.noon) < 43200000,
        'v0.6.24: Sunset on the same calendar day as the noon payload for ' + c.label);
      check(r && typeof r.payload === 'string' && r.payload.indexOf('Sunrise: ') === 0 && r.payload.indexOf('Sunset: ') !== -1,
        'v0.6.22: readable summary output for ' + c.label);
    }
    // boot edge without a numeric payload: falls back to now(), still writes both globals
    file.Sunrise = undefined; file.Sunset = undefined;
    const r2 = fn(globalMock, nodeMock, {});
    check(r2 && file.Sunrise instanceof Date && file.Sunset instanceof Date && file.Sunset.getTime() > file.Sunrise.getTime(),
      'v0.6.22: writer works without msg.payload (falls back to now)');
  }

  // the dormant OWM cluster must stay untouched by this release
  const owm = byId.get('5bb48226c0d0aa58');
  check(owm && JSON.stringify(owm.wires) === JSON.stringify([['1a48aedc1dea6edb']]),
    'v0.6.22: OWM node wiring unchanged (retirement is a later release)');
  const wt = byId.get('1a48aedc1dea6edb');
  check(wt && wt.func && wt.func.indexOf('Sunscreen.Wind_PV') !== -1,
    'v0.6.22: wind/temp writer unchanged (dormant cluster)');
})();

// --- v0.6.23: OWM revival (outside temperature + wind protection live again) ---
// Live-verified 16 Dec: the openweathermap in node (5bb48226c0d0aa58) had NO
// trigger at all (no inject, no link-in, no schedule), so outside temperature
// and wind have silently been dead: the whole chain OWM -> 1a48aedc1dea6edb ->
// Link out Temp -> WP Input Outside_Temperature socket -> Sensor1 -> Value
// mapping (WAR) -> "sensor - outside temperature" on WP Control (Ed's WAR
// regulation) existed but never received a message, and Sunscreen.Wind_PV
// (read by all four Somfy screen functions) was never written. v0.6.23 gives
// the OWM node a trigger: inject f82d303f63848922 (every 900 s + once ~30 s
// after boot) and corrects the city to Zoetermeer. Sunrise/sunset stays
// independent of OWM since v0.6.22 (local NOAA calc).
(function v0623() {
  const NEWID = 'f82d303f63848922';
  const inj = byId.get(NEWID);
  check(!!inj && inj.type === 'inject', 'v0.6.23: OWM trigger inject node missing');
  check(inj && inj.repeat === '900', 'v0.6.23: inject must fire every 900 s');
  check(inj && inj.once === true && String(inj.onceDelay) === '30', 'v0.6.23: inject must fire once ~30 s after boot');
  check(inj && JSON.stringify(inj.wires) === JSON.stringify([['5bb48226c0d0aa58']]), 'v0.6.23: inject must feed the OWM node');
  check(inj && inj.g === '3e2aec1e567395b5' && inj.x === 170 && inj.y === 140,
    'v0.6.23: inject sits in the Weerinformatie group above the OWM node');
  const grp = byId.get('3e2aec1e567395b5');
  check(grp && grp.nodes.indexOf(NEWID) !== -1, 'v0.6.23: inject in the Weerinformatie group membership list');

  const owm = byId.get('5bb48226c0d0aa58');
  check(owm && owm.type === 'openweathermap in' && owm.wtype === 'current', 'v0.6.23: OWM node type/wtype unchanged');
  check(owm && owm.city === 'Zoetermeer' && owm.country === 'NL', 'v0.6.23: OWM city must be Zoetermeer (Michael lives there, not Benthuizen)');
  check(owm && JSON.stringify(owm.wires) === JSON.stringify([['1a48aedc1dea6edb']]), 'v0.6.23: OWM output wiring unchanged (wind/temp writer)');

  // regression guards: the v0.6.22 sun-times fix must be untouched by the revival
  const sun = byId.get('d7a536261028922f');
  check(sun && sun.crontab === '00 03 * * *' && JSON.stringify(sun.wires) === JSON.stringify([['656772f9309ef7ea']]),
    'v0.6.23: sun-times inject (v0.6.22) untouched');
  const wt = byId.get('1a48aedc1dea6edb');
  check(wt && wt.func && wt.func.indexOf('Sunscreen.Wind_PV') !== -1 && wt.func.indexOf('Climate.Outside_tempc') !== -1,
    'v0.6.23: wind/temp writer unchanged (writes Wind_PV + Outside_tempc)');
  const linkT = byId.get('0750629ff55b363f');
  check(linkT && linkT.type === 'link out' && (linkT.links || []).indexOf('7559389970f919c5') !== -1,
    'v0.6.23: Link out Temp must still target the WP Input Outside_Temperature socket');
// v0.6.24: NOAA-writer day-fix (ceil -> round). jdNoon is already the exact
// integer JD of today 12:00 UTC, so Math.ceil(jdNoon - 2451545.0 + 0.0008)
// always returned n + 1: the writer stored TOMORROW's sun times and the Licht
// Custom dimmer logic (function 21) stayed in the night branch all day
// (live-proven 16 dec 2026: brightness 23/255 = night level 9 at 14:15).
(function () {
  const w24 = byId.get('656772f9309ef7ea');
  const f24 = (w24 || {}).func || '';
  check(f24.indexOf('Math.ceil(jdNoon') === -1,
    'v0.6.24: writer must not ceil the already-integer noon JD');
  check(f24.indexOf('Math.round(jdNoon - 2451545.0)') !== -1,
    'v0.6.24: writer must round the noon JD to the current day');
})();

// v0.6.25: writer plausibility gate (runtime hardening). The stored pair must
// land on the SAME local calendar day as the reference moment and sunset must
// follow sunrise; otherwise the write is refused (node.warn + SKIPPED
// summary) and the PREVIOUS globals survive, so the dimmer falls back to the
// last known day. Behavior pins: a legit write still overwrites pre-seeded
// sentinels, and the historical ceil bug (re-injected in-memory as a deliberate
// regression) is now blocked by the gate at runtime.
(function () {
  const w25 = byId.get('656772f9309ef7ea');
  const f25 = (w25 || {}).func || '';
  check(f25.indexOf('v0.6.25: plausibility gate') !== -1,
    'v0.6.25: writer must carry the plausibility gate');
  const file25 = {};
  const gMock25 = { get: (k, s) => file25[k], set: (k, v, s) => { file25[k] = v; } };
  const sentinelRise = new Date(1000000000000);
  const sentinelSet = new Date(1000000300000);
  const noon25 = 1797418800000; // 2026-12-16 12:00 UTC
  const fn25 = new Function('global', 'node', 'msg', f25 + '\n');
  file25.Sunrise = sentinelRise; file25.Sunset = sentinelSet;
  const r25 = fn25(gMock25, { warn: () => { throw new Error('unexpected node.warn on a valid write'); } }, { payload: noon25 });
  check(r25 && Math.abs(file25.Sunrise.getTime() - 1797407084957) < 120000 && Math.abs(file25.Sunset.getTime() - 1797435026033) < 120000,
    'v0.6.25: gate must not block a legitimate same-day write');
  check(r25 && typeof r25.payload === 'string' && r25.payload.indexOf('Sunrise: ') === 0,
    'v0.6.25: valid write still returns the readable summary');
  check(f25.indexOf('Math.round(jdNoon - 2451545.0)') !== -1,
    'v0.6.25: ceil reinjection anchor missing (writer changed since v0.6.24?)');
  const fBug = f25.replace('Math.round(jdNoon - 2451545.0)', 'Math.ceil(jdNoon - 2451545.0 + 0.0008)');
  check(fBug !== f25,
    'v0.6.25: ceil reinjection must actually change the func');
  file25.Sunrise = sentinelRise; file25.Sunset = sentinelSet;
  const warns25 = [];
  const fnBug = new Function('global', 'node', 'msg', fBug + '\n');
  const rBug = fnBug(gMock25, { warn: (m) => { warns25.push(m); } }, { payload: noon25 });
  check(file25.Sunrise === sentinelRise && file25.Sunset === sentinelSet,
    'v0.6.25: gate must BLOCK the off-day (ceil-bug) write and keep the previous globals');
  check(warns25.length === 1 && String(warns25[0]).indexOf('implausible') !== -1,
    'v0.6.25: rejection must warn exactly once (implausible)');
  check(rBug && typeof rBug.payload === 'string' && rBug.payload.indexOf('SKIPPED') !== -1,
    'v0.6.25: rejection summary must say the write was skipped');
})();

// v0.6.28: the delta-only controller replaces the piek/drempel/vloer regime.
// Structure pins: the 5-minute tick inject (so the cap and the re-arm evaluate
// without waiting for a sensor change), the 60-minute cap, the 90-minute
// sensor window, and the re-arm margin START - 2 (no cycling at the hover).
check(sturingN && sturingN.func.indexOf('var MAX_MINUTEN = 60;') !== -1,
  'v0.6.28: Sturing must define the 60-minute run cap');
check(sturingN && sturingN.func.indexOf('var MAX_LEEFTIJD = 90 * 60 * 1000;') !== -1,
  'v0.6.28: Sturing must keep the 90-min sensor freshness window');
check(sturingN && sturingN.func.indexOf('delta < START - 2') !== -1,
  'v0.6.28: the re-arm must dip below trigger - 2 (8 at trigger 10, no cycling at the hover)');
check(sturingN && sturingN.func.indexOf('var STOP = START / 2;') !== -1,
  'v0.6.28: the stop line must be half the trigger');
(function v0628tick() {
  const inj = byId.get('vent_tick_5min');
  check(!!inj && inj.type === 'inject', 'v0.6.28: the 5-minute Sturing tick inject must exist');
  check(!!inj && inj.repeat === '300' && inj.once === true,
    'v0.6.28: the tick must repeat every 300 s and fire once at boot');
  check(!!inj && (inj.wires[0] || []).indexOf('9a43413efc876ad0') !== -1,
    'v0.6.28: the tick must feed the Sturing func');
  check(!!inj && inj.props && inj.props[0] && inj.props[0].vt === 'date',
    'v0.6.28: the tick payload must be a date (never a cmd string)');
})();

// v0.6.27 heritage (stamps) + v0.6.28 delta sensor gating and the measured
// 25 Dec shower-cluster replay (deltas recorded via the HA recorder; they
// include the old machine suppressing the first shower, so the unsuppressed
// re-arm margin is ~1 point thinner than pinned here).
(function v0628sensors() {
  const badCh = byId.get('17900b825d9a34b1');
  const woonCh = byId.get('ee76dc428d7e1579');
  const stamp = JSON.stringify({ t: 'set', p: '#:(file)::Climate.Bathroom.Humidity_ts', pt: 'global', to: '$millis()', tot: 'jsonata' });
  const stampW = JSON.stringify({ t: 'set', p: '#:(file)::Climate.Livingroom.Humidity_ts', pt: 'global', to: '$millis()', tot: 'jsonata' });
  check(!!badCh && badCh.type === 'change' && badCh.rules.length === 2 &&
        JSON.stringify(badCh.rules[0]) === JSON.stringify({ t: 'set', p: '#:(file)::Climate.Bathroom.Humidity', pt: 'global', to: 'payload.rh', tot: 'msg' }) &&
        JSON.stringify(badCh.rules[1]) === stamp,
    'v0.6.27: the badkamer change node must keep the humidity rule and add the _ts stamp');
  check(!!woonCh && woonCh.type === 'change' && woonCh.rules.length === 2 &&
        JSON.stringify(woonCh.rules[1]) === stampW,
    'v0.6.27: the woonkamer change node must carry the _ts stamp too');
  check(sturingN && sturingN.func.indexOf("Reden = 'sensor'") !== -1,
    'v0.6.28: a stale/zero sensor must surface as Reden sensor');
  check(sturingN && sturingN.func.indexOf('geldig(BadkamerHum') !== -1 &&
        sturingN.func.indexOf('geldig(WoonkamerHum') !== -1,
    'v0.6.28: BOTH sensors must gate the machine (the delta is only as good as its weakest sensor)');

  const node = byId.get('9a43413efc876ad0');
  if (!node) return;
  let fn;
  try { fn = new Function('global', 'msg', node.func + '\n'); }
  catch (e) { check(false, 'Sturing does not parse (v0.6.28 sim): ' + e.message); return; }
  const store = {};
  const g = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
  store['Climate.Humidity.Delta'] = 10;
  store['Climate.Livingroom.Humidity'] = 55;
  const realNow = Date.now;
  let t = 1797400000000;
  Date.now = () => t;
  const MIN = 60 * 1000;
  const fresh = () => { store['Climate.Bathroom.Humidity_ts'] = t - 5 * MIN; store['Climate.Livingroom.Humidity_ts'] = t - 5 * MIN; };
  const run = (bad, woon, staleBad, staleWoon) => {
    fresh();
    store['Climate.Bathroom.Humidity'] = bad;
    if (staleBad) store['Climate.Bathroom.Humidity_ts'] = t - staleBad * MIN;
    if (staleWoon) store['Climate.Livingroom.Humidity_ts'] = t - staleWoon * MIN;
    if (woon !== undefined) store['Climate.Livingroom.Humidity'] = woon;
    const out = fn(g, {});
    const red = /Reden: ([\w-]+)/.exec(String(out[0].payload));
    return { vent: out[1].payload, reden: red ? red[1] : null };
  };
  try {
    // E1 a frozen badkamer blocks a start
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    fresh();
    let r = run(67, 55, 120);   // badkamer frozen 2 h

    check(r.vent === false && r.reden === 'sensor', 'E1 a frozen badkamer must block the start (sensor)');
    // E2 a frozen woonkamer blocks too (both sensors are load-bearing now)
    fresh();
    r = run(67, 55, 0, 120);   // woonkamer frozen 2 h

    check(r.vent === false && r.reden === 'sensor', 'E2 a frozen woonkamer must block the start too (sensor)');
    // E3 a sensor dying mid-run stops the run
    fresh();
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    t += 10 * MIN; r = run(67, 55);
    check(r.vent === true && r.reden === 'douche', 'E3a a valid shower must start the run');
    t += 30 * MIN;
    r = run(64, 55, 95);   // battery dies mid-run

    check(r.vent === false && r.reden === 'sensor', 'E3b a mid-run sensor death must stop the run (sensor)');
    check(store['Climate.Ventilation.Auto'].aan === false, 'E3c the sensor stop must clear aan');
    // E4 a zero reading is a dead sensor, not a delta
    fresh();
    r = run(0, 55);
    check(r.vent === false && r.reden === 'sensor', 'E4 a zero humidity must read as a dead sensor (sensor)');
    // E5 legacy: no stamps at all = valid (the ride has no start gap)
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    fresh();
    store['Climate.Bathroom.Humidity'] = 67;
    delete store['Climate.Bathroom.Humidity_ts'];
    delete store['Climate.Livingroom.Humidity_ts'];
    const outL = fn(g, {});
    const redL = /Reden: ([\w-]+)/.exec(String(outL[0].payload));
    r = { vent: outL[1].payload, reden: redL ? redL[1] : null };
    check(r.vent === true && r.reden === 'douche', 'E5 a legacy state without _ts stamps must stay valid (no start gap after the ride)');
    // E6 the state must be exactly {aan, sinds, scherp}
    const keys = Object.keys(store['Climate.Ventilation.Auto']).sort().join(',');
    check(keys === 'aan,scherp,sinds', 'E6 the state must be exactly {aan, sinds, scherp} (got ' + keys + ')');
    // E7 an inherited pre-ride run self-stops at the first tick (migration safety)
    fresh();
    store['Climate.Ventilation.Auto'] = { aan: true, sinds: t - 3 * 60 * MIN, log: [], pauseTot: 0, vloer: 61.6 };
    r = run(66, 59);
    check(r.vent === false && r.reden === 'maxtijd', 'E7 an inherited run with an old sinds must self-stop at the first tick (maxtijd)');
    // E8 the Dec 25 shower-cluster replay: measured Shelly pairs, 11:57 = t0.
    // Old regime: machine started 11:57 and ran 7 h straight. Delta regime:
    // no start until the shower crosses, cap-stop, re-arm during the dip,
    // second shower re-triggered, capped again, quiet evening.
    store['Climate.Ventilation.Auto'] = { aan: false, sinds: 0, scherp: true };
    const pts = [
      [0, 7.6], [6, 8.7], [13, 9.8], [20, 9.8],
      [27, 11.0], [34, 12.0], [48, 10.0], [56, 9.9],
      [70, 8.9], [86, 7.8], [88, 7.8],
      [123, 6.8], [161, 7.8], [166, 11.3],
      [171, 13.4], [177, 15.7], [197, 14.6],
      [207, 12.5], [217, 11.5], [230, 9.4],
      [249, 8.4], [275, 8.4], [286, 6.9],
      [323, 5.8], [376, 4.8], [406, 4.5],
    ];
    const events = [];
    for (const [m, d] of pts) {
      t = 1797400000000 + m * MIN;
      r = run(50 + d, 50);
      if (r.vent === true) events.push(m + ':on:' + r.reden);
      else if (r.reden === 'maxtijd') events.push(m + ':maxtijd');
    }
    const starts = events.filter(e => e.endsWith(':on:douche')).map(e => parseInt(e));
    const caps = events.filter(e => e.includes(':maxtijd')).map(e => parseInt(e));
    check(!events.some(e => e.startsWith('0:on')), 'R1 the 11:57 park (delta 7.6, bad 65.6) must NOT start (the old regime did)');
    check(starts.length === 2 && starts[0] === 27,
      'R2 the first shower must start exactly at the delta-11 crossing (12:25; got ' + JSON.stringify(starts) + ')');
    check(caps.length === 2 && caps[0] === 88,
      'R3 the first run must cap at the 60-min tick 13:25 (got ' + JSON.stringify(caps) + ')');
    check(starts[1] === 166,
      'R4 the 14:43 shower must re-trigger after the re-arm dip (the shower-cluster case; got ' + JSON.stringify(starts) + ')');
    check(caps[1] === 230, 'R5 the second run must cap at 15:47 (tick past 60 min)');
    let anyOn = false;
    for (const [m, d] of pts) {
      if (m > 230) { t = 1797400000000 + m * MIN; const rr = run(50 + d, 50); if (rr.vent === true) anyOn = true; }
    }
    check(!anyOn, 'R6 the evening after the second cap must stay off (no third start without a shower)');
  } finally { Date.now = realNow; }
})();


})();


// --- v0.6.29: admin token requests on the Node-RED oauth form + function 34 === ---
// Cross-repo audit finding (26 Dec): clu0042 and clu0070 posted
// {type:'credentials', username, password} to /auth/token. Node-RED's admin
// oauth endpoint requires client_id 'node-red-admin' + grant_type 'password'
// and answers no token otherwise. Latent only (the path fires just with
// adminAuth on and no cached token; live adminAuth is off), but the fix
// makes the Climate pair identical to the four sibling updaters. Also:
// function 34's "if (msg.payload.idx = '71')" was an assignment - always
// truthy, so every domoticz mqtt message passed into debug 203.
(function v0629() {
  check(nodes.every(n => !String(n.func || '').includes("type:'credentials'") &&
                        !String(n.func || '').includes("type: 'credentials'")),
    'v0.6.29: no node may post the legacy {type:credentials} form to /auth/token');
  for (const id of ['clu0042', 'clu0070']) {
    const n = byId.get(id);
    check(!!n && n.func.includes("client_id:'node-red-admin'") || !!(n && n.func.includes("client_id: 'node-red-admin'")),
      'v0.6.29: ' + id + ' must send client_id node-red-admin');
    check(!!n && (n.func.includes("grant_type:'password'") || n.func.includes("grant_type: 'password'")),
      'v0.6.29: ' + id + ' must send grant_type password');
  }
  // behavior: clu0042 with credentials set and no cached token -> exact oauth body
  const mem29 = {};
  const flowMock = { get: (k) => mem29[k], set: (k, v) => { mem29[k] = v; } };
  const envMock = { get: (k) => (k === 'CLIMATE_ADMIN_USER' ? 'user' : (k === 'CLIMATE_ADMIN_PASS' ? 'pass' : undefined)) };
  const tabEnv29 = { content: Buffer.from(JSON.stringify(nodes)).toString('base64'), encoding: 'base64' };
  let fn29;
  try { fn29 = new Function('flow', 'env', 'msg', 'Buffer', byId.get('clu0042').func + '\n'); }
  catch (e) { check(false, 'clu0042 does not parse: ' + e.message); }
  if (fn29) {
    let r = fn29(flowMock, envMock, { statusCode: 200, payload: tabEnv29, expected: repoVersion }, Buffer);
    check(Array.isArray(r) && r[0] && String(r[0].url).endsWith('/auth/token') &&
          r[0].payload === JSON.stringify({ client_id: 'node-red-admin', grant_type: 'password', username: 'user', password: 'pass' }),
      'v0.6.29 sim: clu0042 with credentials must POST exactly the client_id/grant_type oauth body');
    // with a cached token: Bearer on the GET /flows, no token request
    mem29.CLU_token = 'tok123';
    r = fn29(flowMock, envMock, { statusCode: 200, payload: tabEnv29, expected: repoVersion }, Buffer);
    check(Array.isArray(r) && r[0] === null && r[1] && String(r[1].url).endsWith('/flows') &&
          (r[1].headers || {})['Authorization'] === 'Bearer tok123',
      'v0.6.29 sim: clu0042 with a cached token must GET /flows with the Bearer header');
  }
  // function 34: strict equality, only idx 71 passes
  const f34 = byId.get('004c110f4c464c0e');
  check(!!f34 && f34.func.includes("msg.payload.idx === '71'") && !f34.func.includes("msg.payload.idx = '71'"),
    'v0.6.29: function 34 must compare idx with === (the assignment passed every message)');
  if (f34) {
    const f34fn = new Function('msg', f34.func);
    check(f34fn({ payload: { idx: '71', val: 21 } }) !== undefined,
      'v0.6.29 sim: function 34 must pass idx 71');
    check(f34fn({ payload: { idx: '70', val: 19 } }) === undefined,
      'v0.6.29 sim: function 34 must drop idx 70 (pre-v0.6.29 the assignment passed it)');
  }
  // bootstrap mirrors the fixed funcs (the generic subset check enforces the
  // full node equality; this pin names the contract for the failure message)
  const bootNodes29 = JSON.parse(fs.readFileSync(path.join(root, 'clu-bootstrap.json'), 'utf8'));
  for (const id of ['clu0042', 'clu0070']) {
    const b = bootNodes29.find(n => n.id === id);
    check(!!b && b.func === byId.get(id).func,
      'v0.6.29: bootstrap ' + id + ' must mirror the fixed tab func exactly');
  }
})();

console.log(`${CFG.harnessName}: pass=${pass} fail=${fail}`);
for (const f of failures) console.log(`  FAIL: ${f}`);
process.exit(fail === 0 ? 0 : 1);
