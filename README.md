# Cockpit Drills

Practise aircraft checklists on a clickable cockpit panel, without starting the simulator.
First aircraft: Cessna 172S with the G1000 NXi and GFC 700 autopilot, as in Microsoft Flight Simulator 2024.

**For simulator practice only. Not for real flight.** Checklist wording is this project's own; check it against your aircraft's checklist.

- **Guided:** the checklist is shown; click the matching switch, lever or gauge. Space, or a tap on the current checklist row, confirms an item that is already set. The control you use flashes green (right), red (miss) or amber (not finished yet).
- **Recall:** the items are hidden; run the flow from memory.
- **Scenario drills:** a normal checklist with a failure hidden in it (fire on start, engine failure, electrical fire, low volts). Spot it, press Emergency, pick the checklist, run it.
- **Full flight:** all the checklists in order. It saves as you go; resume from the home page.
- **Sound:** clicks, engine, stall horn, warnings and failures, all generated in the browser. Mute beside the clock or with M. In drills, text about the failure waits 10 seconds so you can notice it first.
- **Touch screens:** bigger buttons and a layout to fit them, switched on by itself.
- **History:** best clean times, accuracy and your most-missed items, kept in this browser.

## Files

| File | What it is |
|---|---|
| `aircraft/*.js` | One file per aircraft: controls, presets, checklists, scenarios, panel layout |
| `sim.js` | Small state model so the panel reacts (power, engine, gauges, autopilot, failures) |
| `runner.js` | Matches actions to checklist items, scores misses, runs drills |
| `sound.js` | Generates the sounds and decides from the state which to play; `tools/sound-test.html` plays each one |
| `panel.js`, `app.js`, `styles.css` | The page |
| `tools/check.mjs` | Validates the aircraft data |
| `tests/` | `node --test tests/`: an ideal pilot flies every checklist and drill with zero misses |

## Add an aircraft

Copy `aircraft/c172-g1000.js`, change its controls, presets, lists and panel, add a `<script>` tag in `index.html`, then run
`node tools/check.mjs` and `node --test tests/`.

No build step. Served by GitHub Pages from `main`.
