import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import type { TargetKind } from './sim'

// ---------------------------------------------------------------------------
// i18n – mängu keeled: EN (vaikimisi) ja ET (eesti keel).
// Keele valik: URL-i path '/ET' → localStorage 'dw_lang' → vaikimisi 'en'.
// Keelevahetus uuendab URL-i (history.replaceState), et linki saaks jagada:
// https://dronewars.pages.dev/ET avab eestikeelse versiooni.
// ---------------------------------------------------------------------------

export type Lang = 'en' | 'et'

const LANG_STORAGE_KEY = 'dw_lang'

function detectLang(): Lang {
  try {
    if (/^\/et(\/|$)/i.test(window.location.pathname)) return 'et'
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'et' || saved === 'en') return saved
  } catch {
    /* ignore */
  }
  return 'en'
}

function applyUrl(lang: Lang): void {
  try {
    const path = lang === 'et' ? '/ET' : '/'
    if (window.location.pathname !== path) window.history.replaceState(null, '', path)
  } catch {
    /* ignore */
  }
}

// --- Sõnastikud --------------------------------------------------------------
// Flat võtmed kujul 'sektssioon.võti'; {nimi} on interpolatsiooni koht.

const EN: Record<string, string> = {
  // Header
  'header.startCampaign': 'Start campaign',
  'header.newScenario': 'New scenario',
  'header.about': 'About',
  'header.difficulty': 'Difficulty',
  'header.difficultyTitle':
    'Difficulty – enemy aggression. Recruit: grace period, rarer attacks. Commander: relentless. Change before starting.',
  'header.seedPlaceholder': 'Seed (optional)',
  'header.seedTitle':
    'Map seed – same seed = same map. Enter a number, then New scenario. Empty = random.',
  'header.language': 'Language',

  // Nav
  'nav.map': 'Map',
  'nav.targets': 'Targets',
  'nav.details': 'Details',
  'nav.log': 'Log',
  'nav.command': 'Command Center',
  'nav.rnd': 'R&D',
  'nav.cities': 'Cities',
  'nav.front': 'FRONT',
  'nav.frontTip':
    'Front line position – destroy targets to push it east. WIN: destroy ALL enemy targets (every bridge, depot, HQ, airfield, SAM, radar, enemy FOB)',
  'nav.citiesLabel': 'CITIES',
  'nav.citiesLeft': 'Cities left {a}/{b}',
  'nav.citiesTip': 'LOSE: all 12 cities destroyed ends the campaign',
  'nav.shortRange': 'Short-range drones (≤1000 km)',
  'nav.longRange': 'Long-range drones (>1000 km)',
  'nav.rockets': 'Rockets',
  'nav.stockLine': '{name} · range {range} km · stock {stock}',

  // Banners
  'banner.scenarioReady':
    'Scenario ready – time is frozen. Explore the map and plan your first strikes, then press Start campaign in the header.',
  'banner.paused': 'PAUSED – simulation frozen (P / Start to resume)',
  'banner.campaignOver': 'Campaign over – {result} · New scenario to restart',
  'banner.victory': 'victory',
  'banner.defeat': 'defeat',

  // Sidebar (App)
  'sidebar.retaliation':
    'RETALIATION IMMINENT – enemy wave forming against your launch area',
  'sidebar.enemyInbound': '{n} enemy attack{s} inbound',
  'sidebar.enemyInboundPlural': 's',
  'sidebar.activeMissions': 'Active missions',
  'sidebar.buildFob': 'Build FOB ({a}/{b})',
  'sidebar.cancelFob': 'Cancel FOB placement',
  'sidebar.buildFobTitleStart': 'Start the campaign first',
  'sidebar.buildFobTitleLimit': 'FOB limit reached ({a}/{b}) – destroy a FOB to free a slot',
  'sidebar.buildFobTitleOk': 'Place a new FOB on occupied territory',
  'sidebar.fobPlacementHint':
    'Click on the map in the green band east of the front line (within 400 km) to place the FOB.',
  'sidebar.relocateHint':
    'Click on the map in the green band to relocate {name} – takes {s}s at 1x to set up there.',
  'sidebar.fobLost':
    'FOB lost – slot free ({a}/{b}). Rebuild now to keep short-range reach; the enemy prioritizes FOBs.',
  'sidebar.fobDestroyed': 'DESTROYED',
  'sidebar.fobSettingUp': 'Setting up… {n} ticks left',
  'sidebar.fobOperational': 'Operational',
  'sidebar.relocateFob': 'Relocate FOB',
  'sidebar.relocateActive': 'Click map to place…',
  'sidebar.close': 'Close',

  // SpeedControls
  'speed.pause': 'Pause',
  'speed.resume': 'Resume',
  'speed.pauseTitle': 'Pause (P / Start)',
  'speed.paused': '(PAUSED)',

  // CommandCenter
  'cc.title': 'Enemy targets behind the lines',
  'cc.all': 'All',
  'cc.searchPlaceholder': 'Search name…',
  'cc.sortName': 'A–Z',
  'cc.sortDistance': 'Distance',
  'cc.sortHp': 'HP %',
  'cc.sortTitle': 'Sort targets',
  'cc.inRange': 'In range',
  'cc.inRangeTitle': 'Only targets within range of some asset (max {max} km)',
  'cc.destroyed': '– DESTROYED',
  'cc.building': '– BUILDING {n}',
  'cc.rowInfo': 'HP {hp}/{maxHp} · {dist} km · AD est {ad}% · intel {intel}%',
  'cc.planning': 'Mission planning',
  'cc.selectTarget': 'Select a target from the list or on the map.',
  'cc.noAssetInRange': 'No asset in range for this target (distance ~{d} km).',
  'cc.outOfStock': 'All in-range assets are out of stock – wait for production.',
  'cc.assetLabel': 'Asset (in range & in stock)',
  'cc.assetOption': '{name} (stock {stock}, range {range} km)',
  'cc.countLabel': 'Count',
  'cc.useAll': 'Use all ({n})',
  'cc.useHalf': 'Use half',
  'cc.distance': 'Distance',
  'cc.flightTime': 'Flight time (1x)',
  'cc.lossRisk': 'Loss risk en route',
  'cc.enRouteLosses': 'Estimated losses en route',
  'cc.enRouteThreat': 'Estimated route exposure',
  'cc.enRouteLossesHint':
    'Estimate based on available intel and spatial sampling — not a guarantee. The engine removes one drone each time the actual exposure counter crosses a whole number, but the displayed value relies on possibly incomplete intelligence. Low intel confidence means the estimate is unreliable, NOT that the route is safe.',
  'cc.moderate': 'moderate',
  'cc.high': 'high',
  'cc.estimatedLosses': 'est. losses',
  'cc.toFirstLoss': 'to first est. loss',
  'cc.terminalRisk': 'AA defence estimate',
  'cc.terminalRiskHint':
    'Estimated terminal air defence strength based on player intel (capped at 95%). Shown independently of intel confidence — low confidence means the estimate is unreliable, not that the target is safe.',
  'cc.intelConfidence': 'Intel confidence',
  'cc.intelConfidenceHint':
    'Reliability of the intelligence estimate. Decays over time, refreshed by satellite passes. Low confidence means the defence estimate may be inaccurate — it does NOT mean the target is safe.',
  'cc.dataInsufficient': 'Data insufficient',
  'cc.low': 'low',
  'cc.stockRange': 'Assets in stock · range',
  'cc.launch': 'Launch mission',
  'cc.activeMissions': 'Active missions',

  // CityPanel
  'city.title': 'City: {name}',
  'city.destroyed': 'DESTROYED',
  'city.damaged': 'DAMAGED',
  'city.operational': 'OPERATIONAL',
  'city.ad': 'Air defense',
  'city.level': 'Level',
  'city.zone': 'Zone',
  'city.terminal': 'Terminal intercept',
  'city.weakened': '(weakened by damage)',
  'city.construction': 'CONSTRUCTION IN PROGRESS… {n} TICKS REMAINING',
  'city.buildAD': 'Build AD battery → level {n}',
  'city.repair': 'Repair',
  'city.crewsBusy': 'Repair crews busy',
  'city.locations': '{a}/{b} locations',
  'city.repairing3x': 'this city: repairing at 3x speed',
  'city.stopBoost': 'Stop repair boost',
  'city.startBoost': 'Accelerate repair (3x)',
  'city.cannotRepair': 'Destroyed cities cannot be repaired yet.',

  // OperationsPanel
  'op.noActive': 'No active missions.',
  'op.enemy': 'ENEMY · ',
  'op.assets': 'assets {a}/{b}',
  'op.abort': 'Abort',
  'op.recent': 'Recent',
  'op.dmg': '· {n} dmg',

  // ResearchPanel
  'rnd.title': 'Research & Development',
  'rnd.subtitle':
    'One research at a time – progress advances only while the campaign is running. Choose what to invest time in.',
  'rnd.branch.production.name': 'Faster production',
  'rnd.branch.production.desc': 'Build time -15% per level',
  'rnd.branch.speed.name': 'Faster flight',
  'rnd.branch.speed.desc': 'Asset speed +15% per level',
  'rnd.branch.payload.name': 'Bigger payload',
  'rnd.branch.payload.desc': 'Damage +20% per level',
  'rnd.branch.fob.name': 'Extra FOB slot',
  'rnd.branch.fob.desc': '+1 max FOB (3 → 4) · long research',
  'rnd.level': 'Level',
  'rnd.researching': 'RESEARCHING… {p}% ({a}/{b} TICKS)',
  'rnd.maxLevel': 'MAX LEVEL',
  'rnd.researchBtn': 'Research L{n} (~{s}s at 1x)',
  'rnd.escalation': 'Enemy escalation',
  'rnd.tierText':
    'Enemy tier: {t} – over time their assets become faster and hit harder. Expect heavier attacks as the campaign drags on.',
  'rnd.fobTitle': 'Forward operating bases',
  'rnd.fobText':
    "FOBs active: {a} / {b} – build them from the Map tab ('Build FOB' button) on occupied territory east of the front line, or select an existing FOB on the map to relocate it. They shorten strike routes, but have no air defense and can be destroyed easily.",

  // EventLog
  'log.title': 'Event log',
  'log.events': '{n} EVENTS',
  'log.empty': 'No events yet – start the campaign.',

  // ObjectivesPanel
  'obj.title': 'Objectives',
  'obj.firstStrike': 'Launch your first strike',
  'obj.buildFob': 'Build a forward operating base',
  'obj.buildAD': 'Build an AD battery (level 2+)',
  'obj.advanceFront': 'Advance the front line',
  'obj.research': 'Complete a research',
  'obj.destroyAll': 'Destroy ALL enemy targets (win condition)',
  'obj.doctrine': 'Doctrine: AD early → FOBs forward → replace losses immediately',

  // CitiesPanel
  'cities.title': 'Cities overview',
  'cities.held': '{a}/{b} HELD',
  'cities.ok': 'OK',
  'cities.damaged': 'DAMAGED',
  'cities.destroyed': 'DESTROYED',
  'cities.repair': 'REPAIR 3x',
  'cities.inbound': '{n} INBOUND',
  'cities.footer': 'Click a city to open its panel (AD build, repair boost)',

  // Briefing (ObjectivesOverlay)
  'briefing.title': 'Mission briefing',
  'briefing.intro':
    'You command the drone forces of a small defender nation against a much larger adversary.',
  'briefing.winLose':
    'WIN: destroy ALL enemy targets – every bridge, depot, HQ, airfield, SAM site, radar and enemy FOB. LOSE: all 12 cities destroyed. Watch the FRONT and CITIES counters in the nav bar.',
  'briefing.step1.title': '1. Select a target',
  'briefing.step1.text':
    '– click an enemy object on the map or in Command Center. Check distance, flight time and loss risk before launching.',
  'briefing.step2.title': '2. Launch strikes',
  'briefing.step2.text':
    '– watch your drones fly in real time on the map. Bomb SAM sites off the route first. Expect retaliation against your launch area after each destroyed target.',
  'briefing.step3.title': '3. Defend',
  'briefing.step3.text':
    '– follow the command doctrine below; it is what keeps your cities alive.',
  'briefing.doctrine.title': 'Command doctrine – the loop that wins',
  'briefing.doctrine.1.lead': 'AD first.',
  'briefing.doctrine.1.text':
    'Upgrade city air defenses to level 2–3 early (click a city → Build AD). City AD attrits every incoming enemy wave – skip this and cities fall fast.',
  'briefing.doctrine.2.lead': 'FOBs forward.',
  'briefing.doctrine.2.text':
    'Build FOBs east of the front line – short-range drones reach far deeper when launching from them.',
  'briefing.doctrine.3.lead': 'Replace losses immediately.',
  'briefing.doctrine.3.text':
    'The enemy prioritizes your FOBs (they have no AA). When one is destroyed, rebuild at once – the Build FOB slot frees up.',
  'briefing.doctrine.4.lead': 'Move with the front.',
  'briefing.doctrine.4.text':
    'Relocate FOBs east as the front advances, or they fall out of range.',
  'briefing.doctrine.5.lead': 'Strike from FOBs.',
  'briefing.doctrine.5.text':
    'Retaliation hits your launch area – launching from a FOB means the FOB takes the hit, not your city.',
  'briefing.controls':
    'Keyboard: arrows/WASD navigate · Enter confirm · Esc back · P pause · +/- speed · Gamepad supported · Auto-pause after 60 s idle',
  'briefing.start': 'Start campaign',
  'briefing.explore': 'Explore map first',

  // Audio
  'audio.title': 'Audio settings',
  'audio.music': 'Music',
  'audio.sfx': 'Sound effects',
  'audio.on': 'ON',
  'audio.off': 'OFF',
  'audio.nowPlaying': 'Now playing',
  'audio.nextTrack': 'Next track',
  'audio.volumeMusic': 'Music volume',
  'audio.volumeSfx': 'Sound effects volume',
  'audio.volumeDialogue': 'Dialogue volume',
  'audio.close': 'Close',

  // Settings (header'i hammasratas avab selle popup'i — heli + animatsioonid)
  'settings.title': 'Settings',
  'settings.animations': '3D destruction animations',
  'settings.animationsHint':
    'Show a 3D animation when an enemy object is destroyed. Can also be disabled from the animation window itself.',

  // Destruction animation window
  'destr.disable': 'Disable animations',
  'destr.destroyedLabel': 'TARGET DESTROYED',
  'destr.cityLostLabel': 'CITY LOST',

  // AboutPopup
  'about.intro':
    'DroneWars – a strategic drone-warfare simulation. You command the drone forces of a small defender nation in an active conflict against a much larger adversary: plan strikes deep behind enemy lines, bomb air defenses off the route first, watch your drones fly on the strategic map, defend your cities – and push the front line east, one destroyed target at a time.',
  'about.objective':
    'Objective: destroy ALL enemy targets to win – every bridge, depot, HQ, airfield, SAM site, radar and enemy FOB. Lose all 12 cities and the campaign fails. Watch the FRONT and CITIES counters in the nav bar.',
  'about.doctrine.title': 'Command doctrine – the loop that wins',
  'about.doctrine.1':
    'AD first – upgrade city air defenses to level 2–3 early; city AD attrits every incoming enemy wave.',
  'about.doctrine.2':
    'FOBs forward – build FOBs east of the front; short-range drones reach far deeper from them.',
  'about.doctrine.3':
    'Replace losses immediately – the enemy prioritizes your FOBs (no AA); rebuild destroyed ones at once.',
  'about.doctrine.4': 'Move with the front – relocate FOBs east as the front advances.',
  'about.doctrine.5':
    'Strike from FOBs – retaliation hits your launch area, so let the FOB take the hit instead of your city.',
  'about.tech': 'Tech stack',
  'about.developed': 'Developed using Mistral 5 Flash',
  'about.controls': 'Controls',
  'about.controlsText':
    'Keyboard: arrows/WASD = navigate, Enter = confirm, Esc = back, P = pause, +/- = speed\nGamepad: d-pad/left stick = navigate, A = confirm, B = back, Start = pause, LB/RB = speed\nMouse: drag = pan map, wheel = zoom, click = select target/city\nAuto-pause: simulation pauses automatically after 60 s without any input',
  'about.close': 'Close (Esc/B)',

  // GameOverOverlay
  'over.victory': 'VICTORY',
  'over.defeat': 'CAMPAIGN FAILED',
  'over.victoryText':
    'Every enemy target destroyed – the adversary has been driven out and the occupied territory is liberated.',
  'over.defeatText': 'All cities have been lost. The drone command can no longer operate.',
  'over.stat.gameTime': 'Game time',
  'over.stat.targetsDestroyed': 'Targets destroyed',
  'over.stat.citiesHeld': 'Cities held',
  'over.stat.frontAdvance': 'Front advance',
  'over.stat.missionsLaunched': 'Missions launched',
  'over.stat.enemyAttacks': 'Enemy attacks faced',
  'over.newScenario': 'New scenario',
  'over.viewBattlefield': 'View battlefield',

  // MapView
  'map.title': 'Tactical map',
  'map.hoverCoords': 'HOVER FOR COORDS',
  'map.seed': 'SEED',
  'map.legend.city': 'City',
  'map.legend.enemyTarget': 'Enemy target',
  'map.legend.frontLine': 'Front line',
  'map.legend.border': 'Border',
  'map.legend.yourFob': 'Your FOB',
  'map.legend.fobBuilding': 'FOB building',
  'map.hint': 'drag = pan · wheel = zoom · double-click = reset',
  'map.canvasTitle': 'Drag = pan · Wheel = zoom · Double-click = reset view',

  // AttackScene
  'scene.strikeOn': 'strike on',
  'scene.assetsArrived': 'assets arrived',
  'scene.close': 'Close (Esc/B)',
  'scene.result': 'Strike result',
  'scene.target': 'Target:',
  'scene.launchedArrivedLost': 'launched: {a} · arrived: {b} · lost total: {c}',
  'scene.damageToTarget': 'Damage to target',
  'scene.inProgress': '(attack still in progress)',
  'scene.targetHp': 'Target HP',
  'scene.destroyed': '– DESTROYED',
  'scene.continue': 'Continue',

  // Map-first paneelid
  'panel.selectHint': 'Select an object on the map or in the list to see its details here.',
  'err.campaignOver': 'Campaign is over',
  'err.targetDestroyed': 'Target already destroyed',
  'err.onlyInStock': 'Only {n} in stock',
  'err.noAsset': 'No asset in range & in stock for this target',

  // New scenario popup
  'newscenario.title': 'New scenario',
  'newscenario.difficulty': 'Difficulty',
  'newscenario.seed': 'Seed (optional)',
  'newscenario.seedHint': 'Same seed = same map. Leave empty for random.',
  'newscenario.create': 'Create scenario',
  'newscenario.cancel': 'Cancel',
  'diff.recruit.desc': 'Grace period (6 min), rarer attacks, weaker retaliation – for learning the ropes.',
  'diff.veteran.desc': 'Standard difficulty – the intended experience.',
  'diff.commander.desc': 'Relentless attacks, no grace period – for seasoned commanders.',

  // DW-MISSION-001 – scenario framework UI (menu/briefing/pause/debriefing)
  'header.menu': 'Menu',
  'menu.title': 'Select mission',
  'menu.subtitle': 'All scenarios are available immediately – no unlocks, no accounts.',
  'menu.openBriefing': 'Open briefing',
  'menu.duration': 'Est. duration',
  'menu.placeholderArt': 'Placeholder art',
  'menu.errorUnknown': 'Unknown scenario – returned to mission selection.',
  'menu.errorLoad': 'Mission failed to start – returned to mission selection.',
  'menu.back': 'Back',
  'brief.objective': 'Primary objective',
  'brief.rules': 'Scenario rules',
  'brief.defeat': 'Defeat condition',
  'brief.start': 'Start mission',
  'brief.back': 'Back to missions',
  'briefing.continue': 'Continue',
  'loading.title': 'Loading mission…',
  'pause.title': 'Mission menu',
  'pause.resume': 'Resume',
  'pause.restart': 'Restart mission',
  'pause.quit': 'Quit to scenario selection',
  'pause.settings': 'Settings',
  'pause.confirmRestart': 'Restart mission? Current progress will be lost.',
  'pause.confirmQuit': 'Quit to scenario selection? Current progress will be lost.',
  'pause.confirmYes': 'Confirm',
  'pause.confirmNo': 'Cancel',
  'pause.noSaveNote': 'No mission save in this release – progress is lost on exit or refresh.',
  'debrief.title': 'Mission debriefing',
  'debrief.retry': 'Retry mission',
  'debrief.select': 'Select mission',
  'debrief.duration': 'Session duration',
  'debrief.scenario': 'Scenario',
}

const ET: Record<string, string> = {
  // Header
  'header.startCampaign': 'Alusta kampaaniat',
  'header.newScenario': 'Uus stsenaarium',
  'header.about': 'Teave',
  'header.difficulty': 'Raskusaste',
  'header.difficultyTitle':
    'Raskusaste – vaenlase agressiivsus. Recruit: grace-periood, harvemad rünnakud. Commander: halastamatu. Muuda enne alustamist.',
  'header.seedPlaceholder': 'Seed (valikuline)',
  'header.seedTitle':
    'Kaardi seed – sama seed = sama kaart. Sisesta number ja vajuta Uus stsenaarium. Tühi = juhuslik.',
  'header.language': 'Keel',

  // Nav
  'nav.map': 'Kaart',
  'nav.targets': 'Objektid',
  'nav.details': 'Detailid',
  'nav.log': 'Logi',
  'nav.command': 'Juhatus',
  'nav.rnd': 'R&D',
  'nav.cities': 'Linnad',
  'nav.front': 'RINNE',
  'nav.frontTip':
    'Rindejoone asukoht – hävita objekte, et seda itta liigutada. VÕIT: hävita KÕIK vaenlase objektid (iga sild, depoo, staap, lennuväli, SAM, radar, vaenlase FOB)',
  'nav.citiesLabel': 'LINNAD',
  'nav.citiesLeft': 'Linnu alles {a}/{b}',
  'nav.citiesTip': 'KAOTUS: kõik 12 linna hävitatud lõpetab kampaania',
  'nav.shortRange': 'Lähimaadroonid (≤1000 km)',
  'nav.longRange': 'Kaugmaadroonid (>1000 km)',
  'nav.rockets': 'Raketid',
  'nav.stockLine': '{name} · ulatus {range} km · ladu {stock}',

  // Banners
  'banner.scenarioReady':
    'Stsenaarium valmis – aeg on külmutatud. Uuri kaarti ja planeeri esimesed löögid, seejärel vajuta päises Alusta kampaaniat.',
  'banner.paused': 'PAUS – simulatsioon külmutatud (P / Start jätkamiseks)',
  'banner.campaignOver': 'Kampaania läbi – {result} · alustamiseks uus stsenaarium',
  'banner.victory': 'võit',
  'banner.defeat': 'kaotus',

  // Sidebar (App)
  'sidebar.retaliation':
    'KÄTTEMAKS LÄHENEB – vaenlase laine moodustumas sinu stardiala vastu',
  'sidebar.enemyInbound': '{n} vaenlase rünnak{s} teel',
  'sidebar.enemyInboundPlural': 'ut',
  'sidebar.activeMissions': 'Aktiivsed missioonid',
  'sidebar.buildFob': 'Ehita FOB ({a}/{b})',
  'sidebar.cancelFob': 'Tühista FOB ehitamine',
  'sidebar.buildFobTitleStart': 'Alusta kõigepealt kampaaniat',
  'sidebar.buildFobTitleLimit': 'FOB limiit täis ({a}/{b}) – hävita FOB, et koht vabaneks',
  'sidebar.buildFobTitleOk': 'Paiguta uus FOB okupeeritud territooriumile',
  'sidebar.fobPlacementHint':
    'Klõpsa kaardil rohelises vööndis rindejoonest idas (400 km raadiuses), et FOB paigutada.',
  'sidebar.relocateHint':
    'Klõpsa kaardil rohelises vööndis, et {name} ümber paigutada – püstitamine võtab 1x kiirusel {s}s.',
  'sidebar.fobLost':
    'FOB kaotatud – koht vaba ({a}/{b}). Ehita kohe uus, et lähimaa ulatus säiliks; vaenlane eelistab FOB-e.',
  'sidebar.fobDestroyed': 'HÄVITATUD',
  'sidebar.fobSettingUp': 'Püstitamisel… {n} ticki jäänud',
  'sidebar.fobOperational': 'Töökorras',
  'sidebar.relocateFob': 'Liiguta FOB',
  'sidebar.relocateActive': 'Klõpsa kaardile…',
  'sidebar.close': 'Sulge',

  // SpeedControls
  'speed.pause': 'Paus',
  'speed.resume': 'Jätka',
  'speed.pauseTitle': 'Paus (P / Start)',
  'speed.paused': '(PAUS)',

  // CommandCenter
  'cc.title': 'Vaenlase objektid joone taga',
  'cc.all': 'Kõik',
  'cc.searchPlaceholder': 'Otsi nime…',
  'cc.sortName': 'A–Z',
  'cc.sortDistance': 'Kaugus',
  'cc.sortHp': 'HP %',
  'cc.sortTitle': 'Sorteeri sihtmärke',
  'cc.inRange': 'Ulatuses',
  'cc.inRangeTitle': 'Ainult sihtmärgid, mis on mõne vahendi ulatuses (max {max} km)',
  'cc.destroyed': '– HÄVITATUD',
  'cc.building': '– EHITAMISEL {n}',
  'cc.rowInfo': 'HP {hp}/{maxHp} · {dist} km · AD hinnang {ad}% · luure {intel}%',
  'cc.planning': 'Missiooni planeerimine',
  'cc.selectTarget': 'Vali sihtmärk nimekirjast või kaardilt.',
  'cc.noAssetInRange': 'Selle sihtmärgi jaoks pole vahendit ulatuses (kaugus ~{d} km).',
  'cc.outOfStock': 'Kõik ulatuses olevad vahendid on laost otsas – oota tootmist.',
  'cc.assetLabel': 'Vahend (ulatuses ja laos)',
  'cc.assetOption': '{name} (ladu {stock}, ulatus {range} km)',
  'cc.countLabel': 'Kogus',
  'cc.useAll': 'Kasuta kõik ({n})',
  'cc.useHalf': 'Kasuta pooli',
  'cc.distance': 'Kaugus',
  'cc.flightTime': 'Lennuaeg (1x)',
  'cc.lossRisk': 'Kadude risk teel',
  'cc.enRouteLosses': 'Hinnangulised kaotused teel',
  'cc.enRouteThreat': 'Hinnanguline oht lennuteel',
  'cc.enRouteLossesHint':
    'Hinnang olemasolevate luureandmete ja ruumilise sampling’u põhjal — mitte garantii. Engine eemaldab drooni iga kord, kui tegelik exposure counter ületab täisarvu, aga kuvatav väärtus põhineb võimalikult mittetäielikel luureandmetel. Madal luure usaldusväärsus tähendab, et hinnang võib olla ebatäpne — MITTE et teekond on ohutu.',
  'cc.moderate': 'mõõdukas',
  'cc.high': 'kõrge',
  'cc.estimatedLosses': 'hinnang. kaotused',
  'cc.toFirstLoss': 'esimese hinnang. kaotuseni',
  'cc.terminalRisk': 'Õhutõrje hinnanguline tugevus',
  'cc.terminalRiskHint':
    'Hinnanguline terminali õhutõrje tugevus luureandmete põhjal (maksimaalselt 95%). Ei sõltu luureandmete usaldusväärsusest — madal usaldusväärsus tähendab, et hinnang võib olla ebatäpne, MITTE et sihtmärk on ohutu.',
  'cc.intelConfidence': 'Luureandmete usaldusväärsus',
  'cc.intelConfidenceHint':
    'Luurehinnangu usaldusväärsus. Väheneb ajaga, värskendatakse satelliidi ülelende. Madal usaldusväärsus tähendab, et õhutõrje hinnang võib olla ebatäpne — see EI tähenda, et sihtmärk on ohutu.',
  'cc.dataInsufficient': 'Andmed puuduvad',
  'cc.low': 'madal',
  'cc.stockRange': 'Vahendeid laos · ulatus',
  'cc.launch': 'Käivita missioon',
  'cc.activeMissions': 'Aktiivsed missioonid',

  // CityPanel
  'city.title': 'Linn: {name}',
  'city.destroyed': 'HÄVITATUD',
  'city.damaged': 'KAHJUSTATUD',
  'city.operational': 'TÖÖKORRAS',
  'city.ad': 'Õhutõrje',
  'city.level': 'Tase',
  'city.zone': 'Tsoon',
  'city.terminal': 'Lõpufaasi püüdmine',
  'city.weakened': '(nõrgestatud kahjustuste poolt)',
  'city.construction': 'EHITAMINE KÄIB… {n} TICKI JÄÄNUD',
  'city.buildAD': 'Ehita AD patarei → tase {n}',
  'city.repair': 'Remont',
  'city.crewsBusy': 'Remondibrigaadid hõivatud',
  'city.locations': '{a}/{b} kohta',
  'city.repairing3x': 'see linn: remont 3x kiirusel',
  'city.stopBoost': 'Peata remondi kiirendus',
  'city.startBoost': 'Kiirenda remonti (3x)',
  'city.cannotRepair': 'Hävitatud linnu ei saa veel parandada.',

  // OperationsPanel
  'op.noActive': 'Aktiivseid missioone pole.',
  'op.enemy': 'VAENLANE · ',
  'op.assets': 'vahendeid {a}/{b}',
  'op.abort': 'Tühista',
  'op.recent': 'Hiljutised',
  'op.dmg': '· {n} kahju',

  // ResearchPanel
  'rnd.title': 'Teadus- ja arendustegevus',
  'rnd.subtitle':
    'Korraga üks uuring – edeneb ainult kampaania käimise ajal. Vali, kuhu aega investeerida.',
  'rnd.branch.production.name': 'Kiirem tootmine',
  'rnd.branch.production.desc': 'Ehitusaeg -15% taseme kohta',
  'rnd.branch.speed.name': 'Kiirem lend',
  'rnd.branch.speed.desc': 'Vahendi kiirus +15% taseme kohta',
  'rnd.branch.payload.name': 'Suurem last',
  'rnd.branch.payload.desc': 'Kahju +20% taseme kohta',
  'rnd.branch.fob.name': 'Täiendav FOB koht',
  'rnd.branch.fob.desc': '+1 max FOB (3 → 4) · pikk uuring',
  'rnd.level': 'Tase',
  'rnd.researching': 'UURITAKSE… {p}% ({a}/{b} TICKI)',
  'rnd.maxLevel': 'MAX TASE',
  'rnd.researchBtn': 'Uuri T{n} (~{s}s 1x kiirusel)',
  'rnd.escalation': 'Vaenlase eskaleerumine',
  'rnd.tierText':
    'Vaenlase tase: {t} – ajaga muutuvad nende vahendid kiiremaks ja tabavad tugevamalt. Oodata on raskemaid rünnakuid, mida kauem kampaania kestab.',
  'rnd.fobTitle': 'Eesliine baasi (FOB)',
  'rnd.fobText':
    "FOB-e aktiivne: {a} / {b} – ehita neid Kaardi vahekaardilt ('Ehita FOB' nupp) okupeeritud territooriumile rindejoonest idas või vali kaardil olemasolev FOB, et seda ümber paigutada. Need lühendavad löögiradu, aga neil pole õhutõrjet ja neid saab kergesti hävitada.",

  // EventLog
  'log.title': 'Sündmuste logi',
  'log.events': '{n} SÜNDMUST',
  'log.empty': 'Sündmusi veel pole – alusta kampaaniat.',

  // ObjectivesPanel
  'obj.title': 'Eesmärgid',
  'obj.firstStrike': 'Käivita oma esimene löök',
  'obj.buildFob': 'Ehita eesliine baas (FOB)',
  'obj.buildAD': 'Ehita AD patarei (tase 2+)',
  'obj.advanceFront': 'Liiguta rindejoont edasi',
  'obj.research': 'Viige uuring lõpule',
  'obj.destroyAll': 'Hävitada KÕIK vaenlase objektid (võidutingimus)',
  'obj.doctrine': 'Doktriin: AD varakult → FOB-id ette → kaotused kohe asendada',

  // CitiesPanel
  'cities.title': 'Linnade ülevaade',
  'cities.held': '{a}/{b} KÄES',
  'cities.ok': 'OK',
  'cities.damaged': 'KAHJUSTATUD',
  'cities.destroyed': 'HÄVITATUD',
  'cities.repair': 'REMONT 3x',
  'cities.inbound': '{n} TEEL',
  'cities.footer': 'Klõpsa linna, et avada selle paneel (AD ehitus, remondi kiirendus)',

  // Briefing (ObjectivesOverlay)
  'briefing.title': 'Missiooni briefing',
  'briefing.intro':
    'Sa juhatad väikese kaitsjariigi droonivägesid palju suurema vastase vastu.',
  'briefing.winLose':
    'VÕIT: hävita KÕIK vaenlase objektid – iga sild, depoo, staap, lennuväli, SAM üksus, radar ja vaenlase FOB. KAOTUS: kõik 12 linna hävitatud. Jälgi nav-ribas RINDE ja LINNADE näitureid.',
  'briefing.step1.title': '1. Vali sihtmärk',
  'briefing.step1.text':
    '– klõpsa vaenlase objekti kaardil või Juhatuses. Enne käivitamist kontrolli kaugust, lennuaega ja kadude riski.',
  'briefing.step2.title': '2. Käivita löögid',
  'briefing.step2.text':
    '– jälgi droone reaalajas kaardil. Kõigepealt pommitage SAM üksused marsruudilt ära. Pärast iga hävitatud sihtmärki oota kättemaksu oma stardiala pihta.',
  'briefing.step3.title': '3. Kaitse',
  'briefing.step3.text':
    '– järgi allpool olevat juhatusdoktriini; just see hoiab su linnad elus.',
  'briefing.doctrine.title': 'Juhatusdoktriin – võidule viiv tsükkel',
  'briefing.doctrine.1.lead': 'AD kõigepealt.',
  'briefing.doctrine.1.text':
    'Uuenda linna õhutõrje varakult 2.–3. tasemele (klõpsa linna → Ehita AD). Linna AD kurnab iga sissetuleva vaenlase laine – kui jätad selle vahele, kukuvad linnad kiiresti.',
  'briefing.doctrine.2.lead': 'FOB-id ette.',
  'briefing.doctrine.2.text':
    'Ehita FOB-id rindejoonest itta – neilt startides ulatuvad lähimaadroonid palju sügavamale.',
  'briefing.doctrine.3.lead': 'Asenda kaotused kohe.',
  'briefing.doctrine.3.text':
    'Vaenlane eelistab sinu FOB-e (neil pole AA-d). Kui üks hävitatakse, ehita kohe uus – Ehita FOB koht vabaneb.',
  'briefing.doctrine.4.lead': 'Liigu rindega kaasa.',
  'briefing.doctrine.4.text':
    'Paiguta FOB-id rinde edenedes itta ümber, muidu jäävad need ulatusest välja.',
  'briefing.doctrine.5.lead': 'Löö FOB-idelt.',
  'briefing.doctrine.5.text':
    'Kättemaks tabab sinu stardiala – FOB-ilt startides saab pihta FOB, mitte sinu linn.',
  'briefing.controls':
    'Klaviatuur: nooled/WASD navigatsioon · Enter kinnita · Esc tagasi · P paus · +/- kiirus · Gamepad toetatud · Auto-paus 60 s tegevusetuse järel',
  'briefing.start': 'Alusta kampaaniat',
  'briefing.explore': 'Uuri kõigepealt kaarti',

  // Audio
  'audio.title': 'Heli seaded',
  'audio.music': 'Muusika',
  'audio.sfx': 'Heliefektid',
  'audio.on': 'SEES',
  'audio.off': 'VÄLJAS',
  'audio.nowPlaying': 'Nüüd mängib',
  'audio.nextTrack': 'Järgmine lugu',
  'audio.volumeMusic': 'Muusika helitugevus',
  'audio.volumeSfx': 'Heliefektide helitugevus',
  'audio.volumeDialogue': 'Dialoogi helitugevus',
  'audio.close': 'Sulge',

  // Settings (header'i hammasratas avab selle popup'i — heli + animatsioonid)
  'settings.title': 'Seaded',
  'settings.animations': '3D hävitusanimatsioonid',
  'settings.animationsHint':
    'Näita 3D animatsiooni, kui vaenlase objekt hävitatakse. Saab välja lülitada ka otse animatsiooniaknast.',

  // Destruction animation window
  'destr.disable': 'Keela animatsioonid',
  'destr.destroyedLabel': 'SIHTMÄRK HÄVITATUD',
  'destr.cityLostLabel': 'LINN ON LANGENUD',

  // AboutPopup
  'about.intro':
    'DroneWars – strateegiline droonisõja simulatsioon. Sa juhatad väikese kaitsjariigi droonivägesid aktiivses konfliktis palju suurema vastasega: planeeri lööke sügavale vaenlase joonte taha, pommitage õhutõrje marsruudilt enne ära, jälgi droone strateegilisel kaardil, kaitse oma linnu – ja liiguta rindejoont itta, üks hävitatud objekt korraga.',
  'about.objective':
    'Eesmärk: võiduks hävita KÕIK vaenlase objektid – iga sild, depoo, staap, lennuväli, SAM üksus, radar ja vaenlase FOB. Kaotad kõik 12 linna ja kampaania ebaõnnestub. Jälgi nav-ribas RINDE ja LINNADE näitureid.',
  'about.doctrine.title': 'Juhatusdoktriin – võidule viiv tsükkel',
  'about.doctrine.1':
    'AD kõigepealt – uuenda linna õhutõrje varakult 2.–3. tasemele; linna AD kurnab iga sissetuleva vaenlase laine.',
  'about.doctrine.2':
    'FOB-id ette – ehita FOB-id rindejoonest itta; neilt ulatuvad lähimaadroonid palju sügavamale.',
  'about.doctrine.3':
    'Asenda kaotused kohe – vaenlane eelistab sinu FOB-e (pole AA-d); ehita hävitatud FOB-id kohe uuesti.',
  'about.doctrine.4': 'Liigu rindega kaasa – paiguta FOB-id rinde edenedes itta ümber.',
  'about.doctrine.5':
    'Löö FOB-idelt – kättemaks tabab sinu stardiala, seega lase FOB-il löök vastu võtta linna asemel.',
  'about.tech': 'Tehnoloogiad',
  'about.developed': 'Arendatud Mistral 5 Flash abil',
  'about.controls': 'Juhtelemendid',
  'about.controlsText':
    'Klaviatuur: nooled/WASD = navigatsioon, Enter = kinnita, Esc = tagasi, P = paus, +/- = kiirus\nGamepad: d-pad/vasak pulk = navigatsioon, A = kinnita, B = tagasi, Start = paus, LB/RB = kiirus\nHiir: lohistamine = kaardi liigutamine, ratas = zoom, klikk = vali sihtmärk/linn\nAuto-paus: simulatsioon peatub automaatselt 60 s ilma sisendita',
  'about.close': 'Sulge (Esc/B)',

  // GameOverOverlay
  'over.victory': 'VÕIT',
  'over.defeat': 'KAMPAANIA EBAÕNNESTUS',
  'over.victoryText':
    'Kõik vaenlase objektid hävitatud – vastane on välja aetud ja okupeeritud territoorium vabastatud.',
  'over.defeatText': 'Kõik linnad on kaotatud. Droonide juhatus ei saa enam tegutseda.',
  'over.stat.gameTime': 'Mänguaeg',
  'over.stat.targetsDestroyed': 'Sihtmärke hävitatud',
  'over.stat.citiesHeld': 'Linnu käes',
  'over.stat.frontAdvance': 'Rinde edasiliikumine',
  'over.stat.missionsLaunched': 'Missioone käivitatud',
  'over.stat.enemyAttacks': 'Vaenlase rünnakuid',
  'over.newScenario': 'Uus stsenaarium',
  'over.viewBattlefield': 'Vaata lahinguvälja',

  // MapView
  'map.title': 'Taktiline kaart',
  'map.hoverCoords': 'HOVERDA KOORDINAATIDEKS',
  'map.seed': 'SEED',
  'map.legend.city': 'Linn',
  'map.legend.enemyTarget': 'Vaenlase objekt',
  'map.legend.frontLine': 'Rindejoon',
  'map.legend.border': 'Piir',
  'map.legend.yourFob': 'Sinu FOB',
  'map.legend.fobBuilding': 'FOB ehitamisel',
  'map.hint': 'lohistamine = liiguta · ratas = zoom · topeltklikk = lähtesta',
  'map.canvasTitle': 'Lohistamine = liiguta · Ratas = zoom · Topeltklikk = lähtesta vaade',

  // AttackScene
  'scene.strikeOn': 'löök sihtmärgi pihta',
  'scene.assetsArrived': 'vahendit kohale jõudnud',
  'scene.close': 'Sulge (Esc/B)',
  'scene.result': 'Löögi tulemus',
  'scene.target': 'Sihtmärk:',
  'scene.launchedArrivedLost': 'käivitatud: {a} · kohale: {b} · kaotatud kokku: {c}',
  'scene.damageToTarget': 'Kahju sihtmärgile',
  'scene.inProgress': '(rünnak veel käib)',
  'scene.targetHp': 'Sihtmärgi HP',
  'scene.destroyed': '– HÄVITATUD',
  'scene.continue': 'Jätka',

  // Map-first paneelid
  'panel.selectHint': 'Vali objekt kaardilt või nimekirjast, et näha selle detaile siin.',
  'err.campaignOver': 'Kampaania on läbi',
  'err.targetDestroyed': 'Sihtmärk on juba hävitatud',
  'err.onlyInStock': 'Laos ainult {n}',
  'err.noAsset': 'Selle sihtmärgi jaoks pole ulatuses ja laos olevat vahendit',

  // New scenario popup
  'newscenario.title': 'Uus stsenaarium',
  'newscenario.difficulty': 'Raskusaste',
  'newscenario.seed': 'Seed (valikuline)',
  'newscenario.seedHint': 'Sama seed = sama kaart. Tühi = juhuslik.',
  'newscenario.create': 'Loo stsenaarium',
  'newscenario.cancel': 'Tühista',
  'diff.recruit.desc': 'Grace-periood (6 min), harvemad rünnakud, nõrgem kättemaks – õppimiseks.',
  'diff.veteran.desc': 'Standardne raskus – mõeldud kogemus.',
  'diff.commander.desc': 'Halastamatud rünnakud, grace-perioodita – kogenud komandöridele.',

  // DW-MISSION-001 – scenario framework UI (menu/briefing/pause/debriefing)
  'header.menu': 'Menüü',
  'menu.title': 'Vali missioon',
  'menu.subtitle': 'Kõik stsenaariumid on kohe kättesaadavad – ilma avamiste ja kontodeta.',
  'menu.openBriefing': 'Ava briefing',
  'menu.duration': 'Hinnanguline kestus',
  'menu.placeholderArt': 'Kohatäite graafika',
  'menu.errorUnknown': 'Tundmatu stsenaarium – tagasi missiooni valikusse.',
  'menu.errorLoad': 'Missiooni käivitamine ebaõnnestus – tagasi missiooni valikusse.',
  'menu.back': 'Tagasi',
  'brief.objective': 'Peamine eesmärk',
  'brief.rules': 'Stsenaariumi reeglid',
  'brief.defeat': 'Kaotuse tingimus',
  'brief.start': 'Alusta missiooni',
  'brief.back': 'Tagasi missioonide juurde',
  'briefing.continue': 'Jätka',
  'loading.title': 'Missiooni laadimine…',
  'pause.title': 'Missiooni menüü',
  'pause.resume': 'Jätka',
  'pause.restart': 'Alusta missioon uuesti',
  'pause.quit': 'Lahku stsenaariumi valikusse',
  'pause.settings': 'Seaded',
  'pause.confirmRestart': 'Alustada missioon uuesti? Praegune edu läheb kaotsi.',
  'pause.confirmQuit': 'Lahkuda stsenaariumi valikusse? Praegune edu läheb kaotsi.',
  'pause.confirmYes': 'Kinnita',
  'pause.confirmNo': 'Tühista',
  'pause.noSaveNote': 'Selles versioonis missiooni salvestust pole – väljumisel või värskendamisel läheb edu kaotsi.',
  'debrief.title': 'Missiooni kokkuvõte',
  'debrief.retry': 'Proovi missiooni uuesti',
  'debrief.select': 'Vali missioon',
  'debrief.duration': 'Sessiooni kestus',
  'debrief.scenario': 'Stsenaarium',
}

// --- Sihtmärgi tüüpide ja missiooni olekute sildid ---------------------------

export const KIND_LABEL: Record<Lang, Record<TargetKind, string>> = {
  en: {
    bridge: 'Bridge',
    depot: 'Depot',
    radar: 'Radar',
    command: 'Command Post',
    airfield: 'Airfield',
    sam: 'SAM Site',
    fob: 'Enemy FOB',
  },
  et: {
    bridge: 'Sild',
    depot: 'Depoo',
    radar: 'Radar',
    command: 'Juhatuspunkt',
    airfield: 'Lennuväli',
    sam: 'SAM üksus',
    fob: 'Vaenlase FOB',
  },
}

// --- Destruktsiooni-animatsiooni akna tekstid (owner'i soov) ------------------
// Ülemine rida: rändom teade sihtmärgi tüübi kohta. Alumine nupp: rändom
// kinnitus. Mõlemad EN+ET. 'generic' on fallback tundmatu tüübi jaoks.

export const DESTRUCTION_LINES: Record<Lang, Record<string, string[]>> = {
  en: {
    airfield: [
      'Enemy airfield is no more!',
      'Runway cratered — enemy air power grounded!',
      'Enemy air base goes up in flames!',
    ],
    bridge: [
      'Bridge lies in ashes!',
      'Enemy crossing is down!',
      'Span dropped — enemy supply line cut!',
    ],
    sam: [
      'Enemy AA has been obliterated!',
      'SAM site silenced!',
      'Air defense battery destroyed!',
    ],
    depot: [
      'Enemy depot goes up in flames!',
      'Supply dump destroyed!',
      'Enemy ammunition is burning!',
    ],
    radar: [
      'Enemy radar is off the air!',
      'Enemy eyes blinded!',
      'Radar station destroyed!',
    ],
    command: [
      'Enemy command post has fallen!',
      'Enemy HQ destroyed!',
      'Enemy chain of command broken!',
    ],
    fob: [
      'Enemy FOB overrun!',
      'Forward base destroyed!',
      'Enemy foothold eliminated!',
    ],
    generic: ['Target destroyed!', 'Enemy object eliminated!', 'Direct hit — target destroyed!'],
  },
  et: {
    airfield: [
      'Vaenlase lennuväli on maatasa!',
      'Lennurada on kraatris — vaenlase õhuvägi maas!',
      'Vaenlase lennubaas põleb leekides!',
    ],
    bridge: [
      'Sild on tuhaks põlenud!',
      'Vaenlase ülekäik on maas!',
      'Sild on kokku kukkunud — varustusliin läbi lõigatud!',
    ],
    sam: [
      'Vaenlase õhutõrje on purustatud!',
      'SAM-positsioon on vaikitud!',
      'Õhutõrjepatarei hävitatud!',
    ],
    depot: [
      'Vaenlase depoo põleb leekides!',
      'Varustuslaod hävitatud!',
      'Vaenlase laskemoona põleb!',
    ],
    radar: [
      'Vaenlase radar on eetrist maas!',
      'Vaenlase silmad on pimestatud!',
      'Radarijaam hävitatud!',
    ],
    command: [
      'Vaenlase juhtimispunkt on langenud!',
      'Vaenlase staap hävitatud!',
      'Vaenlase käsuliin on katki!',
    ],
    fob: [
      'Vaenlase eelbaas hävitatud!',
      'Vaenlase tugipunkt likvideeritud!',
      'Vaenlase FOB on maatasa!',
    ],
    generic: ['Sihtmärk hävitatud!', 'Vaenlase objekt likvideeritud!', 'Otsetabamus — sihtmärk hävitatud!'],
  },
}

/** Alumise nupu rändom tekstid — formaalne sõjaväeline toon. */
export const ACK_LINES: Record<Lang, string[]> = {
  en: ['Acknowledged.', 'Confirmed.', 'Target eliminated.', 'Mission accomplished.', 'Order executed.', 'Understood.'],
  et: ['Vastu võetud.', 'Kinnitatud.', 'Sihtmärk likvideeritud.', 'Ülesanne täidetud.', 'Käsk täidetud.', 'Arusaadav.'],
}

// --- Oma linna kaotuse akna tekstid (sombrne toon, mitte võidukas) -----------
// {name} asendatakse linna nimega.

export const CITY_LOSS_LINES: Record<Lang, string[]> = {
  en: [
    '{name} lies in ashes!',
    '{name} has fallen!',
    '{name} is in ruins!',
    'The enemy is inside {name}!',
  ],
  et: [
    '{name} on tuhaks põlenud!',
    '{name} on langenud!',
    '{name} on varemetes!',
    'Vaenlane on {name} sees!',
  ],
}

export const CITY_ACK_LINES: Record<Lang, string[]> = {
  en: ['Take responsibility.', 'Accept the loss.', 'We will rebuild.', 'Mourn the fallen.'],
  et: ['Võtame vastutuse.', 'Lepime kaotusega.', 'Ehitame uuesti üles.', 'Mälestame langenuid.'],
}

/** Valib rändom kaotusrea ja asendab {name} linna nimega. */
export function pickCityLossLine(lang: Lang, name: string, rnd: number): string {
  const lines = CITY_LOSS_LINES[lang]
  const line = lines[Math.floor(rnd * lines.length) % lines.length]
  return line.replace('{name}', name)
}

/** Valib rändom sombrse kinnituse linna kaotuse aknale. */
export function pickCityAckLine(lang: Lang, rnd: number): string {
  const lines = CITY_ACK_LINES[lang]
  return lines[Math.floor(rnd * lines.length) % lines.length]
}

/** Valib rändom rea; fallback 'generic' peale. */
export function pickDestructionLine(lang: Lang, kind: string, rnd: number): string {
  const byKind = DESTRUCTION_LINES[lang]
  const lines = byKind[kind] ?? byKind.generic
  return lines[Math.floor(rnd * lines.length) % lines.length]
}

export function pickAckLine(lang: Lang, rnd: number): string {
  const lines = ACK_LINES[lang]
  return lines[Math.floor(rnd * lines.length) % lines.length]
}

export const MISSION_STATUS_LABEL: Record<Lang, Record<string, string>> = {
  en: {
    enroute: 'en route',
    attacking: 'attacking',
    completed: 'completed',
    failed: 'failed',
    aborted: 'aborted',
  },
  et: {
    enroute: 'liikumisel',
    attacking: 'ründab',
    completed: 'lõpetatud',
    failed: 'ebaõnnestus',
    aborted: 'tühistatud',
  },
}

const BRANCH_NAME_ET: Record<string, string> = {
  production: 'tootmine',
  speed: 'kiirus',
  payload: 'last',
  fob: 'FOB',
}

// --- Context -----------------------------------------------------------------

interface I18nValue {
  lang: Lang
  setLang: (l: Lang) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nValue>({
  lang: 'en',
  setLang: () => {},
  t: (k) => k,
})

/** Mitte-React kasutus (nt scenario adapter'id): sama interpolatsioon mis t(). */
export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let s = (lang === 'et' ? ET[key] : EN[key]) ?? EN[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.split(`{${k}}`).join(String(v))
    }
  }
  return s
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang)

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem(LANG_STORAGE_KEY, l)
    } catch {
      /* ignore */
    }
    applyUrl(l)
  }, [])

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  )

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  return useContext(I18nContext)
}

// --- Sündmuste logi tõlge (engine toodab inglise keeles) ---------------------
// Järjestatud regex-asendused; dünaamilised osad (nimed, numbrid) jäävad.

type EventPattern = [RegExp, (m: RegExpMatchArray) => string]

const EVENT_PATTERNS_ET: EventPattern[] = [
  [/^LAUNCH: (\d+)x (.+) → (.+) \((\d+) km, ETA (\d+) ticks\)$/, (m) => `KÄIVITATUD: ${m[1]}x ${m[2]} → ${m[3]} (${m[4]} km, ETA ${m[5]} ticki)`],
  [/^ABORTED: mission (\S+) recalled$/, (m) => `TÜHISTATUD: missioon ${m[1]} tagasi kutsutud`],
  [/^ENEMY FOB detected: (.+) under construction near the front \(~(\d+)s\) – strike it before it becomes operational!$/, (m) => `VAENLASE FOB tuvastatud: ${m[1]} ehitamisel rinde lähedal (~${m[2]}s) – ründa enne, kui see töökorra saab!`],
  [/^ENEMY RETALIATION WAVE: (\d+) missions inbound to (.+)$/, (m) => `VAENLASE KÄTTEMAKSU LAINE: ${m[1]} missiooni teel sihtmärgile ${m[2]}`],
  [/^ENEMY ATTACK WAVE: (\d+) missions inbound to (.+)$/, (m) => `VAENLASE RÜNNAKULAINE: ${m[1]} missiooni teel sihtmärgile ${m[2]}`],
  [/^ENEMY ATTACK: (\d+)x (.+) inbound to (.+)$/, (m) => `VAENLASE RÜNNAK: ${m[1]}x ${m[2]} teel sihtmärgile ${m[3]}`],
  [/^Mission (\S+) cancelled – target (.+) destroyed$/, (m) => `Missioon ${m[1]} tühistatud – sihtmärk ${m[2]} hävitatud`],
  [/^ENEMY mission (\S+) cancelled – (.+) destroyed$/, (m) => `VAENLASE missioon ${m[1]} tühistatud – ${m[2]} hävitatud`],
  [/^(.+) under construction \((\d+)s at 1x\)$/, (m) => `${m[1]} ehitamisel (${m[2]}s 1x kiirusel)`],
  [/^(.+) relocating – operational in (\d+)s at 1x$/, (m) => `${m[1]} ümberpaigutamisel – töökorras ${m[2]}s pärast (1x)`],
  [/^(.+) operational – enemy attacks now launch from there$/, (m) => `${m[1]} töökorras – vaenlase rünnakud stardivad nüüd sealt`],
  [/^(.+): repairs complete – repair crew freed$/, (m) => `${m[1]}: remont valmis – remondibrigaad vabastatud`],
  [/^(.+): AD battery online \(level (\d+)\)$/, (m) => `${m[1]}: AD patarei töökorras (tase ${m[2]})`],
  [/^R&D complete: extra FOB slot unlocked \(max (\d+) FOBs\)$/, (m) => `R&D valmis: lis FOB koht avatud (max ${m[1]} FOB-i)`],
  [/^R&D complete: (\w+) level (\d+)$/, (m) => `R&D valmis: ${BRANCH_NAME_ET[m[1]] ?? m[1]} tase ${m[2]}`],
  [/^(.+) operational – drones can launch from here$/, (m) => `${m[1]} töökorras – droonid saavad siit startida`],
  [/^ENEMY ESCALATION \(tier (\d+)\): enemy assets are faster and hit harder$/, (m) => `VAENLASE ESKALEERUMINE (tase ${m[1]}): vaenlase vahendid on kiiremad ja tabavad tugevamalt`],
  [/^SATELLITE PASS: intel refreshed$/, () => 'SATELLIIDI ÜLELEND: luureandmed värskendatud'],
  [/^Mission (\S+): drone lost to AA \((\d+)\/(\d+) left\)$/, (m) => `Missioon ${m[1]}: droon kaotatud õhutõrjele (${m[2]}/${m[3]} jäänud)`],
  [/^MISSION (\S+) FAILED: all drones lost en route$/, (m) => `MISSIOON ${m[1]} EBAÕNNESTUS: kõik droonid kaotatud teel`],
  [/^Enemy drone intercepted by city AD \((\d+)\/(\d+) left\)$/, (m) => `Vaenlase droon püütud linna AD poolt (${m[1]}/${m[2]} jäänud)`],
  [/^ENEMY mission (\S+) destroyed by air defenses$/, (m) => `VAENLASE missioon ${m[1]} hävitatud õhutõrje poolt`],
  [/^Mission (\S+): (\d+) drones over (.+) – attacking$/, (m) => `Missioon ${m[1]}: ${m[2]} drooni sihtmärgi ${m[3]} kohal – ründab`],
  [/^ENEMY STRIKE INBOUND: (\S+) reached (.+)$/, (m) => `VAENLASE LÖÖK: ${m[1]} jõudis sihtmärgini ${m[2]}`],
  [/^TARGET DESTROYED: (.+) \(mission (\S+)\)$/, (m) => `SIHTMÄRK HÄVITATUD: ${m[1]} (missioon ${m[2]})`],
  [/^ENEMY RETALIATION IMMINENT: wave forming against your launch area \(~(\d+)s\)$/, (m) => `VAENLASE KÄTTEMAKS LÄHENEB: laine moodustumas sinu stardiala vastu (~${m[1]}s)`],
  [/^Front line advanced east \(\+(\d+) km\) – (.+) destroyed$/, (m) => `Rindejoon liikus itta (+${m[1]} km) – ${m[2]} hävitatud`],
  [/^Mission (\S+) resolved on (.+): (\d+) damage, (\d+) drones lost to terminal AA \(target hp (\d+)\/(\d+)\)$/, (m) => `Missioon ${m[1]} lahendatud sihtmärgil ${m[2]}: ${m[3]} kahju, ${m[4]} drooni kaotatud terminaalsele õhutõrjele (sihtmärgi hp ${m[5]}/${m[6]})`],
  [/^Front line pushed back west \(-(\d+) km\) – (.+) lost$/, (m) => `Rindejoon suruti tagasi läände (-${m[1]} km) – ${m[2]} kaotatud`],
  [/^ENEMY STRIKE on (.+): (\d+) damage, (\d+) intercepted \(city hp (\d+)\/(\d+)\)$/, (m) => `VAENLASE LÖÖK ${m[1]} pihta: ${m[2]} kahju, ${m[3]} püütud (linna hp ${m[4]}/${m[5]})`],
  [/^FOB DESTROYED: (.+) \(enemy mission (\S+)\)$/, (m) => `FOB HÄVITATUD: ${m[1]} (vaenlase missioon ${m[2]})`],
  [/^ENEMY STRIKE on (.+): (\d+) damage, no AA resistance \(fob hp (\d+)\/(\d+)\)$/, (m) => `VAENLASE LÖÖK ${m[1]} pihta: ${m[2]} kahju, AA vastupanu puudub (fob hp ${m[3]}/${m[4]})`],
  [/^CAMPAIGN FAILED: all cities lost – drone command has fallen$/, () => 'KAMPAANIA EBAÕNNESTUS: kõik linnad kaotatud – droonide juhatus on langenud'],
  [/^VICTORY: every enemy target destroyed – the adversary has been driven out$/, () => 'VÕIT: kõik vaenlase objektid hävitatud – vastane on välja aetud'],
  [/^AUTO-PAUSE: no user input for 60 s – simulation frozen$/, () => 'AUTO-PAUS: 60 s ilma kasutaja sisendita – simulatsioon külmutatud'],
]

/** Märgiga km väärtus: +150 / −150 (mitte "+-150"). */
export function signedKm(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`
}

/** Tõlgib engine'i sündmuse sõnumi valitud keelde (EN = originkaalsel kujul). */
export function translateEvent(message: string, lang: Lang): string {
  if (lang !== 'et') return message
  for (const [re, fn] of EVENT_PATTERNS_ET) {
    const m = message.match(re)
    if (m) return fn(m)
  }
  return message
}

// --- Veateadete tõlge --------------------------------------------------------

const ERROR_EXACT_ET: Record<string, string> = {
  'Campaign is over': 'Kampaania on läbi',
  'Target not found': 'Sihtmärki ei leitud',
  'Target already destroyed': 'Sihtmärk on juba hävitatud',
  'Unknown asset type': 'Tundmatu vahendi tüüp',
  'Count must be positive': 'Kogus peab olema positiivne',
  'FOB must be east of the front line (occupied territory)':
    'FOB peab olema rindest idas (okupeeritud territooriumil)',
  'Too close to another FOB': 'Liiga lähedal teisele FOB-ile',
  'Too close to a city': 'Liiga lähedal linnale',
  'Start the campaign first': 'Alusta kõigepealt kampaaniat',
  'FOB not found': 'FOB-i ei leitud',
  'Destroyed FOB cannot be relocated': 'Hävitatud FOB-i ei saa ümber paigutada',
  'FOB is still being set up – wait until operational':
    'FOB on veel püstitamisel – oota, kuni see on töökorras',
  'City not found': 'Linna ei leitud',
  'Destroyed cities cannot be repaired': 'Hävitatud linna ei saa parandada',
  'City is already at full health': 'Linn on juba täis tervise juures',
  'Destroyed cities cannot build AD': 'Hävitatud linn ei saa AD-d ehitada',
  'AD already at max level': 'AD on juba max tasemel',
  'AD construction already in progress': 'AD ehitamine juba käib',
  'Research already in progress': 'Uuring juba käib',
  'Already at max level': 'Juba max tasemel',
}

const ERROR_PATTERNS_ET: EventPattern[] = [
  [/^Only (\d+) in stock$/, (m) => `Laos ainult ${m[1]}`],
  [/^Out of range \((\d+) km > (\d+) km\)$/, (m) => `Ulatusest väljas (${m[1]} km > ${m[2]} km)`],
  [/^Too far forward \(max (\d+) km east of the front\)$/, (m) => `Liiga kaugel ees (max ${m[1]} km rindest idas)`],
  [/^Max (\d+) FOBs active$/, (m) => `Max ${m[1]} FOB-i aktiivne`],
  [/^Repair crews busy \(max (\d+) locations\)$/, (m) => `Remondibrigaadid hõivatud (max ${m[1]} kohta)`],
]

/** Tõlgib store/engine veateate valitud keelde. */
export function translateError(message: string, lang: Lang): string {
  if (lang !== 'et') return message
  const exact = ERROR_EXACT_ET[message]
  if (exact) return exact
  for (const [re, fn] of ERROR_PATTERNS_ET) {
    const m = message.match(re)
    if (m) return fn(m)
  }
  return message
}
