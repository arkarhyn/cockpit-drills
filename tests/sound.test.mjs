// node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Sim = require("../sim.js");
const Runner = require("../runner.js");
const Sound = require("../sound.js");
const ac = require("../aircraft/c172-g1000.js");

// Fly a run at the page's pace (0.1 s) and collect what would be heard. pilot(run, state) may hold an action back.
function listen(spec, { maxT = 3000, pilot = Runner.ideal.bind(null, ac, Sim), silent = false, rng = () => 0.3 } = {}) {
  let { run, state } = Runner.create(ac, Sim, spec, { rng });
  const track = Sound.tracker(Sim), h = { shots: [], quits: [], horn: null, fire: null, levels: [], cueAt: null, lowVolts: null, run };
  while (!run.done && run.t < maxT) {
    const a = pilot(run, state);
    if (a) state = Runner.act(ac, Sim, run, state, a, rng).state;
    state = Runner.tick(ac, Sim, run, state, 0.1);
    const w = track(state);
    w.shots.forEach(n => h.shots.push([n, run.t]));
    if (w.quit) h.quits.push(w.quit);
    if (w.horn && h.horn == null) h.horn = run.t;
    if (w.fire && h.fire == null) h.fire = run.t;
    h.levels.push([run.t, state.fl.air, w.engine && w.engine.level, w.starter]);
    if (Sim.annunciations(state).some(x => x.text === "LOW VOLTS") && h.lowVolts == null) h.lowVolts = run.t;
    if (Runner.cue(run, silent) && h.cueAt == null) h.cueAt = run.t;
  }
  h.state = state;
  h.count = n => h.shots.filter(x => x[0] === n).length;
  return h;
}
// A pilot who does the checklist but never notices the failure.
const asleep = (run, state) => run.scn && run.scn.phase === "triggered" ? null : Runner.ideal(ac, Sim, run, state);
const near = (a, b, tol = 0.25) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test("a clean full flight has no stall horn, chime or failure sounds", () => {
  const h = listen({ kind: "full" });
  assert.ok(h.run.done);
  assert.equal(h.horn, null);
  assert.equal(h.fire, null);
  assert.equal(h.count("chime"), 0);
  assert.equal(h.count("catch"), 1);
  assert.equal(h.count("apDisc"), 1);
  assert.deepEqual(h.quits, ["stop"]);
  assert.ok(h.levels.some(l => l[3]), "the starter was heard");
});

test("the engine is up on the ground, and in the air only for a while after a power change", () => {
  const h = listen({ kind: "full" });
  assert.ok(h.levels.filter(l => !l[1] && l[2] != null).every(l => l[2] === Sound.ENGINE_UP));
  let s = Sim.fromPreset(ac, "cruise");
  const track = Sound.tracker(Sim);
  const level = sec => { let w; for (let k = 0; k < sec * 10; k++) { s = Sim.tick(s, 0.1); w = track(s); } return w.engine.level; };
  assert.equal(level(1), Sound.ENGINE_UP);
  assert.equal(level(5), Sound.ENGINE_FAINT);
  s = Sim.apply(ac, s, { type: "set", control: "throttle", to: "1800" });
  assert.equal(level(1), Sound.ENGINE_UP);
  assert.equal(level(5), Sound.ENGINE_FAINT);
});

for (const [id, quit] of [["drill-eng-takeoff", "bang"], ["drill-eng-flight", "cough"]]) {
  test(`${id}: ${quit} once, one chime, then the stall horn if nothing is done`, () => {
    const h = listen({ kind: "drill", id }, { pilot: asleep, maxT: 60 });
    assert.deepEqual(h.quits, [quit]);
    assert.equal(h.count("chime"), 1);
    assert.ok(h.horn > h.run.scn.tTrig);
    near(h.cueAt - h.run.scn.tTrig, 10);
  });
}

test("fire on start: crackle and cranking, and the engine never catches", () => {
  const h = listen({ kind: "drill", id: "drill-fire-start" }, { pilot: asleep, maxT: 60 });
  near(h.fire, h.run.scn.tTrig);
  assert.equal(h.count("catch"), 0);
  assert.ok(h.levels.at(-1)[3], "still cranking");
  near(h.cueAt - h.run.scn.tTrig, 10);
});

test("electrical fire makes no sound; its text waits too", () => {
  const h = listen({ kind: "drill", id: "drill-elec-fire" }, { pilot: asleep, maxT: 60 });
  assert.deepEqual([h.shots, h.quits, h.horn, h.fire], [[], [], null, null]);
  near(h.cueAt - h.run.scn.tTrig, 10);
});

test("alternator failure: discharge first, LOW VOLTS and one chime at about 20 s, text 10 s after that", () => {
  const h = listen({ kind: "drill", id: "drill-low-volts" }, { pilot: asleep, maxT: 90 });
  near(h.lowVolts - h.run.scn.tTrig, 20, 1);
  assert.equal(h.count("chime"), 1);
  near(h.shots.find(x => x[0] === "chime")[1], h.lowVolts);
  near(h.cueAt - h.lowVolts, 10);
});

test("alternator failure caught early on the ammeter: ALT off brings LOW VOLTS on at once", () => {
  let s = Sim.fromPreset(ac, "cruise");
  s.fail.alt = "dead";
  s = Sim.tick(s, 1);
  s = Sim.apply(ac, s, { type: "set", control: "alternator", to: "off" });
  assert.ok(ac.checks.lowVoltsOn(s, Sim));
  s = Sim.tick(Sim.apply(ac, s, { type: "set", control: "alternator", to: "on" }), 1);
  assert.ok(ac.checks.lowVoltsOn(s, Sim), "and a dead one stays low");
});

test("low volts practice starts with the light already on", () => {
  const { run, state } = Runner.create(ac, Sim, { kind: "emergency", id: "emer-low-volts" });
  assert.ok(ac.checks.lowVoltsOn(Runner.tick(ac, Sim, run, state, 0.1), Sim));
});

test("with the sound off the text shows at once", () => {
  for (const d of ac.scenarios) {
    const h = listen({ kind: "drill", id: d.id }, { pilot: asleep, maxT: 60, silent: true });
    near(h.cueAt, d.cueFrom ? h.lowVolts : h.run.scn.tTrig);
  }
});

test("results say whether the pilot noticed before the text", () => {
  const late = (run, state) => run.scn.phase === "triggered" && run.scn.tTold == null ? null : Runner.ideal(ac, Sim, run, state);
  for (const d of ac.scenarios) {
    assert.equal(Runner.summary(listen({ kind: "drill", id: d.id }).run).noticed, true, d.id);
    assert.equal(Runner.summary(listen({ kind: "drill", id: d.id }, { pilot: late }).run).noticed, false, d.id);
  }
  assert.equal(Runner.summary(listen({ kind: "normal", id: "cruise" }).run).noticed, null);
});
