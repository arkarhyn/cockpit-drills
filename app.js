// Cockpit Drills: routes, the run loop, the checklist sidebar, results and history.
(function () {
  "use strict";
  const AC = Object.values(window.AIRCRAFT);
  let ac = AC[0];
  const app = document.getElementById("app");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmtT = t => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const pct = x => Math.round(x * 100) + "%";

  // ---------- history (localStorage only) ----------
  const KEY = "cockpit-drills:v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { runs: [] }; } catch { return { runs: [] }; } };
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const specKey = (spec, mode) => `${ac.id}|${spec.kind}|${spec.id || ""}|${mode}`;
  function record(sum) {
    const db = load();
    db.runs.push({ when: new Date().toISOString(), key: specKey(sum.spec, sum.mode), ...sum });
    if (db.runs.length > 1000) db.runs = db.runs.slice(-1000);
    save(db);
  }
  // One saved Full flight, so leaving partway loses nothing.
  const SAVE_KEY = "cockpit-drills:resume";
  const clearSave = () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* storage blocked */ } };
  function readSave() {
    let snap = null;
    try { snap = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* unreadable: treat as none */ }
    const got = Runner.restore(ac, snap);
    if (!got && snap) clearSave();  // the checklists have changed since
    return got && { ...got, revealed: snap.revealed || [] };
  }
  function saveRun() {
    if (!live || live.spec.kind !== "full" || !live.touched || live.run.done) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...Runner.snapshot(ac, live.run, live.state), revealed: [...live.revealed] }));
    } catch { /* storage full or blocked: the flight still runs, it just cannot be resumed */ }
  }
  window.addEventListener("pagehide", saveRun);
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveRun(); });

  const runsFor = (spec, mode) => load().runs.filter(r => r.key === specKey(spec, mode));

  // Touch screens get bigger buttons and a layout to fit them (html.touch in styles.css).
  const touch = navigator.maxTouchPoints > 0 || window.matchMedia("(any-pointer: coarse)").matches;
  document.documentElement.classList.toggle("touch", touch);

  // ---------- sound ----------
  const MUTE_KEY = "cockpit-drills:muted";
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage blocked: sound on */ }
  const sound = Sound.player(Sim, muted);
  for (const ev of ["pointerdown", "pointerup", "click", "keydown"]) document.addEventListener(ev, () => sound.unlock(), true);
  document.addEventListener("visibilitychange", () => sound.setAway(document.hidden));
  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* lasts until the page closes */ }
    sound.setMuted(muted);
    renderSide();
  }

  // ---------- routing ----------
  let live = null;  // the active run
  function route() {
    stop();
    const h = location.hash.replace(/^#/, "") || "home";
    const [view, a, b] = h.split("/");
    if (view === "run") return startRun({ kind: "normal", id: a }, b || "guided");
    if (view === "emer") return startRun({ kind: "emergency", id: a }, "guided");
    if (view === "full" && a === "resume") {
      const got = readSave();
      if (got) return startRun(got.run.spec, got.run.mode, got);
      return home();
    }
    if (view === "full") return startRun({ kind: "full" }, a || "guided");
    if (view === "drill") return startRun({ kind: "drill", id: a }, "guided");
    if (view === "surprise") return startRun({ kind: "surprise" }, "guided");
    if (view === "history") return history();
    if (view === "about") return about();
    home();
  }
  window.addEventListener("hashchange", route);

  // ---------- home ----------
  function best(spec, mode) {
    const rs = runsFor(spec, mode);
    if (!rs.length) return `<span class="muted">not flown yet</span>`;
    const clean = rs.filter(r => r.missedItems === 0);
    const last = rs[rs.length - 1];
    return `last ${pct(last.accuracy)} in ${fmtT(last.t)}${clean.length ? ` · best clean ${fmtT(Math.min(...clean.map(r => r.t)))}` : ""} · ${rs.length} run${rs.length > 1 ? "s" : ""}`;
  }
  function home() {
    const saved = readSave();
    const resume = saved ? `<div class="go"><a href="#full/resume">Resume Full flight: item ${saved.run.i + 1} of ${saved.run.items.length}, ${fmtT(saved.run.t)}${saved.run.mode === "recall" ? " (Recall)" : ""}</a></div>
      <div class="meta">Starting a new Full flight replaces this one.</div>` : "";
    const card = (l, links) => `<div class="card"><h3>${esc(l.title)}</h3><div class="meta">${l.items.length} items</div>${links}</div>`;
    const normal = ac.normal.map((l, n) => card({ ...l, title: `${n + 1}. ${l.title}` },
      `<div class="go"><a href="#run/${l.id}/guided">Guided</a><a href="#run/${l.id}/recall">Recall</a></div>
       <div class="meta">${best({ kind: "normal", id: l.id }, "guided")}</div>`)).join("");
    const emer = ac.emergency.map(l => card(l, `<div class="go"><a href="#emer/${l.id}">Practice</a></div><div class="meta">${best({ kind: "emergency", id: l.id }, "guided")}</div>`)).join("");
    const drills = ac.scenarios.map(d => `<div class="card"><h3>${esc(d.title)}</h3><div class="meta">during: ${esc(Runner.findList(ac, d.during).title)}</div>
       <div class="go"><a href="#drill/${d.id}">Fly it</a></div><div class="meta">${best({ kind: "drill", id: d.id }, "guided")}</div></div>`).join("");
    app.innerHTML = `
      <div class="page">
        <p class="lead">Practise the ${esc(ac.name)} checklists on a clickable panel. <b>Guided</b> shows each item; click the matching switch,
        lever or gauge. <b>Recall</b> hides the items. If an item is already set, tap its row in the checklist or press Space; H shows a hint.</p>
        ${resume}
        <h2>Normal procedures</h2>
        <div class="grid">${normal}
          <div class="card wide"><h3>Full flight</h3><div class="meta">All ${ac.normal.length} checklists in order, from cold and dark to shutdown.</div>
            <div class="go"><a href="#full/guided">Guided</a><a href="#full/recall">Recall</a></div><div class="meta">${best({ kind: "full" }, "guided")}</div></div>
        </div>
        <h2>Scenario drills</h2>
        <p class="muted">A normal checklist with a failure hidden in it. Spot it, press <b>Emergency</b>, pick the right checklist, run it. Memory items stay hidden until done.</p>
        <div class="grid">${drills}
          <div class="card wide"><h3>Surprise me</h3><div class="meta">A random checklist. Something may fail, or nothing will.</div><div class="go"><a href="#surprise">Fly it</a></div></div>
        </div>
        <h2>Emergency procedures</h2>
        <p class="muted">Learn the emergency checklists on their own, failure already showing.</p>
        <div class="grid">${emer}</div>
      </div>`;
  }

  // ---------- a run ----------
  function startRun(spec, mode, saved) {
    let created = saved;
    if (!saved) try { created = Runner.create(ac, Sim, spec, { mode }); } catch (e) { app.innerHTML = `<div class="page"><p>${esc(e.message)}</p><a href="#home">Home</a></div>`; return; }
    const { run } = created;
    app.innerHTML = `<div class="runview"><div id="panelHost"></div><aside id="side"></aside></div><div id="results"></div>`;
    // buttons never keep focus, so Space always means "confirm" and never re-presses the last control
    app.querySelector(".runview").addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });
    live = { run, state: created.state, spec, mode, fb: null, revealed: new Set(saved ? saved.revealed : []), hint: false, touched: !!saved, sure: 0, rowTap: 0, sig: "", saved: false };
    if (saved) live.fb = { level: "info", text: "Resumed where you left off." };
    document.body.classList.add("flying");
    live.panel = Panel.build(document.getElementById("panelHost"), ac, act, { touch });
    sound.start();
    live.timer = setInterval(loop, 100);
    renderSide();
    loop();
  }
  function stop() {
    if (live) { saveRun(); clearInterval(live.timer); }
    live = null;
    sound.stop();
    document.body.classList.remove("flying");
  }
  // Start over in the same mode. A Full flight asks for a second press first, since it can be long.
  const SURE_MS = 3000;
  function restart() {
    if (!live) return;
    const full = live.spec.kind === "full", me = live;
    if (full && live.touched && !live.run.done && !(performance.now() - live.sure < SURE_MS && live.sure)) {
      live.sure = performance.now();
      live.fb = { level: "info", text: "Press Restart again to start the whole flight over." };
      renderSide();
      setTimeout(() => {
        if (live !== me || !me.sure) return;
        me.sure = 0;
        me.fb = null;
        renderSide();
      }, SURE_MS);
      return;
    }
    if (full) {
      live.touched = false;  // so leaving this run does not save it again
      clearSave();
      window.history.replaceState(null, "", "#full/" + live.mode);
    }
    route();
  }

  // el: the control that was tapped; without one (Space, a row tap) the item's own control is coloured.
  function act(a, el) {
    if (!live || live.run.done) return;
    const it = Runner.current(live.run);
    live.sure = 0;
    live.touched = true;
    if (a.type === "press") sound.click("button");
    else if (a.type === "set" && live.state.c[a.control] !== a.to) sound.click(ac.controls[a.control].type);
    const r = Runner.act(ac, Sim, live.run, live.state, a);
    live.state = r.state;
    if (r.fb) live.fb = r.fb;
    if (a.type !== "hint") { live.hint = false; Panel.highlight(live.panel, null); }
    if (r.fb && el) Panel.flash([el], r.fb.level);
    else if (r.fb && a.type === "confirm" && it) Panel.flashItem(live.panel, it, r.fb.level);
    saveRun();
    if (live.spec.kind === "full" && location.hash !== "#full/resume") window.history.replaceState(null, "", "#full/resume");  // a page refresh resumes too
    renderSide();
    loop();
  }

  function loop() {
    if (!live) return;
    const { run } = live;
    if (!document.hidden && !run.done) live.state = Runner.tick(ac, Sim, run, live.state, 0.1);
    const scn = run.scn;
    let cueText = Runner.cue(run, !sound.audible);
    if (scn && scn.def.clearedCue && live.state.fail && ["engFire", "elecFire"].some(k => scn.def.fail && scn.def.fail[k] && live.state.fail[k] === "out")) cueText = scn.def.clearedCue;
    Panel.update(live.panel, live.state, Sim, { cue: cueText, slowSmoke: scn && !scn.practice && scn.def.fail && scn.def.fail.elecFire });
    if (!run.done) sound.frame(live.state);
    const tEl = document.getElementById("clock");
    if (tEl) tEl.textContent = fmtT(run.t);
    if (run.done && !live.saved) finish();
  }

  function itemText(it, k) {
    const r = live.run.res[k];
    const recall = live.mode === "recall";
    const drill = live.spec.kind === "drill" || live.spec.kind === "surprise";
    const hidden = !r.done && !r.skipped && !live.revealed.has(k) && (recall || (it.memory && drill));
    if (hidden) return `<span class="hidden">${it.memory ? "memory item" : "?"}</span>`;
    return `<span class="say">${esc(it.say)}</span><span class="dots"></span><span class="resp">${esc(it.resp)}</span>`;
  }

  const ROW_TAP_MS = 300;
  function renderSide() {
    if (!live) return;
    const { run } = live;
    const sig = `${run.i}|${run.items.length}|${run.res.map(r => r.misses.length + (r.done ? "d" : "") + (r.skipped ? "s" : "")).join(",")}|${live.revealed.size}|${live.fb && live.fb.text}|${live.showEm}|${live.sure}|${muted}`;
    if (sig === live.sig) return;
    live.sig = sig;
    let html = "", ahead = 0;
    const fade = live.mode === "guided";  // Guided and drills: the next three stay bright, later ones step back
    run.items.forEach((it, k) => {
      const sec = run.sections[it.section];
      if (sec.start === k) html += `<li class="sec ${sec.kind}">${esc(sec.title)}</li>`;
      const r = run.res[k];
      if (r.na) return;
      if (k > run.i) ahead++;
      const cls = [k === run.i ? "cur" : "", r.done ? "done" : "", r.skipped ? "skipped" : "", r.misses.length ? "missed" : "", r.abandoned ? "abandoned" : "", it.memory ? "mem" : "", fade && k > run.i ? (ahead <= 3 ? "near" : ahead <= 6 ? "far" : "farther") : ""].join(" ");
      html += `<li class="${cls}" ${k === run.i ? 'id="curItem" title="Tap if it is already set or done (Space)"' : ""}><span class="mark">${r.done ? "✓" : r.skipped ? "×" : k === run.i ? "▸" : ""}</span>${itemText(it, k)}${r.misses.length ? `<span class="mc">${r.misses.length}</span>` : ""}</li>`;
    });
    const canDeclare = live.spec.kind === "drill" || live.spec.kind === "surprise";
    const emMenu = live.showEm ? `<div class="emmenu">${ac.emergency.map(l => `<button data-em="${l.id}">${esc(l.title)}</button>`).join("")}<button data-em="">Cancel</button></div>` : "";
    const fb = live.fb ? `<div class="fb ${live.fb.level}">${esc(live.fb.text)}</div>` : `<div class="fb info">Do the item marked ▸: click the matching control or gauge.</div>`;
    const side = document.getElementById("side");
    const oldList = side.querySelector(".items");
    const prevTop = oldList ? oldList.scrollTop : 0;
    side.innerHTML = `
      <div class="sidehead"><a href="#home" class="back">‹ Home</a><span class="mode ${live.mode}">${live.mode === "recall" ? "RECALL" : "GUIDED"}</span><span id="clock" class="clock">${fmtT(run.t)}</span><button class="mute" data-do="mute" aria-label="${muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"}" title="${muted ? "Sound off" : "Sound on"} (M)">${muted ? "🔇" : "🔊"}</button></div>
      <h2>${esc(run.title)}</h2>
      ${fb}
      <div class="btns">
        <button data-do="confirm" title="Space">✓ Already set</button>
        <button data-do="hint" title="H">Hint</button>
        <button data-do="skip">Skip</button>
        <button data-do="restart" title="R">${live.sure ? "Sure?" : "Restart"}</button>
        ${canDeclare ? `<button data-do="emergency" class="emer">Emergency</button>` : ""}
      </div>
      ${emMenu}
      <ol class="items">${html}</ol>`;
    const cur = document.getElementById("curItem");
    // Keep the current item about a quarter of the way down, so the last items done stay above it
    // and the ones coming up stay visible below (Recall mode still hides their text).
    const list = side.querySelector(".items");
    if (cur && list) {
      list.scrollTop = prevTop;
      const target = Math.max(0, list.scrollTop + cur.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight * 0.25);
      const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      list.scrollTo({ top: target, behavior: calm ? "auto" : "smooth" });
    }
    side.onclick = e => {
      const b = e.target.closest("button");
      if (!b) {
        // the current row works like Space; a quick second tap would hit the next item, so it is ignored
        if (e.target.closest("#curItem") && performance.now() - live.rowTap > ROW_TAP_MS) { live.rowTap = performance.now(); doBtn("confirm"); }
        return;
      }
      if (b.dataset.em !== undefined) { live.showEm = false; if (b.dataset.em) act({ type: "declare", id: b.dataset.em }); else renderSide(); return; }
      doBtn(b.dataset.do);
    };
  }
  function doBtn(what) {
    if (!live) return;
    if (what === "confirm") act({ type: "confirm" });
    else if (what === "skip") act({ type: "skip" });
    else if (what === "restart") restart();
    else if (what === "mute") toggleMute();
    else if (what === "emergency") { live.showEm = !live.showEm; renderSide(); }
    else if (what === "hint") {
      const it = Runner.current(live.run);
      if (!it) return;
      live.revealed.add(live.run.i);
      Runner.act(ac, Sim, live.run, live.state, { type: "hint" });
      Panel.highlight(live.panel, it);
      live.fb = { level: "info", text: `Hint: ${it.say}: ${it.resp}` };
      live.sig = "";
      renderSide();
    }
  }
  document.addEventListener("keydown", e => {
    if (!live || (e.target.closest && e.target.closest("input,textarea"))) return;
    if (e.key === " ") { e.preventDefault(); doBtn("confirm"); }
    else if (e.key === "h" || e.key === "H") doBtn("hint");
    else if (e.key === "r" || e.key === "R") doBtn("restart");
    else if (e.key === "m" || e.key === "M") doBtn("mute");
    else if (e.key === "Escape") location.hash = "#home";
  });

  function finish() {
    live.saved = true;
    sound.stop();
    if (live.spec.kind === "full") clearSave();
    const sum = Runner.summary(live.run);
    record(sum);
    const prev = runsFor(live.spec, live.mode).slice(0, -1).filter(r => r.missedItems === 0);
    const bestPrev = prev.length ? Math.min(...prev.map(r => r.t)) : null;
    const pb = sum.missedItems === 0 && (bestPrev == null || sum.t < bestPrev);
    const misses = sum.missedKeys.map(m => `<li><b>${esc(m.say)}: ${esc(m.resp)}</b><br><span class="muted">${esc(m.why.join(" · "))}</span></li>`).join("");
    const noFail = live.spec.kind === "surprise" && !live.run.scn;
    document.getElementById("results").innerHTML = `
      <div class="overlay"><div class="dialog">
        <h2>${sum.missedItems === 0 ? "Clean run" : "Done"}${pb ? " · personal best" : ""}</h2>
        <div class="stats">
          <div><b>${fmtT(sum.t)}</b><span>time</span></div>
          <div><b>${pct(sum.accuracy)}</b><span>items right first time</span></div>
          <div><b>${sum.misses}</b><span>misses</span></div>
          <div><b>${sum.hints}</b><span>hints</span></div>
          ${sum.recognition != null ? `<div><b>${sum.recognition.toFixed(1)} s</b><span>to recognise, ${sum.noticed ? "noticed it yourself" : "after the text"}</span></div>` : ""}
        </div>
        ${noFail ? `<p>No failure this time. Staying ready for one is the drill.</p>` : ""}
        ${sum.scenario ? `<p>Scenario: ${esc(sum.scenario)}</p>` : ""}
        ${misses ? `<h3>Work on</h3><ul class="misslist">${misses}</ul>` : ""}
        <div class="go">
          <a href="javascript:void 0" data-again>Again</a>
          ${live.spec.kind === "normal" || live.spec.kind === "full" ? `<a href="#${live.spec.kind === "full" ? "full" : "run/" + live.spec.id}/${live.mode === "recall" ? "guided" : "recall"}">${live.mode === "recall" ? "Guided" : "Try recall"}</a>` : ""}
          <a href="#home">Home</a>
        </div>
      </div></div>`;
    document.querySelector("[data-again]").onclick = e => { e.preventDefault(); restart(); };
  }

  // ---------- history ----------
  function history() {
    const runs = load().runs.filter(r => r.key.startsWith(ac.id + "|"));
    const groups = {};
    for (const r of runs) (groups[r.key] = groups[r.key] || []).push(r);
    const rows = Object.values(groups).map(rs => {
      const last = rs.slice(-10);
      const clean = rs.filter(r => r.missedItems === 0);
      const bars = last.map(r => `<i style="height:${Math.max(8, r.accuracy * 100)}%" class="${r.accuracy === 1 ? "ok" : ""}" title="${pct(r.accuracy)}"></i>`).join("");
      return `<tr><td>${esc(rs[0].title)}</td><td>${esc(rs[0].mode)}</td><td>${rs.length}</td><td>${clean.length ? fmtT(Math.min(...clean.map(r => r.t))) : "-"}</td>
        <td>${pct(rs.reduce((n, r) => n + r.accuracy, 0) / rs.length)}</td><td><span class="spark">${bars}</span></td></tr>`;
    }).join("");
    const weak = {};
    for (const r of runs) for (const m of r.missedKeys || []) { const w = weak[m.key] = weak[m.key] || { ...m, n: 0 }; w.n++; }
    const weakRows = Object.values(weak).sort((a, b) => b.n - a.n).slice(0, 12)
      .map(w => `<tr><td>${w.n}</td><td>${esc(w.say)}: ${esc(w.resp)}</td><td class="muted">${esc(w.key.split(":")[0])}</td></tr>`).join("");
    app.innerHTML = `<div class="page">
      <h2>History</h2>
      ${rows ? `<table class="tbl"><tr><th>Checklist</th><th>Mode</th><th>Runs</th><th>Best clean</th><th>Avg right</th><th>Last 10</th></tr>${rows}</table>` : `<p class="muted">No runs yet.</p>`}
      <h2>Weakest items</h2>
      ${weakRows ? `<table class="tbl"><tr><th>Misses</th><th>Item</th><th>Checklist</th></tr>${weakRows}</table>` : `<p class="muted">Nothing missed yet.</p>`}
      <p><button id="clear" class="danger">Clear history</button></p></div>`;
    const b = document.getElementById("clear");
    b.onclick = () => {
      if (b.dataset.sure) { localStorage.removeItem(KEY); history(); }
      else { b.dataset.sure = "1"; b.textContent = "Click again to clear all runs"; }
    };
  }

  // ---------- about ----------
  function about() {
    app.innerHTML = `<div class="page prose">
      <h2>About</h2>
      <p><b>For simulator practice only. Not for real flight.</b> The checklists are written in this app's own words from the usual
      ${esc(ac.name)} flow. Use your aircraft's official checklist (in MSFS 2024, the one in the cockpit or tablet) as the reference.</p>
      <h3>Numbers to check against your checklist</h3>
      <ul>${ac.numbers.map(n => `<li>${esc(n)}</li>`).join("")}</ul>
      <h3>Simplified on purpose</h3>
      <ul>
        <li>Electrical: the PFD runs on the master battery or the standby battery; the MFD engine page on the master battery; radios, map, transponder and autopilot on the avionics buses. The real bus split differs.</li>
        <li>Flight: no flight model. Airspeed, altitude and vertical speed follow the power and the autopilot mode or the pitch you hand fly to.</li>
        <li>Autopilot: modes, ALT capture and the mode strip behave like the GFC 700; NOSE UP/DN changes VS by 100 fpm and FLC speed by 1 kt.</li>
        <li>Engine: it needs priming to start, the key springs back from START, mixture cutoff stops it, single magnetos drop RPM.</li>
      </ul>
      <h3>Keys</h3>
      <ul><li><b>Space</b>, or a tap on the current checklist row: confirm an item that is already set, or an action item (briefings, checks)</li><li><b>H</b>: hint (counted)</li><li><b>R</b>: restart (twice in Full flight)</li><li><b>M</b>: sound on or off</li><li><b>Esc</b>: home</li></ul>
      <h3>Colours on the panel</h3>
      <p>Green: right. Red: a miss. Amber: no miss, but not finished or not there yet.</p>
      <h3>Sound and failures</h3>
      <p>In a drill the panel tells you first: listen to the engine, watch the gauges, look for smoke. Text describing the failure appears only after
      ${Runner.CUE_WAIT} seconds. With the sound off it appears at once. In the air the engine fades back a few seconds after each power change. The sounds are made by the app, not recorded.</p>
      <h3>Full flight</h3>
      <p>It saves as you go. Leave any time and pick it up from the home page. One flight is kept, in this browser; finishing or restarting clears it.</p>
      <h3>Scoring</h3>
      <p>A miss is any action that is not the current item, confirming something that is not done, a skip, a false alarm or the wrong emergency checklist.
      Moving a switch always moves it: the panel is real, the checklist judges. History stays in this browser.</p>
    </div>`;
  }

  // offline copy, as on the CISSP site
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  window.__cd = () => live;  // read-only handle for the headless UI test (tools/uibot.js)
  document.getElementById("acname").textContent = ac.short;
  route();
})();
