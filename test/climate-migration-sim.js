'use strict';
/* Migration-path simulation: exactly what happens on the live instance.
 * - local flows = old flow (repo tab minus clu nodes, every placeholder filled
 *   with a stand-in REAL_ value) + the 25 bootstrap nodes imported from
 *   clu-bootstrap.json (nothing removed, nothing else touched)
 * - press the Flow manager Climate [Update] row button -> the REAL distributed
 *   brain (clu0010 -> clu0012 version gate -> clu0040 -> clu0042 envelope decode
 *   + gate -> clu0046 -> clu0052 -> clu0048) runs all phases
 * - asserts: carry-over fills all placeholder fields, the merged deploy keeps
 *   the instance values (incl. the WTW state topic), the toast reports what
 *   the real toast will report, the catch path toasts instead of stalling,
 *   and rollback re-deploys the pre-update state.
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const tab = JSON.parse(fs.readFileSync(path.join(root, 'climate-tab.json'), 'utf8'));
const boot = JSON.parse(fs.readFileSync(path.join(root, 'clu-bootstrap.json'), 'utf8'));
const repoVersion = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).version;
const byId = Object.fromEntries(tab.map(n => [n.id, n]));

let pass = 0, fail = 0; const failures = [];
const check = (c, m) => { if (c) pass++; else { fail++; failures.push(m); } };

const PH = /\$\{[^}]*\}/;
const SKIP = { func: 1, info: 1, template: 1 };
const countPh = (o) => Object.keys(o).reduce((a, k) => {
  if (SKIP[k] || k === 'wires') return a;
  const v = o[k];
  if (typeof v === 'string' && PH.test(v)) return a + 1;
  if (v && typeof v === 'object') return a + countPh(v);
  return a;
}, 0);
const repoPhCount = tab.reduce((a, n) => a + countPh(n), 0);

// live old flow: repo tab minus updater set, placeholders filled with REAL_<name>
// (v0.5.2: the swept sensor topics use the REAL device ids, so the sim proves
// the actual first-update toast count and byte-identical topic carry-over)
const REAL_VALUES = {
  SHELLY_HT_BADKAMER: 'shellyplusht-badkamer',
  SHELLY_HT_SLAAPKAMER: 'shellyplusht-slaapkamer',
  SHELLY_HT_GYM: 'shellyplusht-gym',
  SHELLY_HT_2EVERDIEPING: 'shellyplusht-2everdieping',
  SHELLY_HT_KINDERKAMER: 'shellyplusht-kinderkamer',
  SHELLY_WD_WOONKAMER: 'ShellyWallDisplayx2i-Woonkamer',
  DOMOTICZ_DEVICE_STROOM: 'Stroom',
};
const live = tab.filter(n => !(n.id || '').startsWith('clu'))
  .map(n => { const c = JSON.parse(JSON.stringify(n));
    (function fill(o) { for (const k of Object.keys(o)) { const v = o[k];
      if (typeof v === 'string' && PH.test(v)) o[k] = v.replace(/\$\{([^}]*)\}/g, (mm, nn) => REAL_VALUES[nn] || 'REAL_' + nn);
      else if (v && typeof v === 'object') fill(v); } })(c); return c; });
const instance = live.concat(JSON.parse(JSON.stringify(boot)));

// run a clu function node with mocked flow context
const flowStore = {};
const flowMock = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
const envMock = { get: () => undefined };
const run = (id, msg) => {
  const fn = new Function('flow', 'env', 'msg', 'Buffer', byId[id].func + '\n');
  return fn(flowMock, envMock, msg, Buffer);
};

// 1. boot inject (clu0002 fires at startup with the local version)
flowMock.set('CLU_localVersion', repoVersion);
let r = run('clu0013', { payload: repoVersion });
check(flowStore.CLU_repo === 'MikeyMan83/NR-Climate', 'boot: CLU_repo set');
check(flowStore.CLU_adminBase === 'http://127.0.0.1:1880', 'boot: loopback admin base default');
check(String(r[0].payload).includes(repoVersion), 'boot status must show the installed version (v0.6.1 boot restore)');
check(String((r[1] || {}).payload) === 'Running climate version ' + repoVersion + '.', 'boot must feed the Version widget (v0.6.2)');

// 2. press the FM Climate [Update] row button (v0.6.19: dashboard buttons retired): v0.6.1 routes the update through the version check first
r = run('clu0010', { topic: 'update' });
check(r && r.url.includes('api.github.com/repos/MikeyMan83/NR-Climate/contents/version.json'),
  'update press must fetch version.json via the GitHub API first');
r = run('clu0012', { topic: 'update', statusCode: 200,
  payload: { content: Buffer.from(JSON.stringify({ version: repoVersion })).toString('base64'), encoding: 'base64' } });
check(Array.isArray(r) && r[1] && r[1].expected === repoVersion,
  'the version gate must forward the expected version to the download');
r = run('clu0040', r[1]);
check(r && r.url.includes('api.github.com/repos/MikeyMan83/NR-Climate/contents/climate-tab.json') && r.expected === repoVersion,
  'download prep must use the GitHub contents API (base64 envelope, no per-PoP CDN edge)');

// 3. tab downloaded as a base64 envelope (clu0041 ret: obj); clu0042 decodes + gates
r = run('clu0042', { statusCode: 200,
  payload: { content: Buffer.from(JSON.stringify(tab)).toString('base64'), encoding: 'base64' },
  expected: repoVersion });
check(Array.isArray(r) && r[1] && r[1].url.endsWith('/flows'),
  'validation must decode the envelope, pass the version gate and proceed to GET /flows (no adminAuth configured)');
check(r[1].headers && r[1].headers['Accept'] === 'application/json' && r[1].headers['Node-RED-API-Version'] === 'v2',
  'GET /flows must request JSON (v0.6.5: same Accept header as the somfyupd brain)');

// 4. GET /flows returns the live instance flows
r = run('clu0046', { statusCode: 200, payload: JSON.parse(JSON.stringify(instance)) });
check(Array.isArray(r) && r[0] && r[0].url.endsWith('/nodes'), 'merge should proceed to GET /nodes');
check(r[0].headers && r[0].headers['Accept'] === 'application/json' && r[0].headers['Node-RED-API-Version'] === 'v2',
  'GET /nodes must request JSON (v0.6.5: without Accept the editor API answers HTML and the palette pre-flight refuses)');
const stats = flowStore.CLU_stats || {};
check(stats.carried === repoPhCount, `carried ${stats.carried} != ${repoPhCount} placeholder fields`);
check(stats.unfilled.length === 0, `unexpected unfilled: ${JSON.stringify(stats.unfilled)}`);
check(stats.added === 0 && stats.updated === tab.length,
  `bootstrap replace: added(${stats.added})/updated(${stats.updated}) must be 0/${tab.length} (all tab nodes exist locally after the bootstrap import)`);
const merged = (flowStore.CLU_merged || {}).flows || [];
check(merged.length === instance.length, `merged ${merged.length} != ${instance.length} nodes`);
const mwtw = merged.find(n => n.id === 'a51fd090f7fd4828');
check(mwtw && /REAL_ZW_NODE_UTILITY/.test(mwtw.topic) && !mwtw.topic.includes('${'),
  'WTW state topic must carry the instance value, not the placeholder');
const mInflux = merged.find(n => n.name === 'Direct to Influx');
check(mInflux && /REAL_INFLUXDB_HOST/.test(mInflux.url || ''), 'Influx url must carry the instance value');
// v0.5.2 sweep: the real sensor topics survive byte-identically (v0.6.9:
// the Wall Display placeholder is merged; the live humidity value (x2i
// spelling, fixed live 10 Dec) carries into the merged placeholder)
const SWEEP_KEEP = {
  '0fea65c5eb2f81b4': 'shellies/shellyplusht-badkamer/status/temperature:0',
  'be95e62d3b512ecc': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/humidity:0',
  '2ea7d0b5ec0b9dfe': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/temperature:0',
  '6083b042d1bf2092': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/thermostat:0',
  '75764cbd8030347a': 'domoticz/out/Stroom',
};
for (const [id, lit] of Object.entries(SWEEP_KEEP)) {
  const n = merged.find(x => x.id === id);
  check(n && n.topic === lit, `swept topic ${id} must stay "${lit}", got "${n && n.topic}"`);
}
check(flowStore.CLU_previous && flowStore.CLU_previous.flows !== flowStore.CLU_merged.flows,
  'rollback snapshot must not alias the merged flows');

// 5. palette pre-flight (fixture built from exactly the tab's own types)
const tabTypes = [...new Set(tab.map(n => n.type).filter(t => t && t !== 'tab'))];
r = run('clu0052', { statusCode: 200, payload: [{ types: tabTypes }] });
check(Array.isArray(r) && r[0] && r[0].method === 'POST', 'palette OK should produce the deploy POST');
check(flowStore.CLU_lastUpdate && String(flowStore.CLU_lastUpdate.text).indexOf('Deploying ' + repoVersion) === 0,
  'palette OK must write the Deploying marker BEFORE the POST (v0.6.7 boot self-heal)');
let deployed = null; try { deployed = JSON.parse(r[0].payload); } catch (e) {}
check(deployed && Array.isArray(deployed.flows) && deployed.flows.length === instance.length,
  'deploy body must be the merged flow array');

// 5b. boot self-heal (v0.6.7): the deploy restarts the flows before clu0048
// can write the outcome, so the next boot reconstructs it from the marker.
r = run('clu0013', { payload: repoVersion });
check(String(r[0].payload).indexOf('verified at boot') !== -1 &&
      String(flowStore.CLU_lastUpdate.text).indexOf('Update deployed') === 0,
  'boot must heal a Deploying marker matching the running version (v0.6.7)');
flowStore.CLU_lastUpdate = { t: 'x', text: 'Deploying 9.9.9 - flows restart now.' };
r = run('clu0013', { payload: repoVersion });
check(String(r[0].payload).indexOf('did NOT complete') !== -1,
  'boot must flag a Deploying marker whose version never landed (v0.6.7)');
flowStore.CLU_lastUpdate = { t: 'x', text: 'Deploying rollback - flows restart now.' };
r = run('clu0013', { payload: repoVersion });
check(String(r[0].payload).indexOf('Rolled back') !== -1,
  'boot must recognize the rollback marker (v0.6.7)');

// 6. deploy result -> toast
r = run('clu0048', { statusCode: 200, _stats: stats });
check(r && r[0] && String(r[0].payload).includes(stats.carried + ' local value(s) kept'),
  'success toast must report the carried count');

// 7. catch path: an http failure toasts instead of stalling silently (v0.5.1)
r = run('clu0063', { error: { message: 'connect ETIMEDOUT', source: { id: 'clu0041', name: 'GitHub API: climate-tab.json' } } });
check(r && String(r.payload).includes('Updater HTTP error') && String(r.payload).includes('GitHub API: climate-tab.json'),
  'catch reporter must toast the failed node');
r = run('clu0063', { error: { message: 'connect ECONNRESET', source: { id: 'clu0047', name: 'POST /flows (deploy)' } } });
check(r && String(r.payload).includes('connection dropped') && !String(r.payload).includes('Nothing was deployed'),
  'a dropped deploy POST must be reported as probably-success (flows restart kills the response)');

// 8. rollback re-reads the flows first, then re-deploys the pre-update state (v0.6.2)
r = run('clu0061', {});
check(r && r[1] && r[1].method === 'GET' && r[1]._cluRb === true, 'rollback must first GET /flows for a fresh rev (v0.6.2, bridge pattern)');
r = run('clu0064', { statusCode: 200, payload: { flows: [], rev: 'simrev2' }, _cluRb: true });
check(String((flowStore.CLU_lastUpdate || {}).text).indexOf('Deploying rollback') === 0,
  'the rollback POST must be preceded by the Deploying rollback marker (v0.6.7)');
let rolled = null; try { rolled = JSON.parse(r[0].payload); } catch (e) {}
check(rolled && rolled.rev === 'simrev2' && JSON.stringify(rolled.flows) === JSON.stringify(instance),
  'rollback body must be byte-identical to the pre-update instance flows, with the FRESH rev');

console.log(`climate migration sim: pass=${pass} fail=${fail}`);
for (const f of failures) console.log('  FAIL: ' + f);
process.exit(fail ? 1 : 0);
