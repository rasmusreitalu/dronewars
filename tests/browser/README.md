# DroneWars browser regression suite

Maintained in-repo Chromium acceptance suite (REVIEW-002C Issue 3C).
The original independent Codex browser tests are preserved separately and
unchanged outside this repo (`C:\DroneWars-review-work\tests\DroneWars-browser*.py`).

## One-time setup

```bash
npm ci
python -m pip install playwright
python -m playwright install chromium
```

## Run

Terminal 1 (repo root):

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Terminal 2 (repo root):

```bash
python tests/browser/DroneWars-browser-regression.py
# or: npm run test:browser
```

Exit code 1 = at least one failed check; exit code 2 = infrastructure error.

## What is covered

1. Search text input does not trigger game shortcuts.
2. Launch plays one acknowledgement dialogue without the removed whoosh.
3. Idle paused gameplay produces no continuous canvas redraws.
4. Paused mission cancellation refreshes the map.
5. Invalid fractional mission quantities are rejected.
6. Map remains visible at supported small resolutions (1366×650, 1024×768, 390×844).
7. Automatic 3D attack view remains disabled (owner decision, REVIEW-003).
8. New Scenario works after defeat (no dialog conflict).
9. FOB placement mode cancellation (UI) and relocation validation
   (invalid spot rejected with position unchanged, valid spot accepted).
10. Risk UI honesty (REVIEW-002C Issue 2): "Estimated route exposure"
    label, no "certain losses" wording, and "Data insufficient" (never
    confirmed safety) when intel confidence is low.
11. Destruction animation modal appears on target destruction with a
    random top line, 3D canvas and random ack button; the ack button
    closes it.
12. The modal's "Disable animations" button (top-right) closes the modal
    and persists the setting (localStorage `dw_animations_v1`).
13. The settings popup (gear icon in header) contains the animations
    toggle.

## Notes

- The suite uses the dev-only hooks `window.__dwStore` / `window.__dwState`
  (guarded by `import.meta.env.DEV` in `src/App.tsx`). They exist only in
  dev mode and are excluded from production builds — verified by grepping
  the production bundle for `__dwStore` (must return no matches).
- Audio is verified by counting `HTMLMediaElement.play()` calls, not by
  listening. No audio files are modified.
- The script only targets a local Vite dev server (127.0.0.1/localhost).
