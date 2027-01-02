r"""DroneWars · Chromium regression suite (maintained in-repo, REVIEW-002C Issue 3C).

Consolidates the browser acceptance checks into one reproducible suite.
The original independent Codex tests are preserved separately outside this
repo (C:\DroneWars-review-work\tests\DroneWars-browser*.py) — do not modify them.

Prerequisites (one-time):
    npm ci
    python -m pip install playwright
    python -m playwright install chromium

Run (two terminals, from repo root):
    npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
    python tests/browser/DroneWars-browser-regression.py

Exit code 1 = at least one failed check. Exit code 2 = test infrastructure
or setup error. The script targets a local Vite dev server only and mutates
only the browser's temporary game state. Audio is verified by counting
play() calls, not by listening. Dev-only hooks (window.__dwStore /
window.__dwState, guarded by import.meta.env.DEV) drive the game clock and
state inspection; they are excluded from production builds. DW-MISSION-001
added window.__dwShell (phase/session inspection + openBriefing) — same DEV
guard. Page load is now the scenario selection screen (no running session);
missions start via card -> briefing -> Start Mission.

Coverage (REVIEW-002C owner acceptance list):
  1. Search text input does not trigger game shortcuts.
  2. Launch plays one acknowledgement without the removed whoosh.
  2b. First launch triggers preload of all 8 cinematic videos (resource
      timing entries appear; page load itself loads none).
  3. Idle paused gameplay produces no continuous redraws.          (NEW 002C)
  4. Paused mission cancellation refreshes the map.
  5. Invalid fractional quantities are rejected.
  6. Map remains visible at supported small resolutions.
  7. Automatic 3D attack view remains disabled.
  8. Debriefing works after defeat (DW-MISSION-001: city loss modals are
     acked first — they appear BEFORE the debriefing screen; Select Mission
     returns to scenario selection and a fresh mission can be started).
  9. FOB placement/relocation cancellation behaviour remains valid. (NEW 002C)
 10. Risk UI shows honest estimate labels, never false certainty.   (NEW 002C)
 11. Destruction animation modal appears on target destruction with
     random top line, animation (pre-rendered video or 3D canvas) and random
     ack button; ack closes it. (NEW)
 12. "Disable animations" button closes the modal and persists the
     setting (localStorage dw_animations_v1).                        (NEW)
 13. Settings popup (gear icon in header) contains the animations
     toggle.                                                         (NEW)
"""
import argparse
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


def run(page, url):
    failures = []

    def check(name, passed, details):
        print(f"{'PASS' if passed else 'FAIL'}  {name} | {details}", flush=True)
        if not passed:
            failures.append(name)

    js = page.evaluate
    page.set_default_timeout(12000)
    page.add_init_script("""
        window.played = [];
        HTMLMediaElement.prototype.play = function() {
            window.played.push(this.src.split('/').pop());
            return Promise.resolve();
        };
    """)
    page.goto(url, wait_until='domcontentloaded', timeout=45000)
    # DW-MISSION-001 flow: page load = scenario selection (NO running session),
    # intro briefing over it with a single Continue button.
    page.wait_for_function('window.__dwShell', timeout=15000)
    page.wait_for_selector('[data-testid="intro-continue"]', timeout=45000)
    assert js('window.__dwShell.hasSession()') is False  # sim ei käivitu menu's
    page.locator('[data-testid="intro-continue"]').click()
    # Use a fixed scenario so the first target and initial stock are known.
    page.locator('[data-testid="scenario-open-border-war"]').click()
    page.locator('[data-testid="brief-seed"]').fill('123')
    page.locator('[data-testid="brief-start"]').click()
    page.wait_for_function("window.__dwShell.getPhase() === 'running'", timeout=15000)
    # Dev-only hook (import.meta.env.DEV guard) — required because Vite HMR
    # timestamps create separate module instances, breaking prototype patching.
    page.wait_for_function('window.__dwStore && window.__dwState', timeout=15000)
    page.locator('header button.btn-primary').click()  # START CAMPAIGN (pre-start explore säilib)
    page.wait_for_function('window.__dwState().started && window.__dwState().map.seed === 123')
    print("Veteran, seed 123, Chromium", page.context.browser.version)

    page.locator('[title="Targets"]').click()
    search = page.locator('input[placeholder*="Search"]')
    search.press_sequentially('Depot', delay=50)
    typed, paused = search.input_value(), js('window.__dwState().paused')
    check('1. Otsing ei käivita kiirklahve', typed == 'Depot' and not paused, (typed, paused))
    search.fill('Air Base 11')
    page.locator('[data-modal] div[tabindex="0"]').filter(has_text='Air Base 11').first.click()

    # --- 10. Risk UI: honest estimate labels (REVIEW-002C Issue 2) ---
    # NB: .micro label renderdatakse CSS text-transform: uppercase kaudu,
    # seega inner_text() tagastab SUURTÄHED — võrdle case-insensitive'lt.
    panel_text = page.locator('.right-panel').inner_text()
    check('10a. Riski UI kasutab ausat hinnangu silti (ei "certain")',
          'estimated route exposure' in panel_text.lower() and 'certain' not in panel_text.lower(),
          panel_text[:200].replace('\n', ' | '))
    # Low confidence must show "Data insufficient", never confirmed safety.
    js("""() => {
        for (const t of window.__dwState().targets) t.intel.confidence = 0.1;
        window.__dwStore.notifyInteraction();
    }""")
    page.wait_for_timeout(250)
    panel_low = page.locator('.right-panel').inner_text()
    check('10b. Madal luure -> "Data insufficient", mitte ohutu',
          'Data insufficient' in panel_low, panel_low[:200].replace('\n', ' | '))
    js("""() => {
        for (const t of window.__dwState().targets) t.intel.confidence = 0.8;
        window.__dwStore.notifyInteraction();
    }""")
    page.wait_for_timeout(250)

    js("() => { if (window.__dwState().paused) window.__dwStore.togglePause(); window.played = [] }")
    launch = page.locator('.right-panel button.btn-primary')
    launch.click()
    page.wait_for_function('window.__dwState().missions.some(m => m.side === "player")')
    page.wait_for_timeout(6000)  # dialogue-first sequencing: whoosh would play after dialogue
    played = js('window.played')
    check("2. Käivitus mängib repliigi ilma eemaldatud whoosh-helita",
          any(f.startswith('dlg-en-') for f in played) and 'sfx-launch.mp3' not in played, played)
    js("() => { if (!window.__dwState().paused) window.__dwStore.togglePause() }")
    page.wait_for_timeout(150)

    # --- 2b. Esimese launch'i järel käivitatakse cinematic-videote preload ---
    preloaded = 0
    for _ in range(20):
        page.wait_for_timeout(400)
        preloaded = js("performance.getEntriesByType('resource').filter(e => e.name.includes('/cinematics/')).length")
        if preloaded >= 8:
            break
    check('2b. Esimese rünnaku järel laetakse 8 videot preload cache-i',
          preloaded >= 8, preloaded)

    # --- 3. Idle paused: no continuous redraws (REVIEW-002C) ---
    page.wait_for_timeout(600)  # laseme UI-l settida
    js("""() => {
        const canvas = document.querySelector('.center-col canvas');
        const ctx = canvas.getContext('2d');
        window.draws = 0;
        for (const name of ['drawImage','stroke','fill']) {
            const original = ctx[name].bind(ctx);
            ctx[name] = (...args) => { window.draws++; return original(...args); };
        }
    }""")
    page.wait_for_timeout(700)
    idle_draws = js('window.draws')
    check('3. Pausil ilma muudatusteta EI toimu pidevat ümberjoonistamist',
          idle_draws == 0, f'{idle_draws} joonistuskutset 700 ms jooksul')

    # --- 4. Paused cancellation refreshes the map ---
    launch.click()
    page.wait_for_timeout(300)
    # Kaks identset missiooni võivad täpselt kattuda. Loendame seetõttu
    # tegelikke joonistuskutseid viimase missiooni katkestamisel.
    js("""() => { window.draws = 0; }""")
    page.locator('.right-panel button').filter(has_text='Abort').last.click()
    page.wait_for_timeout(350)
    draws = js('window.draws')
    check('4. Katkestamine pausil värskendab kaarti', draws > 0, f'{draws} joonistuskutset')

    # --- 5. Fractional quantities rejected ---
    counts = '[window.__dwState().assets.lance, window.__dwState().missions.length]'
    old = js(counts)
    page.locator('.right-panel input[type="number"]').fill('1.5')
    if launch.is_enabled():
        launch.click()
    page.wait_for_timeout(150)
    new = js(counts)
    check('5. Kogus 1.5 ei muuda ladu ega missioone', old == new, f'{old} -> {new}')
    page.locator('.right-panel input[type="number"]').fill('1')

    # --- 9. FOB placement/relocation cancellation (REVIEW-002C) ---
    fob_btn = page.locator('.right-panel button').filter(has_text='Build FOB')
    fob_btn.click()
    page.wait_for_timeout(200)
    cancel_visible = page.locator('.right-panel button').filter(has_text='Cancel FOB placement').count()
    page.locator('.right-panel button').filter(has_text='Cancel FOB placement').click()
    page.wait_for_timeout(200)
    build_back = page.locator('.right-panel button').filter(has_text='Build FOB').count()
    check('9a. FOB ehitusrežiimi saab tühistada (UI)', cancel_visible == 1 and build_back == 1,
          (cancel_visible, build_back))

    reloc = js("""() => {
        const s = window.__dwState();
        const store = window.__dwStore;
        // Inject an operational FOB for the relocation check
        const fob = { id: 'fob-browser-test', name: 'FOB BrowserTest',
          pos: { x: 300, y: 500 }, hp: 50, maxHp: 50, constructionTicks: 0, destroyed: false };
        s.fobs.push(fob);
        store.notifyInteraction();
        // Invalid: west of the front line must be rejected and position unchanged
        const before = { ...fob.pos };
        const bad = store.relocateFOB(fob.id, 100, 100);
        const unchanged = fob.pos.x === before.x && fob.pos.y === before.y;
        // Valid: scan for an accepted spot east of the front
        let good = null;
        const fx = s.map.front.baseX + s.frontShift;
        outer:
        for (let x = Math.ceil(fx + 200); x <= 2800; x += 100) {
          for (let y = 200; y <= 1800; y += 100) {
            const res = store.relocateFOB(fob.id, x, y);
            if (res.ok) { good = { x, y, constructionTicks: fob.constructionTicks }; break outer; }
          }
        }
        // Cleanup: remove the injected FOB so later checks are undisturbed
        s.fobs = s.fobs.filter(f => f.id !== fob.id);
        store.notifyInteraction();
        return { badOk: bad.ok, unchanged, good };
    }""")
    check('9b. Relokatsioon: vigane asukoht tagasi lükatud, kehtiv aktsepteeritud',
          reloc['badOk'] is False and reloc['unchanged'] and reloc['good'] is not None
          and reloc['good']['constructionTicks'] > 0, reloc)

    # --- 6. Map visible at supported small resolutions ---
    for w, h in [(1366, 650), (1024, 768), (390, 844)]:
        page.set_viewport_size({'width': w, 'height': h})
        page.wait_for_timeout(350)
        dims = js("""() => {
            const c = document.querySelector('.center-col canvas');
            return [c.offsetWidth, c.offsetHeight];
        }""")
        check(f'6. Kaardil on nähtav pind {w}×{h} sihtmärgi valiku järel',
              min(dims) > 0, dims)
    page.set_viewport_size({'width': 1450, 'height': 920})
    page.wait_for_timeout(350)

    # --- 7. Automatic 3D attack view remains disabled ---
    js("""() => {
        if (window.__dwState().paused) window.__dwStore.togglePause();
        for (let i=0; i<10000 && window.__dwState().missions[0].status === 'enroute'; i++) {
            window.__dwStore.advance(100);
        }
        window.__dwStore.togglePause();
    }""")
    page.wait_for_timeout(650)
    status = js('window.__dwState().missions[0].status')
    scene = page.locator('[data-modal] canvas').count()
    check('7. Rünnakuvaade EI avane automaatselt (ajutiselt väljas)',
          status == 'attacking' and scene == 0, (status, scene))

    # --- 8. Debriefing works after defeat (DW-MISSION-001) ---
    js("""() => {
        if (window.__dwState().paused) window.__dwStore.togglePause();
        for (const c of window.__dwState().cities) { c.hp=0; c.destroyed=true }
        window.__dwStore.advance(100);
    }""")
    # City loss modalid ilmuvad ENNE debriefing'ut — kinnita need kõik ära
    city_modal_seen = False
    city_line = ''
    city_video_ok = False
    phase_during_city_modal = ''
    for _ in range(14):
        page.wait_for_timeout(300)
        if page.locator('[data-destruction-modal]').count() == 0:
            break
        if page.locator('[data-destr-city]').count() > 0:
            city_modal_seen = True
            phase_during_city_modal = js('window.__dwShell.getPhase()')
            city_line = page.locator('[data-destr-line]').inner_text()
            v = page.locator('[data-destr-video]')
            city_video_ok = v.count() == 1 and 'city-destroyed.mp4' in (v.get_attribute('src') or '')
        page.locator('[data-destr-ack]').click()
    check("8a. Linna kaotuse modal ENNE debriefing'ut (city video + tekst)",
          city_modal_seen and city_video_ok and bool(city_line.strip())
          and phase_during_city_modal != 'finished',
          (city_modal_seen, city_video_ok, city_line, phase_during_city_modal))
    # Pärast viimase city modal'i kinnitamist avaneb finish gate → debriefing
    page.wait_for_selector('[data-testid="debriefing-screen"]', timeout=10000)
    outcome = page.locator('[data-testid="debrief-outcome"]').inner_text()
    select_btn = page.locator('[data-testid="debrief-select"]')
    visible = select_btn.evaluate("""el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }""")
    check('8. Debriefing pärast kaotust: Select Mission klõpsatav',
          visible and ('FAILED' in outcome.upper() or 'EBA' in outcome.upper()),
          (visible, outcome))

    # --- 11-13. Destruktsioonianimatsioon (NEW, owner'i soov) ---
    # Debriefing -> Select Mission -> selection -> uus missioon (seed 123)
    select_btn.click()
    page.wait_for_function("window.__dwShell.getPhase() === 'selection'")
    page.locator('[data-testid="scenario-open-border-war"]').click()
    page.locator('[data-testid="brief-seed"]').fill('123')
    page.locator('[data-testid="brief-start"]').click()
    page.wait_for_function("window.__dwShell.getPhase() === 'running'")
    page.locator('header button.btn-primary').click()  # START CAMPAIGN
    # Uus store: tick on väike (vana store'i tick oli tuhandeid) — väldib race'i
    page.wait_for_function('window.__dwState().started && window.__dwState().tick < 500')

    def trigger_destruction():
        """Nõrgestab ühe airfield'i (test-only) ja käivitab raketid; kerib kuni hävituseni."""
        info = js("""() => {
            const s = window.__dwState();
            // test-only: väldi gameOver'i pika fast-forward'i ajal
            s.nextEnemyAttackTick = s.tick + 1000000;
            s.nextEnemyFobTick = s.tick + 1000000;
            s.retaliation = null;
            const cityPts = s.cities.filter(c => !c.destroyed).map(c => c.pos);
            const dist = (t) => Math.min(...cityPts.map(p => Math.hypot(p.x - t.pos.x, p.y - t.pos.y)));
            // lähim veel hävitamata airfield — kõige lühem lennuaeg
            const af = s.targets.filter(t => t.kind === 'airfield' && !t.destroyed)
              .sort((a, b) => dist(a) - dist(b))[0];
            if (!af) return { error: 'no airfield left' };
            af.hp = 50; af.airDefense = 0; af.zone.strength = 0;
            s.assets.lance = 3;
            const res = window.__dwStore.launch(af.id, 'lance', 2);
            return { ok: res.ok, name: af.name, id: af.id };
        }""")
        assert info.get('ok'), info
        target_id = info['id']
        res = js("""(tid) => {
            const s = window.__dwState();
            if (s.paused) window.__dwStore.togglePause();
            for (let i = 0; i < 80; i++) {
                window.__dwStore.notifyInteraction();
                window.__dwStore.advance(10000);
                const t = s.targets.find(x => x.id === tid);
                if (t && t.destroyed) return { destroyed: true, ticks: s.tick };
                if (s.gameOver) return { destroyed: false, gameOver: s.gameOver, ticks: s.tick };
            }
            return { destroyed: false, ticks: s.tick };
        }""", target_id)
        assert res.get('destroyed'), res

    # 11: modal ilmub hävituse peale — ülemine tekst, animatsioon (video või canvas), alumine nupp
    trigger_destruction()
    page.wait_for_selector('[data-destruction-modal]', timeout=20000)
    page.wait_for_timeout(600)
    line = page.locator('[data-destr-line]').inner_text()
    ack = page.locator('[data-destr-ack]').inner_text()
    media_count = page.locator('[data-destruction-modal] video, [data-destruction-modal] canvas').count()
    video = page.locator('[data-destr-video]')
    video_ok = video.count() == 1 and 'airfield-destroyed.mp4' in (video.get_attribute('src') or '')
    check('11. Hävitusaken: rändom teade + animatsioon (video/canvas) + nupp',
          bool(line.strip()) and bool(ack.strip()) and media_count >= 1 and video_ok,
          (line, ack, media_count, video_ok))
    page.screenshot(path='.test-output/suite-destr-modal.png')
    # Alumine nupp sulgeb akna
    page.locator('[data-destr-ack]').click()
    page.wait_for_timeout(400)
    check('11b. Alumine nupp sulgeb akna',
          page.locator('[data-destruction-modal]').count() == 0, 'closed')

    # 12: teine hävitus → paremal ülal "Disable animations" lülitab välja ja püsib
    trigger_destruction()
    page.wait_for_selector('[data-destruction-modal]', timeout=20000)
    page.locator('[data-destr-disable]').click()
    page.wait_for_timeout(400)
    stored = js("localStorage.getItem('dw_animations_v1')")
    check('12. "Disable animations" sulgeb akna ja salvestab seade',
          page.locator('[data-destruction-modal]').count() == 0 and stored == 'false',
          stored)
    # Taasta seade järgmisteks käivitusteks (localStorage + reload ei ole vajalik,
    # sest suite lõpeb siin; aga hoiame keskkonna puhtana)
    js("localStorage.setItem('dw_animations_v1', 'true')")

    # 13: seaded popup'is on animatsioonide lüliti (hammasratas header'is)
    page.locator('header button[title="Settings"], header button[title="Seaded"]').first.click()
    page.wait_for_timeout(400)
    body = page.locator('[data-modal]').last.inner_text()
    check('13. Seadete popup sisaldab animatsioonide lülitit',
          'animation' in body.lower() or 'animatsioon' in body.lower(), body[:120].replace('\n', ' | '))
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)

    print(f"Ebaõnnestunud kontrolle {len(failures)}")
    return int(bool(failures))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:5173/')
    parser.add_argument('--chromium', help='Kohaliku Chromiumi käivitusfail')
    args = parser.parse_args()
    parsed = urlparse(args.url)
    if parsed.scheme != 'http' or parsed.hostname not in ('127.0.0.1', 'localhost', '::1'):
        parser.error('Kasuta kohalikku Vite arendusserverit.')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        try:
            page = browser.new_page(viewport={'width': 1450, 'height': 920})
            return run(page, args.url)
        finally:
            browser.close()


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"Testi käivitamise tõrge | {exc}", file=sys.stderr)
        sys.exit(2)
