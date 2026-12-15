# ClimateNR

Versioned source of the **Climate** (room climate + WTW ventilation) Node-RED flow tab, extracted from a HeishaMoNR-based Node-RED instance (NR 5.0.1, dashboard DB1).

- `climate-tab.json` — complete flow tab `Climate`: 140 nodes = 137 flow/editor nodes + tab node + two ui_groups (`clu0066` Climate update and `clu0068` Update check, both on the shared Somfy dashboard page) (v0.1.0 baseline: 114, byte-verified against the 2026-12-02 export; v0.2.0 genericized; v0.3.0 self-update + OWM consolidation; v0.4.0 updater hardening; v0.5.0 drop-in carry-over + pre-flight/rollback fixes; v0.5.1 catch/reporter + WTW state topic + cache-buster + bootstrap; v0.5.2 Shelly/Domoticz topic sweep; v0.6.0 WTW AUTO state machine (hysteresis, plateau-stop, reason field, v0.6.17 vloer-herstart-gate); v0.6.1 updater hardening (GitHub contents-API download, same-run version gate, 60s http timeouts, persistent update status); v0.6.2 four-repo consistency (fresh-rev rollback, Version widget, Toast naming); v0.6.3 editor-canvas layout (updater band below the original flow, left to right); v0.6.4 labeled "Climate update" group on the Zonneschermen page (blank buttons fixed); v0.6.5 palette pre-flight live fix (admin API GETs now request JSON); v0.6.6 dashboard re-layout follow-up to NR-Somfy v0.7.14 (update group to order 7, sized texts/chart, spacers dropped); v0.6.7 responsive revert (texts back to width 0, deterministic Current State orders) + deploy-restart status self-heal (Deploying marker before the POST, boot verdict in clu0013); v0.6.8 WTW winter tuning (MIN_DAAL 0.3 -> 1.0 %/h) + compact Ventilatie line; v0.6.9 MIN_DAAL dashboard setting + Daal reporting (raw payload, Ventilatie line, Status JSON) + merged Wall Display placeholder; v0.6.10/v0.6.11 one shared page-wide check button; v0.6.12-v0.6.15 temporary Flow manager kit delivery rounds (superseded); v0.6.16 pure revert: all fm.* nodes removed again, the manager ships from its own repo (NR-FlowManager) — see [CHANGELOG.md](CHANGELOG.md)).
- `version.json` — tab version (semver); bumped on every change, recorded in [CHANGELOG.md](CHANGELOG.md). Same protocol as HeishamonNR-update-tab.
- `test/harness.js` — structural test harness; run `node test/harness.js` (currently 416/416 pass, incl. updater fixtures).

## Contents (what the tab does)

- Room sensors: 5x Shelly H&T (badkamer, slaapkamer, gym, 2e verdieping, kinderkamer) + Shelly Wall Display x2i (woonkamer) via MQTT; per-room temperature/humidity stored as `Climate.<Room>.Temperature/Humidity` globals.
- Weather: OpenWeatherMap (wind, sunrise/sunset, outside conditions).
- WTW ventilation control (`Sturing ventilatie`): humidity-delta driven (woonkamer vs badkamer), manual override via bathroom Z-Wave 4-button scenes and `home/ventilatie/override` MQTT, one-hour timer; commands to Z-Wave WTW endpoints. Since v0.6.0 the AUTO side is a state machine: on at badkamer >= 65 (delta gate bypassed) or 60-65 with the delta gate, off at <= 55 (hysteresis) or after 45 min without meaningful decay (< MIN_DAAL %/hr plateau; 1.0 %/hr winter default since v0.6.8, a dashboard setting since v0.6.9: the `MIN_DAAL` widget on the Somfy tab writes `Climate.Ventilation.MIN_DAAL`) followed by a 45 min AUTO pause; run state lives in the global file store and `Status JSON` publishes additive `reden` and `daal` fields (`daal` = the current decay rate %/hr, null when unknown; v0.6.9 — the raw payload and the compact Ventilatie line carry `Daal` too).
- Power: Domoticz P1 consumption/production (`domoticz/out/Stroom`) — move candidate, see backlog.
- Influx egress ("Direct to Influx").

## HEAT-PUMP CRITICAL

This tab feeds the HeishaMoNR flow via 6 link outs into tab [WP Input]. Notably `Woonkamer Shelly HT Temp` (`bb68181089803dca`) drives the heat-pump RTC room-temperature input (`Domoticz_2_Room_Zone1_Temperature`). A broken deploy of this tab directly degrades heat-pump room control. The harness asserts these link contracts before every release.

## External dependencies (must exist on the target instance; local configs always win)

- MQTT broker config id `92e5b2c.00a8b5`.
- Dashboard ui_groups owned by SomfyNR: `11b8876a7b7e5539` (Input), `cdd6bc3a70d5012e` (Current State), `85e909c93386b7a6` (Chart), `a2e65bc36447190d` (Control). This tab's widgets (Windsnelheid chart/text, DeltaHum text, Humidity chart, 2 spacers) render on the shared `Zonneschermen` page.
- Link out targets in [WP Input] (HeishaMoNR package): `9d14f9dbabd85620` (Domoticz_6_Consumption), `25b5c6c2e35987ca` (Domoticz_5_Production), `865f73de46d93700` (Domoticz_4_Room_Humidity), `258b2cfa45727e1d` (Domoticz_3_Room_Temperature), `73bf30cdf65e98ac`, `7559389970f919c5` (Domoticz_2_Room_Zone1_Temperature consumers).
- Link out Wind (`f0556cd2fb75c2e1`), consumed by SomfyNR link in `c23caaad5005c3ce`. Its exported `.links` array is empty (asymmetric export): runtime wiring is the union of both link arrays and the editor heals the out side on import.

## Global context

Writes `Climate.*` (room temperatures/humidities, Ventilation.*, Outside, Humidity.Delta defaults). Consumers: SomfyNR (sunscreen logic reads `Climate.<Room>.Temperature`), WP Input via the link outs above.

## Deploy-time configuration

Since v0.2.0 the tab is genericized: house-specific values are placeholders, not literals. All node ids, wires and link contracts are unchanged (id-stable), so merging into the running flow by node id keeps every contract intact — but the placeholder values must be filled in at deploy time:

- `${INFLUXDB_TOKEN}` — InfluxDB write token (`Send Test Data` inject node headers).
- `${INFLUXDB_HOST}` / `${INFLUXDB_ORG}` / `${INFLUXDB_BUCKET}` — `Direct to Influx` http request URL. (The core http request node also honors `msg.url`/`msg.headers` overrides if you prefer setting them from `env` in a preceding node.)
- `${ZW_NODE_BATHROOM}` / `${ZW_DEVICE_BATHROOM_BUTTONS}` — Z-Wave bathroom 4-button scene topics.
- `${ZW_NODE_UTILITY}` / `${ZW_DEVICE_WTW}` — Z-Wave WTW switch topics (command topics and, since v0.5.1, the state-feedback topic).
- `${SHELLY_HT_BADKAMER}` / `${SHELLY_HT_SLAAPKAMER}` / `${SHELLY_HT_GYM}` / `${SHELLY_HT_2EVERDIEPING}` / `${SHELLY_HT_KINDERKAMER}` — Shelly Plus H&T device ids in the `shellies/<device>/status/...` topics (since v0.5.2).
- `${SHELLY_WD_WOONKAMER}` — Shelly Wall Display (X2i) device id, shared by the temperature, thermostat and humidity topics. Since v0.6.9 ONE placeholder (the v0.5.2-era `${SHELLY_WD_WOONKAMER_HUM}` is retired): the x2i hostname is verified as the same device for all three topics, and the live humidity topic already runs the x2i spelling (fixed live 10 Dec). Carry-over is field-based, so an instance's current topic value is preserved byte-identically on update.
- `${DOMOTICZ_DEVICE_STROOM}` — Domoticz device name in the `domoticz/out/<device>` P1 Stroom topic (since v0.5.2). `domoticz/in` stays literal: the standard house-independent Domoticz command topic.
- `CLIMATE_ADMIN_BASE` (env, optional) — Admin API base for the self-updater; defaults to `http://127.0.0.1:1880`.
- `CLIMATE_ADMIN_USER` / `CLIMATE_ADMIN_PASS` (env, optional) — adminAuth credentials for the self-updater; token kept in memory store only.

Never commit real values back into this repo; keep them in the instance (environment variables, credentials, or a non-committed config file).

## Import / merge model

This repo is the versioned source of the tab; merge into the running flow by node id. Node ids are unchanged from the source instance, so link in/out contracts with WP Input and SomfyNR keep working.

## Self-update from GitHub (since v0.3.0)

The tab updates itself from this repo, modeled on the HeishamonNR-update-tab pattern (in-flow Admin API, no scripts/SSH). Buttons on the shared `Zonwering & Klimaat` dashboard page:

- **Check for updates** — since v0.6.10 the ONE shared check button for the whole page (WP update-tab pattern): a single check button (width 6, visually aligned with the update groups; v0.6.11) in a full-width "Update check" group above the two update groups, wired to BOTH updaters. It fetches `version.json` via the GitHub API and compares with the installed version (boot inject `clu0002` carries the local version; bump it with every release, the harness cross-checks it against `version.json`); its message satisfies both entry contracts (`somfyupd.brain` reads `msg.payload`, the Climate chain reads `msg.topic`), so one press reports into each updater's own **Update status** text. With NR-Somfy v0.7.19+ the Somfy check button is gone, leaving exactly one.
- **Update from GitHub** — first fetches `version.json` in the same run, then downloads `climate-tab.json` via the GitHub contents API (base64 envelope decoded in the updater; single origin, no per-PoP CDN edge — v0.6.1), decodes and validates it (JSON array, unique ids, tab node `4158a6db1a01f479` present, and the tab's own `clu0002` version marker must match the fetched version — stale-file gate), merges into the running flows **by node id** via the Admin API (`GET /flows`, palette pre-flight via `GET /nodes`, atomic `POST /flows` with rev conflict check), reports via toast. v0.4.0 adds a pre-update snapshot (memory store) and a **[Rollback last update]** button that re-deploys it; v0.6.2 makes the rollback re-read `GET /flows` first and POST the snapshot with a fresh rev (bridge pattern — the snapshot's own rev goes stale as soon as anything else deploys, and a stale rev would 409 forever). v0.5.0 makes the merge a true drop-in: **carry-over** keeps every locally-filled value where the repo ships a `${...}` placeholder (code fields `func`/`info`/`template` always come from the repo), the deploy toast reports carried values and any unfilled placeholders, the pre-flight no longer refuses on the editor constructs `tab`/`group` (fixed, see CHANGELOG), and the rollback snapshot is a deep copy instead of an alias of the merged array (fixed, see CHANGELOG). v0.5.1 adds a catch node scoped to the updater's six http nodes with a reporter, so a failed HTTP call during an update (connection refused, timeout, DNS) toasts which node failed instead of stalling silently. v0.6.1 adds 60s timeouts on those six http calls, routes every final outcome to the **Update status** line and persists it in the file store (restored on boot, so the outcome survives the deploy restart), and reports a dropped connection on the deploy POST as probably-success (the flows restart kills the response) instead of "nothing was deployed". Nodes removed from the repo (e.g. `f158f20182dfa7d7` in v0.3.0) must be deleted manually on the instance after merge.

### Bootstrap the self-updater on a live old-flow instance (one-time migration, since v0.5.1)

For an instance still running the old (pre-repo) flow, the migration is **additive — do NOT delete the old tab first**. The repo tab ships `${...}` placeholders, not values; the values that fill them live in the old tab's nodes, and the updater's carry-over merge reads them from there.

1. Download `clu-bootstrap.json` (28 nodes: the updater's buttons, phase functions, http nodes, catch/reporter, toast, boot/version and the "Update check" group). It contains zero house values. Its wires are all internal except one: the shared check button also wires to `somfyupd.brain` (NR-Somfy's updater); on an instance without NR-Somfy that wire dangles harmlessly until SomfyNR's own bootstrap lands.
2. Node-RED menu → Import → select the file → Import. The updater buttons and status text land on the shared `Zonneschermen` dashboard page (its `Control` and `Current State` groups, owned by SomfyNR) — those groups exist on any instance running the old flow, regardless of whether the Somfy pilot already ran. Nothing existing is modified or removed.
3. Deploy. You now have [Check for updates] / [Update from GitHub] / [Rollback last update].
4. Press [Update from GitHub]. The updater downloads the pinned tab, validates it, carries your local values over, checks the palette and deploys atomically. The toast reports how many values were kept (21 placeholder fields at v0.5.2) and any unfilled placeholders.
5. Verify: Shelly temperature/humidity widgets update, the WTW switch responds, and after the merge delete `f158f20182dfa7d7` manually if it still exists (the merge never deletes). Anything off → [Rollback last update] re-deploys the pre-update snapshot.

`node test/climate-migration-sim.js` from this repo simulates this exact path (old filled flow + imported bootstrap → update → deploy → rollback, plus the catch path) against the real updater code.

Security model: repo URL pinned; Admin API base is loopback by default (`CLIMATE_ADMIN_BASE` env override); adminAuth credentials only from `CLIMATE_ADMIN_USER`/`CLIMATE_ADMIN_PASS` env vars; bearer token and downloaded tab live only in the memory context store. Nothing credential-like is committed.

## Backlog

1. Domoticz P1 power (Stroom) — move to its own tab/repo (candidate).
2. Split the shared `Zonneschermen` dashboard page with SomfyNR.
3. The Humidity Delta dashboard input currently lives on the SomfyNR tab (trio documented in its README); move it here in a future release.

## Test

`node test/harness.js` — structural assertions: tab node id/label, unique ids, wires stay in-tab, link contracts (incl. the 6 WP Input feeds), config-id allowlists, no subflow instances, version.json semver. Plus updater fixtures since v0.5.0: `clu0002` local version cross-checked against `version.json`, and the REAL `clu0046` merge (carry-over, snapshot deep-copy), `clu0052` palette pre-flight and `clu0048` result code executed against filled-instance fixtures. Since v0.5.1: catch/reporter wiring and message checks, the WTW state topic placeholderized, the download cache-buster, and `clu-bootstrap.json` subset checks (exact copy of the tab's updater nodes, internally wired, placeholder-free). Since v0.5.2: the Shelly/Domoticz topic sweep (every `shellies/` and `domoticz/out/` mqtt-in topic placeholderized, `domoticz/in` stays literal, distinct Wall Display placeholders for the two live spellings) and a pre-sweep carry-over fixture proving the sweep changes nothing live, 230/230. Since v0.6.0: the WTW AUTO state machine (the real `Sturing ventilatie` func against a file-store mock: cold start, hysteresis, doel, plateau stop, pause, piek, delta gate, MANUAL priority) and the Status JSON `reden` field (backward compatible), 251/251. Since v0.6.1: the GitHub contents-API download, the same-run version gate (update routed through the version check), 60s timeouts, outcome persistence to the file store with boot restore, and the deploy-drop catch message. Since v0.6.2: the two-phase fresh-rev rollback (clu0061 GET prep, the real clu0064 pass-through vs rollback paths, rollback-409 sentence), the Version widget + Toast naming, 318. Since v0.6.3: the editor-canvas layout band (updater cluster below the original flow on the 320x80 grid, strictly forward cluster wires, outputs rightmost), 327/327. Since v0.6.9: the MIN_DAAL dashboard setting (file-store read + 1.0 fallback, W3/W4 setting-driven winter sims), the always-reported Daal payload field (also in MANUAL mode), the Daal segments in the compact Ventilatie line and the Status JSON, and the merged Wall Display placeholder, 397/397. v0.6.16 (pure revert, 140 nodes): 407/407 after re-mirroring `clu-bootstrap.json` (its `clu0002` version marker had stayed at 0.6.11 through the fm-kit rounds).

`node test/climate-migration-sim.js` — simulates the one-time live migration path (old filled flow + imported `clu-bootstrap.json` → [Update from GitHub] → merge → palette → deploy → rollback, plus the catch path) with the REAL updater code and asserts the first-update report (real device ids in the fixture since v0.5.2, byte-identical topic carry-over incl. both Wall Display spellings) and the v0.6.1 version-gate + envelope-decode chain; v0.6.2 runs the real two-phase rollback chain; v0.6.5 asserts the /flows and /nodes requests carry Accept: application/json; v0.6.6 sizing/spacer follow-up; v0.6.7 Deploying-marker + boot self-heal verdicts, 35/35. v0.6.9: the merged Wall Display placeholder carries the live humidity value byte-identically.
