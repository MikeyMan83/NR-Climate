## [0.6.29] - 2026-12-26

### Fixed

- **Admin-tokenrequests op het Node-RED-oauth-formaat (audit-bevinding).** clu0042 (tabvalidatie, prep van de admin GET /flows) en clu0070 (prep boot dead-node sweep) posten `{type:'credentials', username, password}` naar `/auth/token`. Dat is niet het formaat dat Node-RED verwacht: het admin-oauth-endpoint eist `client_id: 'node-red-admin'` + `grant_type: 'password'` en geeft zonder die velden geen token. Latent: het pad vuurt alleen met adminAuth aan én zonder gecached token, en live staat adminAuth uit, dus er is nooit iets misgegaan - maar alle vier de zusterupdaters sturen alléén al het correcte formulier, dus deze twee waren de uitzondering. Gerepareerd in beide functies én in de bootstrap-meevoering: `JSON.stringify({client_id:..., grant_type:..., username, password})`, byte-gelijk aan het Somfy-referentieformulier.
- **function 34 vergelijkt idx met ===.** `if (msg.payload.idx = '71')` is een assignment en altijd truthy: elke domoticz mqtt-boodschap passeerde het filter richting debug 203. Nu een echte vergelijking; alleen idx 71 komt nog door (de node voedt verder niets, dus geen functioneel effect - alleen de debug-stroom was vervuild).

### Verified

- test/harness.js 471 -> 483 checks, alles groen. Nieuwe v0.6.29-sectie: geen node post nog het legacy {type:'credentials'}-formulier; clu0042 + clu0070 sturen client_id + grant_type; de bootstrap-clu0042/clu0070 zijn exacte kopieen van de tab (pin met naam); gedragssims van de ECHTE clu0042 (credentials gezet en geen token: exact de juiste oauth-body op POST /auth/token; token in de memory-store: Bearer-header op de GET /flows en geen tokenrequest) en van function 34 (idx 71 passeert, idx 70 wordt gedaald). test/climate-migration-sim.js ongewijzigd: 35/35 groen.

## [0.6.28] - 2026-12-26

### Changed

- **REGIME CHANGE: de WTW-autosturing is nu een delta-only controller (Claude-ontwerp).** Naar de logicareview-ronde (Claude's review op de v0.6.26/27-oplevering, berecht tegen live HA-recorderdata): de absolute drempels (drempel 60-65 + piek >= 65) startten ook zonder douche (26 dec 04:02: badkamer 65,5 / woonkamer 59 = delta 6,5 zonder enige vochtbron, 3+ uur geparkeerd), en elke guard tegen dat falen voegde state toe. Nieuwe Sturing-func (Claude's `sturing_ventilatie.js` verbatim: secties 1-4 byte-identiek aan de repo-func, alleen de fallback 5 -> 10): start bij scherp gesteld && delta > trigger (`Climate.Humidity.Delta` dashboardwaarde, fallback 10), stop bij delta < helft van de trigger (5) of na 60 minuten, en herstart pas nadat de delta eenmaal onder trigger - 2 is geweest (8 bij trigger 10 — de dode band 8-10 voorkomt flapperen op de hover). Live gemeten 24-26 dec via de recorder: kruip zonder douche piekt op delta 6,5-8,1, douches op 11,0-15,7 — trigger 10 zit in de gap. Slechts 6% van de tijd delta >= 10, 57% in de band 5-10 (de "geen actie" zone).
- **Consequent aanvaard (Claude's bewuste afwegingen, geprikt in de harness):** kleine douches onder delta 10 worden gemist (zet de trigger op 9 als dat gebeurt; dan is de marge boven de 8,1 kruip-piek nog maar 0,9), een zeer natte badkamer krijgt één 60-min run en pas een nieuwe na delta < 8 (verhoog de cap naar 90 als de badkamer te nat blijft), en een vochtig huis zonder douche (damp-house middagen) krijgt geen automatische run meer — de >= 68-backstop is bewust NIET gebouwd. Tuning na de proefweek alléén aan de trigger; regels toevoegen pas bij een gemeten falen dat de trigger niet kan fixen.
- **Sensor-gating strikter en symmetrisch:** beide Shelly's zijn nu load-bearing (delta = zwakste sensor), dus een bevroren (90 min, de 0.6.27 _ts-stempels blijven) of nul-waarde op BADKAMER of WOONKAMER blokkeert nieuwe starts en stopt een lopende run (Reden "sensor"; de gedrosselde node.warn is vervallen — alleen de Status JSON/Reden resteert). Legacy states zonder stempels blijven geldig (geen startgat na de rit); een geërude run met oude sinds stopt zichzelf op de eerste tick (maxtijd), en de state is nu exact `{aan, sinds, scherp}` (log/pauseTot/vloer vallen weg bij de eerste schrijfactie).
- **Nieuw: 5-minuten tick inject (`vent_tick_5min`)**, elk 300 s + bij boot (once, 10 s delay, date-payload dus nooit een cmd-string), gevoed op de Sturing: de 60-min cap en de re-arm evalueren nu ook zonder sensorwijziging (een cap-stop of re-arm zat eerder vast aan toevallige Shelly-rapporten).
- MANUAL/hoog-relais ongewijzigd in gedrag maar nu expliciet in de func geprikt: cmd 'hoog' zet het hoog-venster, 'aan'/'laag' drukken het weg, AUTO stuurt nooit hoog; output 6 blijft het hoog-relais sturen. Statusregel: "Mode | Bad | Woon | Delta | Vent | Hoog | Reden" (Daal-segment vervallen; de formatter en Status JSON verwerken dat zonder breuk, `daal` publiceert null).
- clu0002 boot marker 0.6.27 -> 0.6.28; version.json 0.6.28; clu-bootstrap.json alleen clu0002 mee-ge-bumpd (25 knopen). totalNodes 139 -> 140 / tabNodes 137 -> 138 (de tick-inject). PROEFVERSIE: na de proefweek volgt v0.7.0 met de definitieve fixture-set (incl. trigger-9-replay van de 25-dec-cluster, zoals afgesproken).

### Verified

- test/harness.js 491 -> 471 checks (regime-vervanging: de S/W-family v0.6.0/0.6.8/0.6.17 en P/V-family v0.6.26/0.6.27 fixtures zijn vervangen door de D/E-series van de ECHTE func): D-series state machine (04:02-nacht geen start, dode band 5-10, douche/drogen/doel, 60-min cap exact op de 5-min-tick, re-arm-hysteresis: genegeerde douche zolang ontwapend, re-arm onder 8, hervuur, geen cycling op de 9-hover, MANUAL-prioriteit + hoog-relais via cmd, AUTO nooit hoog, dashboard-trigger 9 gehonoreerd incl. stop < 4,5); E-series sensoren (bevroren badkamer EN woonkamer blokkeren, mid-run sensordood stopt, nul = dood, legacy zonder stempels geldig, exacte state-vorm, geërude run stopt op de eerste tick) + de GEMETEN 25-dec-clusterreplay (11:57 geen start meer, 12:25 start, 13:25 cap, 14:43 herstart na de re-arm-dip, 15:47 cap, stille avond); tick-inject structuurpins (300 s repeat, once, date-payload, naar de Sturing). Alle overige checks (updater, sweep, NOAA-writer, formatter, Status JSON) onaangeroerd groen. Migration-sim 35/35 ongewijzigd.

## [0.6.27] - 2026-12-26

### Changed

- **Vloer-onderuit-reset: een bewezen vloer uit vochtig weer vervalt zodra die weerlegd wordt.** Naar de logicareview-ronde (Claude-review op de v0.6.26-oplevering): `auto.vloer` werd alléén bij plateau-stops geschreven en verliep NOOIT, dus een vloer die in vochtig decemberweer bewezen was (bv. 65 uit een piek-plateau) bleef na een weersomslag legitieme drempel-runs op 62-64 blokkeren totdat er toevallig een nieuw plateau kwam. Nieuwe regel: zolang de machine UIT is en de badkamer DROGER wordt dan vloer - VLOER_MARGE, is de vloer weerlegd (het klimaat is veranderd) en vervalt hij naar 0; dezelfde evaluatie kan dan direct legitiem drempelen. Grens pinned in de harness: de v0.6.17-nachtflap-case (15 dec, badkamer 60,6/60,0 tegen vloer 61,6) blijft GEEN reset geven en houdt de gate vast; mid-run passeren onder de vloer reset nooit (alleen de uit-stand).
- **Sensorvaliditeit: een lege Shelly-batterij is stilte, geen nul - en stilte was onzichtbaar.** De enige nul-check (BadkamerHum || 0) miste het echte faalscenario: een dode sensor bevriest de global op de LAATSTE waarde, waarna de machine urenlang op spoken draaide (of juist nooit startte). De twee humidity change-nodes (badkamer 17900b825d9a34b1, woonkamer ee76dc428d7e1579) stempelen nu `Climate.*.Humidity_ts` (`$millis()` via jsonata) bij ELKE MQTT-report (Shelly HT rapporteert uurlijks + bij wijziging). De Sturing rekent geldigheid uit over een 90-min-venster (uurlijkse report + marge): een bevroren badkamersensor blokkeert NIEUWE AUTO-starts (redenen "sensor" + `node.warn`, max 1x per 30 min gedrosseld), een lopende run stopt vanzelf via het plateau-pad (bevroren waarde = vlak daaltempo), een bevroren woonkamer blokkeert alléén de drempel-tak (piek blijft mogelijk: badkamer-only beslist), en een legacy state zónder stempels geldt als geldig zodat de rit géén startgat heeft. NaN/geldige-waarde-checks zitten in dezelfde geldigheidsberekening.
- clu0002 boot marker 0.6.26 -> 0.6.27; version.json 0.6.26 -> 0.6.27; clu-bootstrap.json alleen clu0002 mee-ge-bumpd (25 knopen). totalNodes 139 / tabNodes 137 ongewijzigd.

### Verified

- test/harness.js 473 -> 491 checks: nieuwe v0.6.27-sectie met 5 structuurpins (change-node-regels byte-exact incl. de nieuwe _ts-stempel, SENSOR_MAX_LEEFTIJD, onderuit-guard, Reden "sensor", woonGeldig-drempel-gate) + 13 gedragsfixtures van de ECHTE func: vloer 65 gereset door 62% + directe drempel in dezelfde evaluatie, de Dec-15-grens (60,6 en 60,0 tegen vloer 61,6) houdt stand, mid-run geen reset, bevroren badkamer (2 u) blokkeert de piek met exact 1 warn, warndrossel 30 min (geen 2e warn, daarna wel), mid-run sensordood stopt alsnog vanzelf via piek-plateau, bevroren woonkamer blokkeert alleen drempel (piek blijft), legacy zónder stempels blijft geldig. Alle 473 bestaande checks onaangeroerd groen; de bestaande sims draaien impliciet op de legacy-geldigheid. Migration-sim 35/35 ongewijzigd.

## [0.6.26] - 2026-12-26

### Changed

- **Piek-waker: een geparkeerde piek-run (>= 65) zonder vooruitgang is bewezen zinloos en stopt nu vanzelf.** Live-bevinding 26 dec (07:11): in verzadigd decemberweer (buitens 10,1 °C / 97% RV, gezin thuis, het hele huis op 57-66%) kroop de badkamer 's nachts zonder enige douche naar 65,5% en de piek-tak startte om 04:02 — om vervolgens 3+ uur onbeweeglijk op 65,5-66,1% te blijven staan. De oude code hield de piek ONVOORWAARDELIJK aan zolang badkamer >= 65 (aanname: ">= 65 betekent een actieve douche"), en het plateau-/daal-uitcheckpad gold alleen ónder 65 — er was dus géén uitweg. Nieuwe regel in de Sturing-ventilatie-functie: na 45 min piek-run zonder betekenisvolle daling (rate > -MIN_DAAL) ÉN zonder actieve stijging (rate <= MIN_DAAL; een douche die nog vocht toevoert blokkeert de stop) -> piek-plateau-stop: ventiel uit, redenen "piek-plateau", 45 min AUTO-pauze, en de vloer wordt vastgelegd op min(badkamer, TH_DIRECT) — geplafond op 65, zodat een gewone douche (piek 67+) altijd en direct hertriggert. De piek-tak krijgt dezelfde vloer-gate als de drempel-tak (herstart pas bij badkamer >= vloer + VLOER_MARGE): boven 65 maar zonder nieuw vocht blijft het ventiel dus uit ('pauze'/'rust'). Filosofie identiek aan de v0.6.17-vloer-gate: nooit draaien op een bewezen niveau waar het huis niet droger kan.
- Grensgevallen bewust meegenomen: een langzame huis-kruip (bv. +0,2 %/u) telt als geparkeerd (stop, vloer 65) en hertriggert pas bij nieuw vocht >= vloer + 2; een echte stijging (>= 1,0 %/u = actieve vochtbron) blokkeert de stop volledig; een productief drogende piek (-2 %/u) draait gewoon door; rate null (te weinig meetpunten) stopt nooit. AUTO stuurt nog steeds nooit het hoog-relais (ongewijzigd). Alle bestaande contracts onaangeroat: drempel/doel/plateau/vloer-logica, MANUAL-prioriteit, de zes outputs, de payload-velden.
- clu0002 boot marker 0.6.25 -> 0.6.26; version.json 0.6.25 -> 0.6.26; clu-bootstrap.json alleen clu0002 mee-ge-bumpd (25 knopen; de Sturing-node zit niet in de bootstrap). totalNodes 139 / tabNodes 137 ongewijzigd. README catch-up: de 0.6.22-0.6.25-rondes hadden de harness-count-regel (stond nog op 405/405) en de eigen test-sectie-zinnen niet meegenomen; nu volledig bijgewerkt.

### Verified

- test/harness.js 457 -> 473 checks: nieuwe v0.6.26-sectie met 3 structuurpins (piek-plateau-tak, vloer-plafond op TH_DIRECT, stijgt-blokkade) + gedragssim van de ECHTE Sturing-func tegen 8 fixtures: de live 26-dec-case (geparkeerde piek stopt als piek-plateau met exact 45-min-pauze en vloer 65), geen flap boven 65 zonder nieuw vocht (pauze én rust), douche-doorbraak op 72 met pauze-klaarzetting, actieve stijging (+2 %/u) houdt de piek aan, productieve droging (-2 %/u) draait door, en de rakel: 66,4 < vloer+marge start niet, 67,2 wel. Alle 457 bestaande checks onaangeroerd groen. Migration-sim 35/35 ongewijzigd.

## [0.6.25] - 2026-12-16

### Hardened

- **Runtime-plausibiliteitspoort in de sun-times writer: een dag-verschovende berekeningsbug kan de badkamer-dimmer niet meer stilletjes in de verkeerde tak vastpinnen.** Naar Michaels "waarom zou ie niet terugvallen op het schema van gisteren": de 0.6.24-fix dichtte de ceil-bug aan de testkant (harde datum-pins), maar de runtime bleef kwetsbaar, want de writer overschreef `Sunrise`/`Sunset` blind zonder enige controle; een volgende berekeningsbug zou de dimmer dus weer de hele dag in de nachttak kunnen zetten, zonder vangrail. De writer valideert zijn resultaat nu vóór het opslaan: beide tijden moeten op DEZELFDE lokale kalenderdag als het referentiemoment liggen (in NL gaan zon op/onder nooit over middernacht, dus een andere dag is per definitie een rekenfout) en zonsondergang moet na zonsopgang volgen. Een ongeldig resultaat wordt geweigerd: één `node.warn` ("implausible") plus een "SKIPPED"-samenvatting naar de debug-node, en de VORIGE globals blijven onaangeroerd staan. De dimmer valt daarmee terug op de laatst bekende dag (gisteren t.o.v. vandaag wijkt in december ~1 min af, dus onzichtbaar) in plaats van op een verkeerde tak te blijven hangen. Nieuwe harness-hoekpalen (449 naar 457): een structuurpin op de gate, gedragspins dat een legitieme schrijfactie de oude waarden wél overschrijft en nog steeds de leesbare samenvatting geeft, en de historische ceil-bug wordt in-memory geherinjecteerd als bewuste regressie: de gate moet die off-day-schrijfactie blokkeren, de vorige globals intact laten, exact één warn geven en de SKIPPED-samenvatting tonen (harness 457/457, migration-sim 35/35).

## [0.6.24] - 2026-12-16

### Fixed

- **NOAA-writer schreef de zonnetijden van MORGEN weg (ceil-bug): de badkamer-dimmer hing sinds de v0.6.22-ride permanent in de nachttak.** Live bewezen 16 dec 2026 via de HA-connector: de Z-Wave dimmer (zwave_js node 18, endpoint 1) stond om 14:15, midden op de dag, op brightness 23/255, exact dimLevel nacht 9. Worteloorzaak in de sun-times writer `656772f9309ef7ea`: `var n = Math.ceil(jdNoon - 2451545.0 + 0.0008);`. `jdNoon` is al de exacte gehele Juliaanse Dag van vandaag 12:00 UTC, dus de ceil (inclusief de +0.0008) gaf structureel n + 1, waarmee de writer de zonnetijden van morgen wegschreef, waardoor `beforeSunrise` permanent in de toekomst lag en de nacht-tak (`now < beforeSunrise`) de hele dag waar was; de 03:00-inject herhaalde het elke dag. Fix: `var n = Math.round(jdNoon - 2451545.0);` (dezelfde NOAA-wiskunde, de juiste dag). Verwacht gedrag na de ride bij een schone off naar on-schakeling: brightness ~126 (dag 49) overdag, ~75 (schemer 29) in het schemervenster, ~23 (nacht 9) na zonsondergang. Nieuwe harness-hoekpalen: de drie NOAA-referentiepins zijn herberekend met de gerepareerde code (2026-12-16 = 08:44/16:30 CET, zelfde kalenderdag als het noon-payload), plus per pin twee extra date-checks dat beide globals binnen 12 uur van het noon-payload landen, plus een v0.6.24-blok dat de ceil-regel als verdwenen en de round-regel als aanwezig pint (harness 449/449, migration-sim 35/35).

## [0.6.23] - 2026-12-16

### Changed

- **OWM-cluster herleeft: de buitentemperatuur (en de schermen-windbescherming) stromen weer.** Bevestigd op Michaels vraag "what is now driving the outside temp then?": NIETS — de openweathermap in-node (`5bb48226c0d0aa58`, city Benthuizen) had geen enkele trigger (geen inject, geen link-in, geen schedule; de in-node haalt alleen data bij een input-bericht), dus de hele keten stond stil: OWM → `1a48aedc1dea6edb` (schrijft `Sunscreen.Wind_PV` + `Climate.Outside_tempc`) → Link out Temp → de WP Input-buitentemperatuur-socket → Sensor1 → Value mapping (destination WAR) → "to WAR (T outside)" → link in "sensor - outside temperature" op WP Control (Ed's WAR-regeling). Zelfs de windwaarde (gelezen door alle vier de Somfy Functie <kamer>-nodes) kwam nooit binnen: de windbescherming van de schermen was net zo latent dood. Fix: nieuwe inject `f82d303f63848922` "OWM trigger: every 15 min + at boot" (interval 900 s + once ~30 s na boot) voedt de OWM-node; OWM city "Benthuizen" → "Zoetermeer" (Michaels correctie; lat/lon blijven leeg = city-lookup, free-API 96 calls/dag ruim binnen limieten). De revival maakt automatisch levend: de WAR-buitentemperatuur-feed (via de WP Input-dropdown-selectie `HW_sensors.sensor1`, actief zodra "Outside_tempc" geselecteerd is/staat), de schermen-windlogica, de wind-chart + ui_text op de Zonwering-pagina en `Climate.Outside_tempc`. De zonsopgang/-ondergangsfunctie blijft sinds v0.6.22 bewust onafhankelijk van OWM (lokale NOAA-berekening); deze revival raakt die niet.
- **Credentials:** de OWM API-key woont in de runtime-credential-store bij node-id `5bb48226c0d0aa58`; de merge deployt de node zonder credentials-veld, dus de bestaande key blijft staan (standaard Node-RED-gedrag: alleen een expliciet credentials-object overschrijft). Verificatiepunt bij de rit: binnen 15 min verschijnt een waarde op de debug-nodes (158/279) en op de wind-widget; zo niet, dan OWM-node-status checken en eventueel de key 1x herinvoeren.
- clu0002 boot marker 0.6.22 -> 0.6.23; version.json 0.6.22 -> 0.6.23; clu-bootstrap.json gespiegeld (alleen clu0002 meebumpd, 25 knopen). totalNodes 138 -> 139, tabNodes 136 -> 137.

### Verified

- test/harness.js 429 -> 441 checks: nieuwe v0.6.23-sectie (inject-pins: interval 900 s, boot-once ~30 s, wire naar de OWM-node, groepslidmaatschap, canvaspositie; OWM-pins: city Zoetermeer, wtype current, output-wiring ongewijzigd; regressie-pins: de v0.6.22-sun-times-inject + NOAA-writer onaangeroerd, wind/temp-writer schrijft nog steeds Wind_PV + Outside_tempc, Link out Temp target de WP Input-socket). Migration-sim 35/35 ongewijzigd.

## [0.6.22] - 2026-12-16

### Changed

- **Zelfvoorzienende sunrise/sunsetberekening: de badkamer-dimmer krijgt zijn tijdvensters terug (live-gevonden 16 dec via de flows(16)-verificatie).** De dimmerlogica op de Licht Custom-tab (function 21, night 9 / day 49 / dusk 29) leest `global.get('Sunrise'/'Sunset',"file")`, maar die globals werden NOOIT geschreven: de enige writer was `656772f9309ef7ea` "Sunrise and Sunset" op deze tab, en die was verweesd (nul feeders, live én in de repo), terwijl zijn beoogde bron - de openweathermap in-node `5bb48226c0d0aa58` - zelf door niets getriggerd wordt (geen inject, geen link-in, geen schedule; de in-node haalt alleen data bij een input-bericht). Het hele OWM-cluster staat daarmee al jaren stil; gevolg voor de dimmer: `new Date(undefined)` = Invalid Date, alle tijdvenster-comparisons false, dus dimLevel viel altijd terug op dimLevelDusk 29. Fix: de writer is herschreven naar een zelfvoorzienende NOAA-zonsopgangsvergelijking met vaste Zoetermeer-coördinaten (52.0575 N / 4.4930 O, ±1-2 min nauwkeurig; refrectie + schijndiameter via de standaard -0.833°-hoek, EoT via de transitcorrectie, DST automatisch via absolute tijdstippen), en krijgt een eigen trigger: nieuwe inject `d7a536261028922f` "Sun times: daily 03:00 + at boot" (elke dag 03:00 + once ~20 s na een boot/herstart, payload = actuele timestamp) in de Weerinformatie-groep links van de writer. De writer schrijft dezelfde globals (Date-objecten, file store) in hetzelfde formaat als voorheen, dus de dimmer op de Licht-tab hoeft niets te veranderen en blijft een domme consumer.
- De writer-uitgang blijft op de debug-node `e5ce9837cdaed83e` (leesbare "Sunrise: ... | Sunset: ..."-samenvatting, zelfde formaat als de oude OWM-versie). Het dormant OWM-cluster (5bb48226c0d0aa58 -> 1a48aedc1dea6edb -> link outs) is met opzet onaangeraakt: Michael heeft de retirering (windbescherming schermen + WP-Input-buittentemperatuur zijn momenteel dood mee) voor een latere release gepland.
- clu0002 boot marker 0.6.21 -> 0.6.22; version.json 0.6.21 -> 0.6.22; clu-bootstrap.json gespiegeld (alleen clu0002 meebumpd, 25 knopen; de inject en de writer zijn géén updater-nodes en zitten dus niet in de bootstrap). totalNodes 137 -> 138, tabNodes 135 -> 136.

### Verified

- test/harness.js 405 -> 429 checks: nieuwe v0.6.22-sectie (inject-structuurpins incl. crontab/boot/payload-vt/groepslidmaatschap/canvaspositie; writer-pins: geen OWM-payload-dependency meer, NOAA-constanten, file-store-globals, output-wire ongewijzigd, Zoetermeer-coördinaten; gedragssim van de ECHTE writer-func tegen drie gepinde NOAA-referentiedata (2026-12-16 08:45/16:30, 2027-06-21 05:21/22:06, 2027-03-20 06:43/18:55, ±2 min tolerantie) + boot-zonder-payload-edge; OWM-cluster-onaangeraakt-pins). Het algoritme is vóór het patchen lokaal gevalideerd: 5000 random dagen over ±3 jaar, nul faalgevallen (zonsmeridiaan altijd 12:15-13:50 lokaal, daglengte 7.6-16.8 u op 52° N, rise < noon < set), plus checks op beide DST-overgangen. Migration-sim 35/35 ongewijzigd.

## [0.6.21] - 2026-12-15

### Changed

- **Orphan-aware boot sweep: ook de functionele v0.3.0-OWM-leftover f158f20182dfa7d7 verdwijnt nu vanzelf — mits echt verweesd.** Uitbreiding op de v0.6.20 boot-sweep: naast de vijf ungepinnde RETIRED-widget-ids voegt clu0064 een aparte ORPHANS-lijst ['f158f20182dfa7d7'] toe. Voor elke orphan wordt eerst de volledige live flows-array gescand op feeders (elke node waarvan de wires naar de orphan lopen); pas als niets er meer in draait wordt hij meegenomen in de sweep-redeploy. Wordt hij nog gevoed, dan blijft hij onaangetast in de deploy-set, komt hij in de kept-lijst van de marker met de feeder-id erbij, en rapporteert clu0070 het verdict-toast met "Kept N still-wired node(s) - see the Node-RED log." (node.warn spoort de feeders). Zo kon de live f158f-vraag van 15 dec worden dichtgezet zonder de WP Input-buittentemperatuur-feed te riskeren: draait er per ongeluk nog iets op, dan volgt uit het log precies welke node dat is voor een gerichte 0.6.22-pin.
- Alleen-kept-geval (niets te verwijderen): geen redeploy, direct toast op out2 "Boot cleanup: nothing to remove; kept N still-wired node(s) (...). See the Node-RED log.", geen marker, bsBusy meteen vrij. Gecombineerd geval: marker krijgt kept-array, verdict-toast plukt beide uitkomsten in één zin. Alle bestaande v0.6.20-contracts onaangeraat: RETIRED-lijst, bsPending vóór de POST, stille faalpaden, CLU_bsBusy-press-guard, clu0069/clu0070-opbouw, FM-rij-knop -> clu0010, versie-marker clu0002.
- **Bugfix vóór release (geen release-risico, nooit uitgerold):** de eerste opzet liet de kept-orphan via continue uit de nieuwe deploy-array vallen — het gedragssim van de harness ving hem ("f158f was REMOVED from the deploy despite being fed"). De fed-tak pusht de node nu expliciet terug in bsOut; de v0621-fixture bewaakt dit permanent.
- clu0002 boot marker 0.6.20 -> 0.6.21; version.json 0.6.20 -> 0.6.21; clu-bootstrap.json opnieuw gespiegeld (25 knopen, incl. de gewijzigde clu0064/clu0070-funcs).

### Verified

- test/harness.js 399 -> 405 checks: nieuwe v0.6.21-sectie (exacte ORPHANS-pin; feeder-scan-fixture houdt een gevoede f158f20182dfa7d7 in de deploy-set terwijl de vijf geretireerde widgets wel worden geveegd; marker kept-array met feeder-id; node.warn-spoor; clu0070-verdict-toast "Kept 1 still-wired node(s)"; kept-only-pad zonder redeploy met directe toast). totalNodes 137 / tabNodes 135, updater-cluster 24, bootstrap 25. Migration-sim 35/35 (ongewijzigd; de sweep leeft buiten het press-pad).

## [0.6.20] - 2026-12-15

### Changed

- **Boot dead-node sweep: geretireerde update-UI verdwijnt nu vanzelf van instanties die v0.6.18/v0.6.19 hebben gereden (NR-Somfy v0.7.23/24-patroon).** Live-bevinding 15 dec (avond): de Climate-merge delete NOOIT local-only nodes (by-id replace + add op de volledige lokale flows-array), dus de geretireerde widgets bleven na de ritten als dood dashboard-oppervlak renderen: de bevroren 0.6.18-statusregel ("Update available: 0.6.19 (installed 0.6.18). Press [Update from GitHub]." — geen writer meer, ververst nooit), de knoppen [Update from GitHub]/[Rollback last update] en de [Check for updates]-knop + zijn groep, allemaal binnen de by-id-hernoemde "Climate status"-groep. Nieuw sweep-pad: boot-inject clu0069 (once, +8 s) -> clu0070 "prep boot dead-node sweep" (3 outputs: one-time verdict-toast -> clu0049; GET /flows-prep met _cluBs-fase-marker -> clu0045; adminAuth token-first-hop -> clu0043, het clu0042-patroon — memory is bij boot altijd leeg) -> clu0064's nieuwe _cluBs-arm: strip de exact gepinde RETIRED-lijst ['clu0001','clu0068','clu0020','clu0030','clu0060'], bij hits één full redeploy met verse rev (CLU_bsPending-marker vóór de POST, restart-race-patroon), bij een schone instantie volledig stil. f158f20182dfa7d7 blijft bewust buiten de lijst (functionele node OWM -> WP Input; handmatige desktop-deletie, de enige resterende).
- Stil-by-design op elk faalpad (geen toast, geen CLU_lastUpdate-vervuiling, retry bij de volgende boot): 401 (token gewist + node.warn), non-200, legacy /flows-array, JSON-parse-fout; clu0044-bs-login-faal; clu0048-bs-deploy-uitslag (gelande 2xx houdt de marker voor het next-boot-verdict, gelande fout ruimt hem — niets verwijderd; een gedropte response door de deploy-restart laat de marker staan, de restart zelf is dan het bewijs); clu0063-catch. node.log/warn-sporen in het NR-systeemlog; de enige gebruikerstoast is het éénmalige verdict uit clu0070 (done-marker, nooit herhalend): "Boot cleanup: removed N dead node(s) automatically (...)".
- Update-presses tijdens het sweep-venster worden geweigerd door de CLU_bsBusy-guard in clu0042 ("Boot cleanup is still running. Press the Flow manager Climate [Update] again in a few seconds." — alleen topic 'update', checks lopen door). clu0064 behoudt zijn 3 outputs: de token-first-hop zit in clu0070, dus geen enkele cluster-wire loopt backward (de eerste opzet met een out3 -> clu0043-viade viel op de strict-forward layout-check). clu0063's vervallen "[Check for updates]"-zin herwoord naar het FM-rapport. Alle bestaande contracts onaangeraat: FM-rij-knop -> clu0010, versie-marker clu0002, merge/carrier/palette/rollback-machines.
- clu0002 boot marker 0.6.19 -> 0.6.20; version.json 0.6.19 -> 0.6.20; clu-bootstrap.json opnieuw gespiegeld (23 -> 25 knopen, incl. exacte kopieën van clu0069/clu0070).

### Verified

- test/harness.js 364 -> 399 checks: nieuwe v0.6.20-sectie met structuurpins (clu0069 inject once/8s, clu0070 3-output naar clu0049/clu0045/clu0043, exacte RETIRED-lijst, bsPending vóór de POST, clu0042-guard) + gedragssims van de ECHTE clu0070/clu0064/clu0044/clu0048/clu0063/clu0042 tegen dirty/clean/401/500/legacy-fixtures: de gesweepte POST draagt de verse rev en houdt de functionele f158f20182dfa7d7-node, schone instantie is volledig stil, alle stille faalpaden, het verdict-toast is éénmalig en sticky-done, de token-first-hop en _cluBs-doorloop via clu0044, en de press-guard weigert alleen tijdens het venster. totalNodes 137 / tabNodes 135, updater-cluster 24, bootstrap 25. Migration-sim 35/35 (alleen header-comment 23 -> 25; de sweep leeft buiten het press-pad).

## [0.6.19] - 2026-12-15

### Changed

- **Update-knoppen geroyeerd: FM's Climate-rij-knop stuurt de machine aan (bridge-volgorde afgemaakt).** Na de bridge v1.5.4 had alleen dit tab nog dashboard-eigen update-controls: de knoppen [Update from GitHub] (clu0030) en [Rollback last update] (clu0060) plus de [Update status]-regel (clu0020) zijn uit de tab én de bootstrap geschrapt (138 -> 135 nodes; 26 -> 23 bootstrap-knopen). De groep clu0066 heet nu "Climate status" en houdt alleen de Version-tekst (clu0065). Alle 10 status-wires zijn doorgesneden: elke writer (clu0013/0012/0042/0044/0046/0048/0052/0061/0063/0064) rapporteert nu toast-only (clu0049). De machine zelf is onaangeraakt: FM's rij-knop stuurt nog steeds {payload:'update', topic:'update'} naar clu0010 en de hele keten (clu0010 -> clu0012 -> clu0040 -> clu0042 -> clu0046 -> clu0052 -> clu0048) draait ongewijzigd. De rollback-chain (clu0061/0063/0064) blijft als beschermde dood-code staan (outputs behouden, wires toast-only); one-click rollback is van het dashboard, de FM-flow behoudt zijn eigen rollback-pad en snapshots worden nog steeds op elke rit genomen. fm.tpl.upd.climate's contract is onaangetast.
- clu0002 boot marker 0.6.18 -> 0.6.19; version.json 0.6.18 -> 0.6.19; clu-bootstrap.json gespiegeld (clu0020/clu0030/clu0060 geschrapt, clu0002 meegebumpd, groep hernoemd).
- User-facing strings in de machine-funcs herwoord: elke verwijzing naar de dashboard-knoppen wijst nu naar de FM Climate-rij-knop (live pad), de rollback-hints in dood-code zijn komen te vervallen.

### Verified

- test/harness.js 401 -> 364 checks: de wire-sectie is herschreven als v0.6.19-retirement-sectie (clu0020/clu0030/clu0060 bestaan niet, machine-kern bestaat, alle feeders toast-only, clu0012/clu0013 out0 leeg, rollback-chain als dood-code met outputs behouden, outputs-kolom alleen clu0049+clu0065, groep-shape "Climate status" met alleen de Version-widget, updater-cluster 22, bootstrap 23). Migration-sim 35/0 ongewijzigd gedrag (header-comments meegenomen; de sim drukt clu0010 rechtstreeks, precies het FM-target).

## [0.6.18] - 2026-12-15

### Changed

- **Gedeelde check-knop geroyeerd: NR-FlowManager bezit het checken.** De v0.6.10-knop [Check for updates] (clu0001, full-width groep clu0068) voedde beide updaters en was de enige cross-tab wire op de tab. Sinds NR-FlowManager bestaat de pagina-eigen knop dubbel en toe: FM's [Check all flows] dekt alle flows, FM's Climate-rij-knop stuurt deze updater aan ({payload:'update', topic:'update'}), en sinds FM v0.5.15 ververst een stille boot-check het rapport ~30 s na elke start/herstart. De knop + groep zijn uit de tab én de bootstrap geschrapt (28 -> 26 bootstrap-knopen; tab 140 -> 138 nodes), de tab heeft nu nul cross-tab wires, en de [Update status]-regel ververst op update-ritten en FM-checks. `somfyupd.brain` houdt zijn `check`-dispatch als dood-ongevaarlijke code (de Somfy-harness beschermt hem).
- clu0002 boot marker 0.6.17 -> 0.6.18; version.json 0.6.17 -> 0.6.18; clu-bootstrap.json gespiegeld (clu0002 meegebumpd, clu0001 + clu0068 geschrapt).

### Verified

- test/harness.js 416 -> 401 checks: de v0.6.10-sectie is herschreven als v0.6.18-retirement-sectie (clu0001/clu0068 bestaan niet, nul cross-tab wires, clu0067 bestaat nog steeds niet, clu0012 blijft de download op topic 'update' gated, bootstrap 26 knopen zonder knop+groep, updater-cluster 26 -> 25). Migration-sim 35/0 ongewijzigd gedrag (alleen de bootstrap-nodecount in de header-comment meegestuurd).

## [0.6.17] - 2026-12-15

### Changed

- **WTW nachtflappen-fix: na een plateau alleen herstart bij nieuw vocht.** Live-bevinding nacht 14/15 dec: de badkamer zit 's nachts op zijn december-vloer (61,6-62%) met Delta ~7 boven het setpoint 5, dus eindigde elke 45-min plateau-pauze in een zinloze drempel-herstart: exacte 45/45-cyclus van 01:07 tot 07:07 (~3 uur zinloos geventileerd). `Sturing ventilatie` onthoudt nu `auto.vloer` (badkamer% bij de plateau-stop, file store, 0 = nog geen vloer bekend): een drempel-herstart vraagt nieuw vocht (`BadkamerHum >= vloer + VLOER_MARGE`, marge 2,0%). Ventileren moet zin hebben; op de bewezen vloer heeft het die niet. Piek >= 65 breekt de pauze zoals voorheen; doel <= 55, het MIN_DAAL-plateau en de 45-min pauze zijn onaangetast. Backward compatibel met v0.6.16-states zonder `vloer`-key.
- clu0002 boot marker 0.6.16 -> 0.6.17; version.json 0.6.16 -> 0.6.17; clu-bootstrap.json clu0002 gespiegeld.

### Verified

- test/harness.js 407 -> 416 checks (9 nieuw): VLOER_MARGE-structuur, vloer-opslag bij plateau, geen vloer-herstart (rust i.p.v. drempel), geen flappen bij herhaalde platte runs, herstart bij nieuw vocht (>= vloer + 2,0), vloer-verversing bij het volgende plateau, backward-compat zonder vloer-key. Migration-sim 35/35 ongewijzigd.

## Fix + Docs: bootstrap re-mirror, README sync (no version bump, 14 Dec 2026)

- `clu-bootstrap.json` re-mirrored: its `clu0002` version payload had stayed at 0.6.11 through the v0.6.12-v0.6.15 fm-kit rounds (0.6.12 deliberately did not re-mirror because the updater cluster was unchanged, and the 0.6.16 pure revert forgot), so the harness's bootstrap-exact-subset assert failed on main (406 pass / 1 fail). Now 0.6.16, byte-identical to the tab node again: harness 407/407.
- README: node count 139 -> 140 (137 flow/editor + tab + two ui_groups), the v0.6.10-v0.6.16 history added to the file list, and the Test section states the current 407/407. No flow change: `climate-tab.json` and `version.json` are untouched.

## [0.6.16] - 2026-12-10

### Changed

- **Pure clean revert: the fm kit is gone from this repo.** All 21 fm.* nodes are removed from climate-tab.json (161 -> 140); no climate node wires into any fm node (verified per wire), and the clu0001 shared check button wiring (somfyupd.brain + clu0010) is untouched. clu0002 boot marker 0.6.15 -> 0.6.16; version.json 0.6.15 -> 0.6.16.
- The four-round fm delivery via this repo is complete: 0.6.12 (fm v0.1.0) -> 0.6.13 (fm v0.1.1) -> 0.6.14 (fm v0.1.2) -> 0.6.15 (fm v0.2.0, live-confirmed: the manager reports all five flows green incl. itself). From fm v0.2.0 the Flow manager self-updates from its own repo (NR-FlowManager), so this repo no longer carries foreign nodes by design.
- Safe to take at any time: this updater replaces only the nodes in its own file and never deletes ids, so the live fm tab is untouched by this deploy (the fm nodes are simply no longer re-asserted here).

### Verified

- climate-tab.json: 140 nodes, zero fm.* ids, no wire targets missing, canonical roundtrip, marker 0.6.16.
- Live state before this push: [Check all flows] on the Flow manager tab reports "Checked 5 flow(s): 0 update(s) available" with Climate 0.6.15 and Flow manager 0.2.0 both up to date (Michael's screenshot, 10 Dec).
## [0.6.15] - 2026-12-10

### Changed

- Fourth and FINAL delivery round for the NR-FlowManager kit: the fm nodes now carry v0.2.0 of the manager (per-flow [Update ...] buttons wired into each flow's own updater, a 5th status line for the manager itself, and an [Update manager] self-update that replaces only fm.* nodes after validation + palette pre-flight + snapshot + atomic POST /flows with rev, WP-tab pattern). 15 shared fm ids updated replace-by-id, 6 new fm ids added (fm.ui.fm, fm.btn.upd.somfy/climate/bridge/wptab, fm.btn.updfm); the fm kit is byte-identical to NR-FlowManager flow-manager-tab.json @ v0.2.0.
- clu0002 boot marker 0.6.14 -> 0.6.15; version.json 0.6.14 -> 0.6.15.
- From fm v0.2.0 the manager updates ITSELF from the NR-FlowManager repo, so this is the last time this repo carries the fm kit. The pure revert (fm nodes removed) is 0.6.16: press [Update from GitHub] once more to load fm v0.2.0, then the 0.6.16 revert can be taken at leisure - the fm nodes survive it because this updater never deletes ids.

### Verified

- climate-tab.json: 161 nodes (140 climate + 21 fm v0.2.0, each fm node byte-identical to the fm repo file), no duplicate ids, canonical roundtrip, all wire targets present (incl. the new cross-tab fm update-button wires to somfyupd.brain, clu0010, habridge.brain, wpu0010).
- NR-FlowManager v0.2.0: harness 292/292, check-sim 94/94 (both green before this file was assembled from it).
## [0.6.14] - 2026-12-10

### Changed
- Third delivery round for the NR-FlowManager kit (fm v0.1.2): live-found on the first real check - the manager reported the WP update tab as "not found in live flows" because a manual editor Deploy strips the version field from tab nodes (the WP tab repo documents this since its v4.12.8 and reads the running version from the wpu00c2 boot inject payload instead). The fm registry marker now chains the primary tab field with that deploy-proof fallback. Same 15 fm ids, replace-by-id merge.
- clu0002 boot marker 0.6.13 -> 0.6.14; version.json 0.6.13 -> 0.6.14. The pure revert (fm nodes removed from this repo) moves to 0.6.15 and will be pushed before any phase-2 NR-FlowManager release - until then this repo deliberately carries the fm kit so a Climate update can never out-race a stale manager copy.

### Verified
- climate-tab.json: 155 nodes (140 climate + 15 fm v0.1.2, byte-identical to NR-FlowManager flow-manager-tab.json @ v0.1.2), no duplicate ids, canonical roundtrip. NR-FlowManager harness 178/178, check-sim 54/54 incl. a scenario mirroring the live WP-tab state.

## [0.6.13] - 2026-12-10

### Changed
- Second (and intended final) delivery round for the NR-FlowManager kit: the fm nodes now carry v0.1.1 of the manager. Live-found on the first real press: fm.brain v0.1.0 ran JSON.parse on responses that fm.http (ret obj) had ALREADY parsed, so the very first registry call failed with "Check failed: flows.json is not valid JSON". v0.1.1 fixes body() to accept parsed objects; same 15 ids, replace-by-id merge, no wiring changes. Press [Update from GitHub] once: clu* nodes are content-identical (marker only), the 15 fm nodes are replaced with the fixed versions.
- clu0002 boot marker 0.6.12 -> 0.6.13; version.json 0.6.12 -> 0.6.13. The pure revert (fm nodes removed from this repo) moves to 0.6.14 and will be pushed before any phase-2 NR-FlowManager release - until then this repo deliberately carries the fm kit so a Climate update can never out-race a stale manager copy.

### Verified
- climate-tab.json: 155 nodes (140 climate + 15 fm v0.1.1, byte-identical to NR-FlowManager flow-manager-tab.json @ v0.1.1), no duplicate ids, canonical roundtrip. NR-FlowManager harness 171/171 incl. new ret-obj block; check-sim 45/45 with all successful responses as parsed objects.

## [0.6.12] - 2026-12-10

### Changed
- TEMPORARY DELIVERY VEHICLE (reverted in 0.6.13): appends the 15-node NR-FlowManager v0.1.0 kit (github.com/MikeyMan83/NR-FlowManager, fm.* namespace, own tab fm.tab.0001 + ui_tab fm.page) to this file so the Climate updater can deliver it once via [Update from GitHub] - the manager is being bootstrapped from mobile where the editor import is impractical. The fm kit is self-contained (no wires into Climate, no shared ids) and byte-identical to the NR-FlowManager repo; the merge appends it untouched. This also demonstrates the known gap that this updater has no foreign-node gate (unlike NR-Somfy 0.7.19 / ha-bridge 1.5.2): the downloaded file fully defines the deploy scope. Closing that gate is phase 2/3 material for the Flow manager.
- clu0002 boot marker 0.6.11 -> 0.6.12; version.json 0.6.11 -> 0.6.12. clu-bootstrap.json intentionally NOT re-mirrored (nothing in the updater cluster changed; the fm kit is not part of it).

### Verified
- Merged file: 155 nodes (140 + 15), no duplicate ids, canonical 2-space roundtrip, fm subarray byte-identical to NR-FlowManager flow-manager-tab.json. The v0.6.x harness is intentionally not run against this temporary state.

# Changelog

All notable changes to the `Climate` tab are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the tab version in `version.json` follows [Semantic Versioning](https://semver.org/).

## [0.6.11] - 2026-12-10

### Changed
- Shared check button width 12 -> 6 (live-found right after the 0.6.10 rollout: the button rendered twice as wide as the two update groups below it, and an explicit widget width renders as fixed pixels in DB1 — the NR-Somfy v0.7.15 mobile lesson — so width 12 was also a 576px overflow risk on phones). The `clu0068` group stays full-width (order 5.5): that is what guarantees the check its own row above both update groups. The button now sits half-width in that row, visually aligned with the update groups below.
- `clu0002` boot marker 0.6.10 -> 0.6.11; `clu-bootstrap.json` re-mirrored (28 nodes, exact copies).

### Verified
- Harness 406 -> 407 (v0.6.11: button width 6 + the group-12/button-6 pairing check; all v0.6.10 contract checks unchanged). Migration sim 35/35 unchanged.

## [0.6.10] - 2026-12-10

### Changed
- ONE shared [Check for updates] for the whole page (WP update-tab v4.12.6 pattern): the Zonwering & Klimaat page had two check buttons (somfyupd.btn.check in Somfy's Update group + clu0001 in Climate update). `clu0001` moves into a new full-width `clu0068` "Update check" group at order 5.5 (guaranteed its own row above the two half-width update groups), and its single output now feeds BOTH updaters: `somfyupd.brain` (dispatches on `msg.payload === 'check'`) and the Climate chain (`clu0010` has no entry dispatch; `clu0012` only continues into a download when `msg.topic === 'update'`, and the button sends topic `check`). The two entry contracts are satisfied by the one button message, so no fan-out node is needed: the updater cluster stays 26 nodes and the 320x80 canvas layout is untouched. The `clu0001 -> somfyupd.brain` wire is the only cross-tab wire; it survives both merges because each merge exempts foreign ids (Somfy's `owned()` exempts `clu*`, Climate's ownedFn is tab-scoped), and Node-RED tolerates it dangling on instances where NR-Somfy is not installed. `clu0030`/`clu0060` renumber to order 3/4 in clu0066. Companion: NR-Somfy v0.7.19 removes its own check button (its merge drops local-only owned nodes); press Climate first so the page never lacks a check button.
- `clu0002` boot marker 0.6.9 -> 0.6.10; `clu-bootstrap.json` re-mirrored (28 nodes, exact copies incl. the clu0068 group).

### Verified
- Harness 397 -> 406 (v0.6.10 section: shared-button shape and payload+topic contracts, single-output dual-wire, exactly-one-cross-wire, clu0067 absence, clu0012 download gate intact; CFG counts 140/137; bootstrap 28 exact copies incl. clu0068; grid/forward/cluster-26 layout checks unchanged and green). Migration sim 35/35 unchanged (dynamic bootstrap import; comment 27 -> 28).

## [0.6.9] - 2026-12-10

### Changed
- `MIN_DAAL` becomes a dashboard setting (companion to the NR-Somfy v0.7.17 `MIN_DAAL` widget in `somfy.grp.windvent`, which writes `Climate.Ventilation.MIN_DAAL` to the global file store): `Sturing ventilatie` reads it with a 1.0 %/h fallback (= the v0.6.8 winter tuning), so the plateau-stop threshold follows the widget instead of the pinned 1.0. Unset widget: behaviour identical to v0.6.8.
- Daaltempo always visible: the rate calculation is hoisted above the MANUAL branch, the raw payload gains `| Daal: x.xx` (or `Daal: -` when the 45-min window is too short), the compact Ventilatie line renders `· Daal x.xx` between Δ and the mode, and `Status JSON` (`home/ventilatie/status`) publishes an additive `daal` field (number, null when unknown). All additive and backward compatible: old raw payloads without Daal render unchanged, and the JSON without `daal` still parses.
- Wall Display placeholder merge: `${SHELLY_WD_WOONKAMER_HUM}` is retired; `be95e62d3b512ecc` (humidity) now uses `${SHELLY_WD_WOONKAMER}` like the temperature/thermostat topics. The x2i hostname is verified as one device, and the live humidity topic already runs the x2i spelling (fixed live 10 Dec). Carry-over is field-based, so each instance's current topic value is preserved byte-identically on update. Supersedes the v0.5.2 distinct-placeholder rule.
- `clu0002` boot marker 0.6.8 -> 0.6.9; `clu-bootstrap.json` re-mirrored (27 nodes, exact copies).

### Verified
- Harness 389 -> 397 (+8: the file-store MIN_DAAL read + 1.0 fallback, the MIN_DAAL doc comment, W3/W4 setting-driven winter sims (W3: 0.4 keeps the 0.5 %/h crawl drying; W4: 2.0 plateaus the 1.5 %/h decline incl. the 45-min minimum run), Daal always in the payload incl. MANUAL mode, the formatter's Daal segment + old-format and "-" backward-compat fixtures, the Status JSON daal field (with/without/OVERRIDE), the merged Wall Display placeholder + retired-placeholder absence). Migration sim 35/35 unchanged.

## [0.6.8] - 2026-12-10

### Changed
- WTW winter tuning (live-found 10 Dec): the plateau stop decay threshold `MIN_DAAL` rises from 0.3 to 1.0 %/h in `Sturing ventilatie`. December bathrooms decay at only 0.6-1.2 %/h once past the post-shower knee, so with 0.3 %/h a run never counted as a plateau and crawled on toward the <= 55 exit for hours (20.3 h ON in the last 24 h). At 1.0 %/h the plateau stop fires as soon as drying drops below 1.0 %/h after the 45-min minimum run, ending the unproductive tail while the fast post-shower phase (2-3 %/h) stays fully protected. Start gates (>= 65 peak, 60-65 delta band), exit target (<= 55) and the 45-min pause are unchanged.
- Amendment before first install (2026-12-10, live-found with the DeltaHum screenshot review: the raw payload dump was ugly): a new `Format DeltaHum line` function node now sits between Sturing's first output and the dashboard text, rendering the compact line `Bad 60.9% · Woon 56% · Δ4.9 · AUTO · drogen`; the text relabels DeltaHum -> Ventilatie. The formatter returns a fresh msg object so the shared payload is never mutated: `Status JSON` still parses the raw string on the same output. No version bump: v0.6.8 was never installed on the instance when amended (v0.6.7 precedent).

## [0.6.7] - 2026-12-10

### Fixed
- Mobile responsiveness + Current State row order (live-found with NR-Somfy v0.7.15): DB1 renders an explicit widget width as fixed pixels; the v0.6.6 width-4 sizing made the Windsnelheid and DeltaHum texts cramped boxes on phones, and Windsnelheid sat at order 3, tied with one of Somfy's Current State texts. Both texts revert to width 0 (auto, full group row); Windsnelheid moves to order 8 and DeltaHum to order 9, so the live rows are deterministic: Somfy's six state texts (orders 1,2,4,5,6,7), then Windsnelheid, then DeltaHum. The Humidity chart keeps its 14x5 sizing.
- Amendment before first install (2026-12-10, live flows (13) audit): the pre-amend release picked orders 7/8 on the assumption that Somfy's six state texts occupy 1-6. They do not: `bff78000d0158a48` owns order 7 in both the live v0.7.14 export and the NR-Somfy v0.7.15 repo, so Windsnelheid at 7 would have tied with it again. Orders 8/9 are the first genuinely free slots. No version bump: v0.6.7 was never installed on the instance when amended.
- Stale Update status after a successful self-update (live-found on both updaters): the deploy POST restarts the flows before clu0048 can write the outcome to the file store, so the status kept showing the v0.6.4-era "Palette pre-flight failed" forever while the Version widget already ran the new version. clu0052 / clu0064 now write a `Deploying <target>` marker to the file store BEFORE the POST (update + rollback); at boot clu0013 turns it into a verdict: target == running version -> "Update deployed: ok (verified at boot)"; "rollback" -> rolled back; anything else -> "did NOT complete". The heal needs the new code on both ends of a deploy, so the 0.6.6 -> 0.6.7 transition itself still shows the old status; one more [Update from GitHub] press on 0.6.7 (equal-version re-apply) clears it.
- `clu0002` boot marker 0.6.6 -> 0.6.7; `clu-bootstrap.json` re-mirrored (27 nodes, exact copies).

### Verified
- Harness 375/375 (+9: Deploying markers before both POSTs, clu0013 boot-heal fixtures with match/rollback/incomplete verdicts, bootstrap exact-copy checks for the healed nodes; Current State text checks now width 0 + orders 8/9). Migration sim 35/35 (+5: the Deploying marker before the deploy POST, boot self-heal verdicts, the rollback marker).

## [0.6.6] - 2026-12-10

### Changed
- Dashboard re-layout follow-up to NR-Somfy v0.7.14 (which renamed the shared page `Zonneschermen` -> `Zonwering & Klimaat` and re-laid-out its own groups; the page id is unchanged so all references hold): `clu0066` "Climate update" moves to order 7 so it renders at the bottom next to Somfy's Update group (order 6); the Windsnelheid and DeltaHum texts in Somfy's Current State group get width 4 (packed three per row with Somfy's texts, was full-width); the Humidity chart gets explicit 14x5 sizing like the other charts (was width 0). The two leftover ui_spacer widgets inside Somfy's Control group are dropped — the update toast will list them as dropped local-only nodes, which is expected.
- `clu0002` boot marker 0.6.5 -> 0.6.6; `clu-bootstrap.json` re-mirrored (27 nodes, exact copies incl. the order-7 group). Runtime untouched: no wires, funcs or topics changed.

### Verified
- Harness 366/366 (+4: text/chart sizing, spacer removal, no-spacer rule; clu0066 shape check now order 7). Migration sim 30/30 unchanged ("21 local value(s) kept" — the spacers carried no placeholders).

## [0.6.5] - 2026-12-10

### Fixed
- Palette pre-flight live failure ("Climate error — Palette pre-flight failed (status 200). Deploy aborted."): `clu0046` built `GET /nodes` without `Accept: application/json`, so Node-RED's editor API answered with an HTML config blob; `clu0052` saw a non-array payload with status 200 and refused. `clu0042`'s `GET /flows` had the same gap. Both now send `{'Accept':'application/json','Node-RED-API-Version':'v2'}`, mirroring the somfyupd brain's proven header set (its live updates always passed). Latent since v0.4.0; the sims never caught it because the palette mocks feed `clu0052` a proper array directly. Today's first real [Update from GitHub] exposed it.
- `clu0002` boot marker 0.6.4 -> 0.6.5; `clu-bootstrap.json` re-mirrored (27 nodes, exact copies).

### Verified
- Harness 362/362 (+5: merge-sim asserts the real `/nodes` request headers; clu0042 + clu0046 source checks; bootstrap exact-copy checks). Migration sim 30/30 (+2: the live GET /flows and GET /nodes msgs must carry the Accept header).

## [0.6.4] - 2026-12-10

### Fixed
- Labeled "Climate update" group on the Zonneschermen page (with NR-Somfy v0.7.13): the three updater buttons shipped without a `label` field, so dashboard DB1 rendered them as blank buttons, and the updater widgets sat inside Somfy-owned groups (Control / Current State) next to Somfy's own Update group — "two sets of updates on one page". New `clu0066` ui_group "Climate update" (Somfy page, order 6, width 6, same shape as `somfyupd.grp.update`); Version (order 1), Update status (order 2), [Check for updates] (order 3), [Update from GitHub] (order 4), [Rollback last update] (order 5) now live there, mirroring the somfyupd widget pattern (labels, tooltips, width 6 / height 1 buttons, col-left ui_texts). The pre-0.5.x sensor widgets that Somfy's groups have hosted since the beginning are untouched by design.
- Rollout order: update NR-Somfy (v0.7.13, owned() clu-prefix exemption) FIRST, then this tab — otherwise the next Somfy merge would delete the new group until a Climate re-update.
- `clu0002` boot marker 0.6.3 -> 0.6.4; `clu-bootstrap.json` re-mirrored (27 nodes incl. the ui_group, exact copies).

### Verified
- Harness 357/357 (+30: exactly-one-ui_group shape, per-widget label/tooltip/order/group asserts, bootstrap clu0066 copy; the palette-sim mock now registers `ui_group`/`ui_tab` like the real DB1 palette — live-verified via today's Somfy update). Migration sim 28/28 (bootstrap import auto-covers the 27th node).


## [0.6.3] - 2026-12-10

### Changed
- Editor-canvas layout (four-repo consistency follow-up: "pretty, logical, human, left to right"): the updater cluster no longer sits interleaved with the original flow's mqtt-in sensor column at x=150 (four exact cell collisions after 0.6.2, updater wires crossing the live sensor column). It now has its own clear band below the original flow (y >= 2400; the original flow ends at y 2260) on the 320x80 grid, reading left to right in three bands: the update chain ([Check for updates] / [Update from GitHub] -> version check -> download -> validate -> token -> GET /flows -> rollback gate -> merge -> palette -> POST -> deploy result), rollback + catch below it, and boot + outputs, with Toast / Update status / Version as the rightmost output column so every cluster wire runs strictly forward. Editor-only change: wires, func bodies, dashboard group/order and runtime behaviour are untouched; the original flow's own canvas (including its backward wires in the WTW/vent logic) stays as is.
- `clu0002` boot marker 0.6.2 -> 0.6.3; `clu-bootstrap.json` re-mirrored (positions copied exactly, still 26 nodes).

### Verified
- test/harness.js: 318 -> 327 checks; new layout section: cluster sits below the original flow, no cell collisions anywhere on the tab, 320x80 grid, strictly forward cluster wires, outputs rightmost.
- test/climate-migration-sim.js: 28/28 unchanged (green).

## [0.6.2] - 2026-12-10

### Changed
- Four-repo consistency round (with NR-Somfy, HeishamonNR-ha-bridge and HeishamonNR-update-tab):
  - **Fresh-rev rollback (HeashamonNR-ha-bridge pattern, functional fix):** the rollback POSTed the snapshot's own rev — any deploy in between (editor change, another tab's update) made that rev stale and the rollback would 409 forever. `clu0061` now preps a `GET /flows` instead of a direct POST (out2 rewired to `clu0045`), and the new `clu0064` (3 outputs) sits between the shared `GET /flows` node and the merge: on the rollback path (`_cluRb`) it takes the fresh rev from the response and POSTs the snapshot with it (`Node-RED-Deployment-Type: full`); on the normal update path it passes the message through to `clu0046` unchanged. A rollback 409 gets its own actionable sentence on toast + status; the 401 path clears the token and asks for a retry.
  - **Version widget:** new `clu0065` **Version** ui_text in the Current State group, fed by `clu0013`'s new second output ("Running climate version X." — the same sentence family as the other three updaters). `clu0013` boot now feeds both the Update status and the Version field.
  - **Deploy header:** the update deploy (`clu0052`) now carries `Node-RED-Deployment-Type: full`, matching Somfy/WP/bridge.
  - **Naming:** toast node `CLU update result` → `Toast`; toast topics `CLU error` → `Climate error`.
- `clu0002` boot marker 0.6.1 -> 0.6.2; `clu-bootstrap.json` re-mirrored (24 -> 26 nodes, exact copies, internal wires only). Placeholder count unchanged at 21, so the first-update toast still reports "21 local value(s) kept". Tab 137 -> 139 nodes.

### Verified
- test/harness.js: 292 -> 318 checks: clu0061/clu0064/clu0045 wiring, pass-through vs rollback path of the real `clu0064` func (fresh rev, legacy-array refusal, no-snapshot refusal), rollback-409 sentence, Version widget + toast naming, clu0013 two-output boot.
- test/climate-migration-sim.js: 26 -> 28 checks; the rollback phase now runs the real two-phase chain (GET prepped, snapshot POSTed byte-identically with the fresh rev).

## [0.6.1] - 2026-12-10

### Changed
- Updater hardening - backports the live-proven lessons from the NR-Somfy 0.7.x migration on the same Node-RED 5.0.1 instance:
  - Tab download moved from the pinned raw CDN URL (per-PoP edge that can serve a stale copy for minutes after a push) to the GitHub contents API: single origin, returned as a base64 envelope decoded in `clu0042` (`clu0040` preps the API URL, `clu0041` now returns `obj`).
  - Same-run version integrity gate: [Update from GitHub] now fetches `version.json` first (`clu0030` -> `clu0010`), `clu0012` stores the expected version (new second output) and `clu0042` refuses the deploy if the downloaded tab's own `clu0002` marker does not match it. A stale cached file can never deploy silently.
  - 60s timeouts on the six updater http nodes, so a dead call surfaces via the catch node instead of stalling the phase machine.
  - Persistent update status: every final outcome (deploy success/409, rollback, validation/palette/login refusals, http errors) also reaches the **Update status** text and is persisted to the file store; the boot path (`clu0013`) restores version + last outcome after a deploy restart (memory context resets by design, the file store survives).
  - A dropped connection on the deploy POST is reported as probably-success (the flows restart kills the HTTP response, observed live on the Somfy updater) instead of claiming nothing was deployed.
  - Rollback prep (`clu0061`) is two-output: the no-snapshot error now goes to toast + status instead of flowing into the deploy http node (which produced a misleading "no url" http error).
- `clu0002` boot marker 0.6.0 -> 0.6.1 (`clu-bootstrap.json` mirrored; placeholder count unchanged at 21, so the first-update toast still reports "21 local value(s) kept").

### Verified
- test/harness.js: 251 -> 292 checks: contents-API download, 60s timeouts, update-path wiring through the version check, the real `clu0012` gating (update continues, check does not), the real `clu0042` against base64-envelope fixtures (decode, version-skew refusal, corrupt/non-envelope refusal), outcome persistence to the file store (`clu0048`, `clu0063`), the deploy-drop catch message, and the boot restore.
- test/climate-migration-sim.js: 22 -> 26 checks; the simulated press now runs the real version-gate chain and the envelope decode.

## [0.6.0] - 2026-12-10

### Changed
- WTW AUTO control (`Sturing ventilatie`, `9a43413efc876ad0`) rebuilt from a stateless threshold (delta > setpoint AND badkamer > 60) into a state machine, after a live 7h40 night run (9-10 Dec) spent mostly on a ~62% plateau decaying < 0.3%/hr:
  - ON: badkamer >= 65 starts immediately (delta gate bypassed: fresh shower peak), or 60 < badkamer < 65 with the existing delta gate. The delta gate now only gates STARTING a run; an ongoing run ends on <= 55 or a plateau, not on a mid-run delta dip.
  - OFF: badkamer <= 55 (hysteresis, stops the hourly on/off bouncing around 60), or a plateau stop: decay < 0.3%/hr over the last 45 min while the run is >= 45 min old, followed by a 45 min AUTO pause.
  - A new >= 65 peak breaks the pause. MANUAL override keeps priority; the Hoog-relais logic and all six output contracts are unchanged.
  - AUTO state lives in the global FILE store (`Climate.Ventilation.Auto`: aan/sinds/log[]/pauseTot) so it survives deploy restarts (memory context resets by design). No nodes added/removed: exactly two `func` fields changed.
  - `Status JSON` (`ha_vent_status_fn`) publishes an additive `reden` field (drempel/piek/drogen/doel/plateau/pauze/rust/handmatig) next to modus/hand/aan; the HA discovery config is unchanged.
- `clu0002` boot marker 0.5.2 -> 0.6.0 (`clu-bootstrap.json` mirrored; placeholder count unchanged at 21, so the first-update toast stays "21 local value(s) kept").

### Verified
- test/harness.js: +21 checks (230 -> 251): behaviour simulation of the real Sturing func against a file-store mock (cold start, hysteresis, doel, plateau stop with exactly 45 min pause, pause blocks restart, peak breaks pause, delta gate, MANUAL priority, payload shape) and Status JSON reden parsing incl. backward compatibility without the Reden field.
- test/climate-migration-sim.js unchanged: 22/22 against the modified tab (carried = 21 placeholders, unfilled = 0, rollback snapshot intact).

## [0.5.2] - 2026-12-03

### Changed
- Shelly/Domoticz topic sweep: the 14 remaining house-literal sensor topics are now carry-over-protected placeholders (21 placeholder fields total, was 7):
  - 10x Shelly Plus H&T topics → `shellies/${SHELLY_HT_<ROOM>}/status/{temperature|humidity}:0` (badkamer, slaapkamer, gym, 2e verdieping, kinderkamer).
  - 3x Shelly Wall Display topics → `shellies/${SHELLY_WD_WOONKAMER}/status/{temperature|thermostat}:0` and `shellies/${SHELLY_WD_WOONKAMER_HUM}/status/humidity:0`. Deliberately two DISTINCT placeholder names: the live tab carries two device spellings (`ShellyWallDisplayx2i-Woonkamer` for temperature/thermostat — the RTC-critical feed — and `ShellyWallDisplay2xi-Woonkamer` for humidity). The humidity spelling is a suspected dead topic (typo), but carry-over preserves live behaviour byte-identically; verify the real hostname on the device before merging the two.
  - `domoticz/out/Stroom` → `domoticz/out/${DOMOTICZ_DEVICE_STROOM}` (P1 Stroom feed).
  - `domoticz/in` stays literal: the standard house-independent Domoticz command topic.
- No functional node added/removed; exactly 14 `topic` fields changed, `clu0002` version bumped. First-update toast on the live old-flow instance now reports "21 local value(s) kept".

### Tested
- Harness 197→230: sweep node-by-node topic asserts, sweep-completeness rule (no `shellies/` or `domoticz/out/` literal may ship in an mqtt-in topic), the `domoticz/in` literal rule, the distinct-Wall-Display-placeholder guard, and a pre-sweep carry-over fixture (live fixture with the v0.5.1 literals → carry-over returns exactly those literals).
- Migration sim 17→22: fixture now fills the swept topics with the REAL device ids and asserts the merged topics are byte-identical to the live values (incl. both Wall Display spellings and the domoticz Stroom topic).

## [0.5.1] - 2026-12-03

### Fixed
- Silent-stall gap: the updater had no catch node at all, so a failed HTTP call during an update (connection refused, timeout, DNS) never reached the toast - the phase machine simply stopped with no feedback. New `Catch: HTTP errors` (`clu0062`), scoped to the updater's six http nodes, feeds a reporter (`clu0063`) that toasts which node failed and that nothing was deployed.
- The WTW state-feedback topic (`a51fd090f7fd4828`) still carried the house literal `zwave/19/37/1/targetValue` while its command siblings were placeholderized - safe for the first update (repo == live) but not carry-over-protected. Now `zwave/${ZW_NODE_UTILITY}/${ZW_DEVICE_WTW}/1/targetValue`, so updates keep the instance value like every other house value.
- Cache-buster added to the pinned raw download URL (`clu0040`): raw.githubusercontent.com's CDN can serve a stale file for a few minutes after a push (observed ~4 min during the SomfyNR releases); the buster makes an update right after a release fetch the fresh pinned tab.

### Added
- `clu-bootstrap.json`: the 24-node updater set (buttons, phase functions, http nodes, catch/reporter, toast, boot/version), zero house values, wires all internal. One-time drop-in for an instance still running the old flow: import just this file, deploy, press [Update from GitHub] - the existing tab and its values are NOT removed first; the carry-over merge needs them in place. The updater dashboard widgets live on SomfyNR-owned groups of the shared `Zonneschermen` page, which exist live regardless of pilot order. The harness asserts the bootstrap file stays an exact subset of the pinned tab.
- `test/climate-migration-sim.js`: runs the REAL distributed brain through the exact live-migration path (old filled flow + imported bootstrap nodes -> update -> merge -> palette -> deploy -> rollback, plus the new catch path) and asserts the first-update report.

## [0.5.0] - 2026-12-03

### Added
- Drop-in self-update: merge carry-over in `merge tab by id, prep POST /flows` (`clu0046`). When a downloaded node's id exists locally, every field the repo ships as a `${...}` placeholder keeps the locally-filled value; code fields (`func`, `info`, `template`) always come from the repo. A GitHub update no longer resets filled placeholders. The deploy toast reports the number of values kept and the nodes that still have unfilled placeholders (new nodes without a local counterpart).
- Harness updater fixtures (28 -> 55 checks): `clu0002` local version cross-checked against `version.json` (the README already claimed this), and the real `clu0046` / `clu0052` / `clu0048` code executed against a filled-instance bootstrap fixture.

### Fixed
- Palette pre-flight refused every update (latent since v0.4.0, which never ran against a live instance): `tab` and `group` are editor constructs, never registered palette types, so they never appear in `GET /nodes` and the check reported them as missing. Both types are now exempt; the check also accepts module-shaped `GET /nodes` responses (`.nodes[].types`).
- Rollback was a no-op (latent since v0.4.0): `clu0046` stored `CLU_previous` as a reference to the flows array and then merged in place, so [Rollback last update] would have re-deployed the merged state. The snapshot is now a deep copy; the harness asserts the snapshot is not the merged array and still matches the pre-merge state.

## [0.4.0] - 2026-12-02

### Added
- Updater hardening (all additive, drop-in): palette pre-flight (`GET /nodes`) before every deploy — the update is refused if the new tab uses node types not installed; pre-update flows snapshot kept in the memory store; **[Rollback last update]** button re-deploys the snapshot via the same atomic `POST /flows` path. Update toast now points to the rollback button.
## [0.3.0] - 2026-12-02

### Added
- Self-update section (`clu*` nodes) modeled on the HeishamonNR-update-tab pattern: dashboard buttons [Check for updates] and [Update from GitHub] on the shared Zonneschermen page. Check fetches `version.json` via the GitHub API and compares against the locally installed version; Update downloads `climate-tab.json` from the pinned repo raw URL, validates it (JSON array, unique ids, tab node present), merges into the running flows by node id via the Node-RED Admin API (`GET /flows`, atomic `POST /flows` with rev), and reports via toast. Admin base defaults to `http://127.0.0.1:1880` (override with `CLIMATE_ADMIN_BASE`); if adminAuth is enabled, credentials come only from `CLIMATE_ADMIN_USER`/`CLIMATE_ADMIN_PASS` env vars and the bearer token lives in the memory store. All updater state is memory-only; nothing credential-like is persisted or committed.

### Changed
- Consolidated the two near-identical OpenWeatherMap store functions (`Windsnelheid`, `Temperatuur (C)`) into one two-output function node (`1a48aedc1dea6edb`, now "OWM: wind + outside temp"); the OWM input node feeds it once. Node `f158f20182dfa7d7` removed — delete it on the instance after merge. Node count 114 -> 131 (18 updater nodes added, 1 removed).

## [0.2.0] - 2026-12-02

### Security
- Removed a live InfluxDB write token that was committed in v0.1.0 (`Send Test Data` inject node). The token was exposed in a public repository and must be treated as leaked: rotate/revoke it in InfluxDB. Repository history was rewritten to purge the token from all commits.

### Changed
- First genericization sweep, id-stable (all node ids, wires and link contracts unchanged; node count still 114; harness green):
  - `Direct to Influx` http request URL: internal host/org/bucket replaced with `${INFLUXDB_HOST}` / `${INFLUXDB_ORG}` / `${INFLUXDB_BUCKET}` placeholders.
  - `Send Test Data` inject headers: token replaced with `${INFLUXDB_TOKEN}` placeholder.
  - Z-Wave topics exposing house layout (bathroom button node/device, utility-closet WTW node/device) replaced with `${ZW_*}` placeholders.
- House-specific values are now supplied at deploy time; see README "Deploy-time configuration".

### Removed
- Full flows export file from the repository and from all of git history.

## [0.1.0] - 2026-12-02

### Added
- Baseline extraction of the `Climate` tab from the 2026-12-02 flows export: 114 nodes = 113 flow nodes on tab `Climate` + tab node, node ids unchanged, byte-verified against the source instance.
- `test/harness.js` structural harness: tab id/label, unique ids, in-tab wires, link contracts (6 link outs into HeishaMoNR [WP Input], incl. the heat-pump RTC room-temperature feed, plus the Wind link out consumed by SomfyNR), config-id allowlists, no subflow instances, semver check on `version.json`.
- README with contents, external dependencies, global-context contract, backlog, and import/merge model.

