// Draws the cockpit panel once from the aircraft's layout, then updates it from the sim state.
// Clicks become actions: {type:'set'|'press'|'verify', ...} passed to onAction.
(function (root) {
  "use strict";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function ctlHtml(ac, id) {
    const d = ac.controls[id];
    if (d.type === "button") return `<button class="ctl btn" data-press="${id}">${esc(d.label)}</button>`;
    if (d.type === "toggle") {
      return `<button class="ctl toggle ${d.style || ""}" data-ctl="${id}" data-toggle="1"><span class="rocker"><span></span></span><span class="lbl">${esc(d.label)}</span></button>`;
    }
    const opts = d.states.map(st => `<button data-ctl="${id}" data-to="${st}">${esc(d.names[st])}</button>`);
    const lamp = id === "stbyBatt" ? `<span class="lamp" data-inst="stbyLight" title="STBY BATT test light"></span>` : "";
    return `<div class="ctl ${d.type} ${d.style || ""}" data-grp="${id}"><div class="lbl">${esc(d.label)}${lamp}</div><div class="opts">${(d.type === "lever" ? opts.reverse() : opts).join("")}</div></div>`;
  }

  function g1000(ac) {
    const ap = ac.panel.apColumn.map(id => ctlHtml(ac, id)).join("");
    const knobs = ac.panel.apKnobs.map(id => ctlHtml(ac, id)).join("");
    return `
    <div class="displays">
      <div class="ap-col"><div class="ap-title">AUTOPILOT</div>${ap}<div class="knobs">${knobs}</div></div>
      <div class="screen pfd" data-screen="pfd">
        <div class="pfd-top">
          <div class="com"><span class="k">COM1</span> <b data-v="comAct"></b> <span data-v="comStby"></span> ${ctlHtml(ac, "comSwap")}</div>
          <div class="fma" data-inst="fma"><span data-v="lat"></span><span data-v="apst"></span><span data-v="vert"></span></div>
        </div>
        <div class="pfd-mid">
          <div class="tape" data-inst="ias"><small>IAS</small><b data-v="ias"></b><small>KT</small></div>
          <div class="att" data-inst="att"><div class="horizon" data-v="horizon"><div class="sky"></div><div class="ground"></div></div><div class="wings"></div></div>
          <div class="tape" data-inst="alt"><small class="sel" data-v="altSel"></small><b data-v="alt"></b><small>FT</small><small data-v="vs"></small></div>
          <div class="annun" data-inst="annun" data-v="annun"></div>
        </div>
        <div class="pfd-bot">
          <div class="hsi" data-inst="hsi">HDG <b data-v="hdg"></b> BUG <span data-v="bug"></span></div>
          <div class="baro">${ctlHtml(ac, "baro")}<span data-v="baro"></span></div>
          <div class="xp">XPDR 1200 ${ctlHtml(ac, "xpdr")}</div>
        </div>
        <div class="offmsg">NO POWER</div>
      </div>
      <div class="screen mfd" data-screen="mfd">
        <div class="eis">
          <div class="g" data-inst="rpm"><span>RPM</span><b data-v="rpm"></b><i class="bar"><i data-v="rpmBar"></i></i></div>
          <div class="g" data-inst="ff"><span>FFLOW GPH</span><b data-v="ff"></b></div>
          <div class="g" data-inst="oilP"><span>OIL PRES</span><b data-v="oilP"></b></div>
          <div class="g" data-inst="oilT"><span>OIL TEMP</span><b data-v="oilT"></b></div>
          <div class="g" data-inst="fuelQty"><span>FUEL QTY GAL</span><b data-v="fuel"></b></div>
          <div class="g" data-inst="volts"><span>M BUS VOLTS</span><b data-v="volts"></b></div>
          <div class="g" data-inst="amps"><span>M BATT AMPS</span><b data-v="amps"></b></div>
        </div>
        <div class="map"><div data-v="map"></div></div>
        <div class="offmsg">NO POWER</div>
      </div>
    </div>`;
  }

  const groupHtml = (ac, g) => `<section class="pgroup"><h4>${esc(g.title)}</h4><div class="pctls">${g.ctls.map(id => ctlHtml(ac, id)).join("")}</div></section>`;
  const rowHtml = (ac, row) => `<div class="prow">${row.map(g => groupHtml(ac, g)).join("")}</div>`;
  // Touch: buttons are bigger, so the tall levers stand on the left and the groups after them wrap alongside.
  function touchRows(ac) {
    const hasLever = g => g.ctls.some(id => ac.controls[id].type === "lever");
    const first = ac.panel.rows.findIndex(row => row.some(hasLever));
    if (first < 0) return ac.panel.rows.map(row => rowHtml(ac, row)).join("");
    const deck = ac.panel.rows.slice(first).flat();
    return ac.panel.rows.slice(0, first).map(row => rowHtml(ac, row)).join("") +
      `<div class="deck">${rowHtml(ac, deck.filter(hasLever))}${rowHtml(ac, deck.filter(g => !hasLever(g)))}</div>`;
  }

  function build(host, ac, onAction, opts) {
    const rows = opts && opts.touch ? touchRows(ac) : ac.panel.rows.map(row => rowHtml(ac, row)).join("");
    host.innerHTML = `<div class="panel">${g1000(ac)}${rows}<div class="cue" data-v="cue"></div><div class="smoke" data-v="smoke"></div></div>`;
    const el = host.firstElementChild;
    const v = {};
    el.querySelectorAll("[data-v]").forEach(n => { v[n.dataset.v] = n; });
    el.addEventListener("click", e => {
      const t = e.target;
      const to = t.closest("[data-to]");
      if (to) return onAction({ type: "set", control: to.dataset.ctl, to: to.dataset.to }, to);
      const tg = t.closest("[data-toggle]");
      if (tg) return onAction({ type: "set", control: tg.dataset.ctl, to: tg.classList.contains("on") ? "off" : "on" }, tg);
      const pr = t.closest("[data-press]");
      if (pr) { pr.classList.add("pressed"); setTimeout(() => pr.classList.remove("pressed"), 150); return onAction({ type: "press", control: pr.dataset.press }, pr); }
      const ins = t.closest("[data-inst]");
      if (ins) { ins.classList.add("looked"); setTimeout(() => ins.classList.remove("looked"), 300); return onAction({ type: "verify", target: ins.dataset.inst }, ins); }
    });
    return { el, v, ac };
  }

  const set = (n, txt) => { if (n && n.textContent !== txt) n.textContent = txt; };

  function update(p, s, Sim, extra) {
    const { el, v, ac } = p;
    extra = extra || {};
    for (const [id, d] of Object.entries(ac.controls)) {
      if (d.type === "toggle") { const b = el.querySelector(`[data-toggle][data-ctl="${id}"]`); if (b) b.classList.toggle("on", s.c[id] === "on"); }
      else if (d.type !== "button") el.querySelectorAll(`[data-ctl="${id}"][data-to]`).forEach(b => b.classList.toggle("cur", b.dataset.to === s.c[id]));
    }
    const lamp = el.querySelector('[data-inst="stbyLight"]');
    if (lamp) lamp.classList.toggle("lit", s.c.stbyBatt === "test");

    const pfd = Sim.pfdOn(s), mfd = Sim.mfdOn(s);
    el.querySelector('[data-screen="pfd"]').classList.toggle("off", !pfd);
    el.querySelector('[data-screen="mfd"]').classList.toggle("off", !mfd);
    const fl = s.fl, ap = s.ap, avi = Sim.mapOn(s);
    set(v.comAct, avi ? s.com.act : "---.---");
    set(v.comStby, avi ? s.com.stby : "---.---");
    set(v.ias, fl.air || fl.ias > 30 ? String(Math.round(fl.ias)) : "---");
    set(v.alt, String(Math.round(fl.alt / 10) * 10));
    set(v.altSel, /^\d+$/.test(s.c.altSel) ? "SEL " + s.c.altSel : "SEL -----");
    set(v.vs, (fl.vs > 0 ? "+" : "") + Math.round(fl.vs / 50) * 50 + " fpm");
    set(v.hdg, String(Math.round(fl.hdg)).padStart(3, "0") + "°");
    set(v.bug, String(Math.round(fl.bug)).padStart(3, "0") + "°");
    set(v.baro, s.flags.baroSet ? "30.02 IN" : "29.92 IN");
    v.horizon.style.transform = `translateY(${Math.max(-30, Math.min(30, fl.vs / 40))}px)`;
    // mode strip: green active, white armed
    const apPow = Sim.apPower(s);
    const armed = ap.on || ap.fd ? ((ap.vert === "VS" || ap.vert === "FLC") && /^\d+$/.test(s.c.altSel) ? " ALTS" : "") : "";
    set(v.lat, apPow && (ap.on || ap.fd) ? ap.lat : "");
    v.apst.textContent = apPow && ap.on ? "AP" : "";
    v.apst.classList.toggle("disc", !ap.on && s.flags.apDisc != null && s.t - s.flags.apDisc < 3);
    if (!ap.on && s.flags.apDisc != null && s.t - s.flags.apDisc < 3) v.apst.textContent = "AP";
    v.vert.innerHTML = apPow && (ap.on || ap.fd) ? `${esc(ap.vert)}${ap.vert === "VS" ? " " + ap.vsT : ap.vert === "FLC" ? " " + ap.flcT + "KT" : ""}<em>${armed}</em>` : "";
    const ann = Sim.annunciations(s);
    const annHtml = ann.map(a => `<div class="${a.level}">${esc(a.text)}</div>`).join("");
    if (v.annun.innerHTML !== annHtml) v.annun.innerHTML = annHtml;

    const e = s.eng;
    set(v.rpm, String(Math.round(e.rpm / 10) * 10));
    v.rpmBar.style.width = Math.min(100, e.rpm / 27) + "%";
    set(v.ff, Sim.fuelFlow(s).toFixed(1));
    set(v.oilP, String(Math.round(e.oilP)));
    v.oilP.className = e.oilP < 25 ? "red" : "green";
    set(v.oilT, String(Math.round(e.oilT)));
    v.oilT.className = e.oilT < 100 ? "amber" : "green";
    set(v.fuel, `L ${Math.round(s.fuel.l)}   R ${Math.round(s.fuel.r)}`);
    set(v.volts, s.elec.volts.toFixed(1));
    v.volts.className = s.elec.volts < 24.5 ? "amber" : "green";
    set(v.amps, (s.elec.amps > 0 ? "+" : "") + s.elec.amps);
    v.amps.className = s.elec.amps < 0 ? "red" : "green";
    set(v.map, !avi ? "AVIONICS OFF" : fl.air ? `AIRBORNE  ${Math.round(fl.alt / 100) * 100} FT  ${Math.round(fl.ias)} KT` : s.flags.landed ? "LANDED" : "ON GROUND");

    set(v.cue, extra.cue || "");
    v.cue.classList.toggle("show", !!extra.cue);
    v.smoke.classList.toggle("show", s.fail.engFire === "burning" || s.fail.elecFire === "burning");
    v.smoke.classList.toggle("slow", !!extra.slowSmoke);
  }

  function highlight(p, it) {
    p.el.querySelectorAll(".hint").forEach(n => n.classList.remove("hint"));
    if (!it) return;
    const sel = [];
    if (it.kind === "set") sel.push(`[data-ctl="${it.control}"][data-to="${it.to}"]`, `[data-toggle][data-ctl="${it.control}"]`);
    if (it.kind === "press") sel.push(`[data-press="${it.control}"]`);
    if (it.kind === "verify") sel.push(`[data-inst="${it.target}"]`);
    for (const c of Object.keys(it.targets || {})) sel.push(`[data-toggle][data-ctl="${c}"]`);
    const found = sel.length ? p.el.querySelectorAll(sel.join(",")) : [];
    found.forEach(n => n.classList.add("hint"));
    if (found[0]) found[0].scrollIntoView({ block: "nearest" });  // on a short screen the panel can be scrolled away from it
  }

  // Colour a control for a moment: ok (green), miss (red) or info (amber).
  const FLASH_MS = 650;
  function flash(els, level) {
    for (const n of els) {
      clearTimeout(n._flash);
      n.classList.remove("flash-ok", "flash-miss", "flash-info");
      void n.offsetWidth;  // restart the glow when the same control is tapped again
      n.classList.add("flash-" + level);
      n._flash = setTimeout(() => n.classList.remove("flash-" + level), FLASH_MS);
    }
  }
  // The control an item belongs to: the chosen position when it is right, the whole control when it is not.
  function flashItem(p, it, level) {
    const sel = [];
    if (it.kind === "set") sel.push(`[data-toggle][data-ctl="${it.control}"]`, level === "ok" ? `[data-ctl="${it.control}"][data-to="${it.to}"]` : `[data-grp="${it.control}"]`);
    if (it.kind === "press") sel.push(`[data-press="${it.control}"]`);
    if (it.kind === "verify") sel.push(`[data-inst="${it.target}"]`);
    for (const c of Object.keys(it.targets || {})) sel.push(`[data-toggle][data-ctl="${c}"]`);
    if (sel.length) flash(p.el.querySelectorAll(sel.join(",")), level);
  }

  root.Panel = { build, update, highlight, flash, flashItem };
})(typeof self !== "undefined" ? self : this);
