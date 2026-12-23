// Validates every aircraft data file: each checklist item names a real control, state, instrument
// and check; presets, scenarios and the panel layout point at things that exist.
// node tools/check.mjs
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const root = new URL("..", import.meta.url);
const errs = [];
const err = (where, msg) => errs.push(`${where}: ${msg}`);

const files = readdirSync(new URL("aircraft/", root)).filter(f => f.endsWith(".js"));
const html = readFileSync(new URL("index.html", root), "utf8");
for (const f of files) {
  const ac = require(new URL("aircraft/" + f, root).pathname.replace(/^\/([A-Z]:)/, "$1"));
  const at = `${f}`;
  if (!html.includes(`aircraft/${f}`)) err(at, "not loaded by index.html");
  const C = ac.controls, I = ac.instruments, K = ac.checks;
  for (const [id, d] of Object.entries(C)) {
    if (!["toggle", "select", "lever", "button"].includes(d.type)) err(at, `control ${id} has type ${d.type}`);
    if (d.type !== "button") {
      if (!d.states.includes(d.init)) err(at, `control ${id} init ${d.init} not a state`);
      for (const st of d.states) if (!d.names || !(st in d.names)) err(at, `control ${id} state ${st} has no name`);
    }
  }
  const okState = (w, id, to) => {
    if (!C[id]) return err(w, `unknown control ${id}`);
    if (C[id].type === "button") return err(w, `${id} is a button, not settable`);
    if (!C[id].states.includes(to)) err(w, `${id} has no state ${to}`);
  };
  for (const [name, p] of Object.entries(ac.presets)) {
    if (p.base && !ac.presets[p.base]) err(`${at} preset ${name}`, `unknown base ${p.base}`);
    for (const [id, to] of Object.entries(p.c || {})) okState(`${at} preset ${name}`, id, to);
  }
  const lists = [...ac.normal, ...ac.emergency];
  const ids = new Set();
  for (const l of lists) {
    if (ids.has(l.id)) err(at, `duplicate list id ${l.id}`);
    ids.add(l.id);
    const preset = l.preset || (l.practice && l.practice.preset);
    if (!ac.presets[preset]) err(`${at} ${l.id}`, `unknown preset ${preset}`);
    const keys = new Set();
    l.items.forEach((it, n) => {
      const w = `${at} ${l.id}#${n + 1}`;
      const key = `${it.say}:${it.resp}`;
      if (keys.has(key)) err(w, `duplicate item text "${key}" (history keys must be unique)`);
      keys.add(key);
      if (!it.say || !it.resp) err(w, "missing say/resp");
      if (it.kind === "set") okState(w, it.control, it.to);
      else if (it.kind === "press") { if (!C[it.control] || C[it.control].type !== "button") err(w, `press needs a button, got ${it.control}`); }
      else if (it.kind === "verify") { if (!I[it.target]) err(w, `unknown instrument ${it.target}`); }
      else if (it.kind !== "ack") err(w, `unknown kind ${it.kind}`);
      for (const k of ["expect", "if"]) if (it[k] && !K[it[k]]) err(w, `unknown check ${it[k]}`);
      for (const [id, to] of Object.entries(it.targets || {})) okState(w, id, to);
      if (it.kind === "ack" && it.targets && !it.expect) err(w, "targets need an expect");
    });
  }
  for (const d of ac.scenarios) {
    const w = `${at} scenario ${d.id}`;
    if (!ac.normal.find(l => l.id === d.during)) err(w, `during ${d.during} is not a normal list`);
    if (!ac.emergency.find(l => l.id === d.emergency)) err(w, `emergency ${d.emergency} unknown`);
    const list = ac.normal.find(l => l.id === d.during);
    if (d.trigger.afterItem && list && d.trigger.afterItem[1] >= list.items.length - 1) err(w, "trigger range must end before the last item");
    if (!d.cue) err(w, "no cue text");
    if (d.cueFrom && !K[d.cueFrom]) err(w, `unknown check ${d.cueFrom}`);
    if (d.trigger.onSet) okState(w, d.trigger.onSet.control, d.trigger.onSet.to);
    if (!d.trigger.afterItem && !d.trigger.onSet) err(w, "no trigger");
  }
  // every control must be reachable on the panel
  const onPanel = new Set([...ac.panel.apColumn, ...ac.panel.apKnobs, ...ac.panel.rows.flat().flatMap(g => g.ctls)]);
  if (ac.panel.displays === "g1000") for (const id of ["xpdr", "comSwap", "baro"]) onPanel.add(id);
  for (const id of Object.keys(C)) if (!onPanel.has(id)) err(at, `control ${id} is not on the panel`);
  for (const id of onPanel) if (!C[id]) err(at, `panel names unknown control ${id}`);
  // house style: no em dashes in user-facing text
  const text = readFileSync(new URL("aircraft/" + f, root), "utf8");
  if (text.includes("—")) err(at, "contains an em dash");
}
for (const f of ["index.html", "app.js", "panel.js", "runner.js", "sim.js", "sound.js", "README.md"]) {
  try { if (readFileSync(new URL(f, root), "utf8").includes("—")) err(f, "contains an em dash"); } catch { err(f, "missing"); }
}

if (errs.length) { console.log(errs.join("\n")); console.log(`\n${errs.length} problem(s)`); process.exit(1); }
console.log(`OK: ${files.length} aircraft file(s) checked`);
