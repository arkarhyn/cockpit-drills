// Cockpit sounds, all generated with Web Audio: no files to load, and they work offline.
// Sound.create(ctx) builds the sounds on any audio context (a live one, or an offline one for checks).
(function (root) {
  "use strict";

  // Loudness of each sound, in one place so it is easy to tune by ear.
  const LEVEL = {
    toggle: 2.4, button: 1.9, select: 0.9, lever: 0.8,
    engine: 0.28, starter: 0.32, catch: 0.7, pump: 0.035,
    horn: 0.17, apDisc: 0.32, chime: 0.24,
    bang: 2.6, cough: 0.9, fire: 0.55
  };
  // The engine's share of its own level: on the ground or just after a power change, and once it has faded back.
  const ENGINE_UP = 1, ENGINE_FAINT = 0.16;

  function create(ctx) {
    const now = () => ctx.currentTime;
    const master = ctx.createGain();
    const limit = ctx.createDynamicsCompressor();  // keeps a bang over the engine from distorting
    limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.15;
    const room = ctx.createGain(); room.gain.value = 0.85;
    master.connect(limit); limit.connect(room); room.connect(ctx.destination);

    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to || master); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const buffer = (sec, fill) => { const b = ctx.createBuffer(1, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate); fill(b.getChannelData(0), ctx.sampleRate); return b; };
    const white = buffer(2, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });

    // ---- one-shot building blocks ----
    function noise(t, dur, type, f, q, vol, to, f2) {
      const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
      const g = gain(0, to), fl = filter(type, f, q, g);
      if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
      fl.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl); s.start(t, Math.random()); s.stop(t + dur + 0.02);
    }
    function tone(t, dur, type, f, vol, to, f2, attack) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      const g = gain(0, to);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + (attack || 0.002));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o.start(t); o.stop(t + dur + 0.02);
    }

    const shots = {
      // rocker switch: a sharp snap with a little body behind it
      toggle(t, out) { noise(t, 0.018, "bandpass", 2600, 0.8, 1, out); tone(t, 0.05, "triangle", 260, 0.55, out, 140); noise(t + 0.012, 0.012, "highpass", 3500, 0.7, 0.35, out); },
      // push button: lighter and higher, press then release
      button(t, out) { noise(t, 0.01, "bandpass", 3800, 1, 0.8, out); tone(t, 0.025, "triangle", 420, 0.3, out, 300); noise(t + 0.07, 0.008, "bandpass", 4600, 1, 0.35, out); },
      // rotary selector: two detents
      select(t, out) { for (const [d, v] of [[0, 0.6], [0.045, 1]]) { noise(t + d, 0.014, "bandpass", 1900, 1.2, v, out); tone(t + d, 0.035, "triangle", 340, 0.4 * v, out, 220); } },
      // push-pull lever: a short slide, then a soft stop
      lever(t, out) { noise(t, 0.13, "bandpass", 900, 0.7, 0.55, out, 1500); tone(t + 0.11, 0.06, "triangle", 360, 0.5, out, 210); noise(t + 0.11, 0.025, "bandpass", 1300, 0.8, 1, out); },
      // the engine firing up
      catch(t, out) { for (const [d, v] of [[0, 0.6], [0.13, 0.8], [0.22, 1], [0.29, 0.7]]) { noise(t + d, 0.11, "bandpass", 950, 0.5, 1.5 * v, out, 420); tone(t + d, 0.1, "sawtooth", 170, 0.35 * v, out, 90); } },
      // autopilot disconnect: a quick two-tone warble
      apDisc(t, out) { for (let k = 0; k < 8; k++) { const f = k % 2 ? 880 : 1175; tone(t + k * 0.14, 0.15, "triangle", f, 0.8, out, 0, 0.008); tone(t + k * 0.14, 0.15, "sine", f * 2, 0.2, out, 0, 0.008); } },
      // warning chime: two falling notes
      chime(t, out) { for (const [d, f] of [[0, 1047], [0.22, 784]]) { tone(t + d, 0.9, "sine", f, 0.8, out, 0, 0.004); tone(t + d, 0.45, "sine", f * 2.01, 0.25, out, 0, 0.004); tone(t + d, 0.2, "sine", f * 3.02, 0.12, out, 0, 0.004); } },
      // something breaks in the engine
      bang(t, out) {
        noise(t, 0.6, "lowpass", 3200, 0.7, 1, out, 300); tone(t, 0.35, "sawtooth", 210, 0.45, out, 60); noise(t, 0.05, "highpass", 1800, 0.7, 0.6, out);
        for (const [d, f, v] of [[0.09, 640, 0.35], [0.17, 910, 0.25], [0.3, 520, 0.2]]) { tone(t + d, 0.12, "square", f, v * 0.4, out, f * 0.9); noise(t + d, 0.05, "bandpass", f * 3, 2, v, out); }
      },
      // fuel starvation: uneven pops as it runs dry
      cough(t, out) { for (const [d, v] of [[0.12, 0.7], [0.42, 1], [0.6, 0.6], [1.0, 0.9], [1.45, 0.5]]) { noise(t + d, 0.14, "bandpass", 1000, 0.5, 1.6 * v, out, 400); tone(t + d, 0.12, "sawtooth", 190, 0.35 * v, out, 80); } }
    };
    function play(name) { shots[name](now() + 0.005, gain(LEVEL[name])); }

    // ---- sounds that hold: each one fades in and out, and stops its nodes when silent ----
    function held(level, fadeIn, fadeOut, make) {
      let cur = null;
      return on => {
        const t = now();
        if (on && !cur) {
          const g = gain(0);
          g.gain.setTargetAtTime(level, t, fadeIn);
          cur = { g, nodes: make(g, t) };
        } else if (!on && cur) {
          const end = t + fadeOut * 6;
          cur.g.gain.cancelScheduledValues(t);
          cur.g.gain.setTargetAtTime(0, t, fadeOut);
          cur.nodes.forEach(n => n.stop(end));
          cur = null;
        }
      };
    }
    const osc = (type, f, to, t) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(t); return o; };
    const loop = (buf, to, t) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(t); return s; };

    // starter motor: "ruh-ruh-ruh", one chug per compression stroke (about 6 a second). Built once as a loop
    // from noise and low thumps; steady buzzing tones here sounded like an insect.
    let crankBuf = null;
    const starter = held(LEVEL.starter, 0.02, 0.04, (g, t) => {
      crankBuf = crankBuf || buffer(1.32, (d, rate) => {
        const n = 8, len = d.length / n;
        let lp = 0, hp = 0, ph = 0;
        for (let i = 0; i < d.length; i++) {
          const k = Math.floor(i / len), x = (i % len) / len;
          const push = Math.pow(Math.sin(Math.PI * Math.pow(x, 0.7)), 2);  // swells into each stroke, then lets go
          const v = [1, 0.86, 0.95, 0.8, 0.98, 0.88, 0.93, 0.82][k];
          const w = Math.random() * 2 - 1;
          lp += 0.13 * (w - lp); hp += 0.02 * (lp - hp);
          ph += 2 * Math.PI * (150 - 45 * push) / rate;  // the motor slows as it pushes against compression
          const motor = Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph) + 0.2 * Math.sin(5 * ph);
          d[i] = v * (0.12 + 0.88 * push) * ((lp - hp) * 1.9 + motor * 0.16);
        }
      });
      return [loop(crankBuf, filter("lowpass", 1800, 0.5, g), t)];
    });
    // reed stall horn: nasal, slightly unsteady
    const horn = held(LEVEL.horn, 0.06, 0.05, (g, t) => {
      const tone1 = filter("bandpass", 1250, 0.9, g);
      const a = osc("sawtooth", 415, tone1, t), b = osc("sawtooth", 419, tone1, t);
      const lfo = ctx.createOscillator(), d = ctx.createGain(); lfo.frequency.value = 7; d.gain.value = 5; lfo.connect(d); d.connect(a.frequency); lfo.start(t);
      return [a, b, lfo];
    });
    const pump = held(LEVEL.pump, 0.15, 0.1, (g, t) => {
      const soft = filter("lowpass", 1600, 0.7, g);
      return [osc("sawtooth", 312, soft, t), osc("triangle", 628, soft, t), osc("sawtooth", 316, gain(0.6, soft), t)];
    });
    // fire: a low roar with random crackles, built once as a loop
    let fireBuf = null;
    const fire = held(LEVEL.fire, 0.4, 0.3, (g, t) => {
      fireBuf = fireBuf || buffer(4, (d, rate) => {
        for (let k = 0; k < 110; k++) {
          const at = Math.floor(Math.random() * (d.length - rate * 0.05)), v = 0.25 + Math.random() ** 3 * 0.75, len = rate * (0.002 + Math.random() * 0.012);
          for (let i = 0; i < len * 4; i++) d[at + i] += (Math.random() * 2 - 1) * v * Math.exp(-i / len);
        }
      });
      return [loop(fireBuf, filter("highpass", 700, 0.7, gain(0.9, g)), t), loop(white, filter("lowpass", 420, 0.6, gain(0.5, g)), t)];
    });

    // ---- engine ----
    // A four-cylinder fires twice per turn: 23 Hz at idle, 83 Hz at 2500 RPM. Laptop speakers cannot play that,
    // so the tone is built from many harmonics and the ear fills in the low note.
    const engOut = gain(0), engMix = gain(0, engOut), engTone = filter("lowpass", 700, 0.8, engMix);
    let engNodes = null, rpmNow = 0;
    const H = 48, re = new Float32Array(H + 1), im = new Float32Array(H + 1);
    for (let k = 1; k <= H; k++) im[k] = (k % 2 ? 0.22 : 1) / Math.pow(k / 2, 0.55) * (k === 2 ? 0.7 : 1);  // even = firing, odd = uneven cylinders
    const wave = ctx.createPeriodicWave(re, im);
    const hz = rpm => Math.max(4, rpm / 60);
    function engineStart(t) {
      const a = ctx.createOscillator(), b = ctx.createOscillator();
      a.setPeriodicWave(wave); b.setPeriodicWave(wave); b.detune.value = 9;
      const ga = gain(0.8, engTone), gb = gain(0.35, engTone);
      a.connect(ga); b.connect(gb);
      // exhaust and propeller: noise that pulses with each firing
      const pulse = gain(0.3, engMix), air = filter("bandpass", 480, 0.5, pulse);
      const beat = ctx.createOscillator(), depth = ctx.createGain(); depth.gain.value = 0.25; beat.connect(depth); depth.connect(pulse.gain);
      const n = loop(white, air, t);
      for (const o of [a, b, beat]) o.start(t);
      engNodes = { a, b, beat, n, air };
      engMix.gain.cancelScheduledValues(t);
      engMix.gain.setValueAtTime(0, t);
      engMix.gain.linearRampToValueAtTime(1, t + 0.25);
    }
    function engineStop(after) {
      if (!engNodes) return;
      for (const k of ["a", "b", "beat", "n"]) engNodes[k].stop(now() + after);
      engNodes = null;
    }
    // Called often: rpm follows the gauge; level is ENGINE_UP or ENGINE_FAINT.
    function engine(rpm, level, glide) {
      const t = now();
      if (!engNodes) { engineStart(t); rpmNow = 0; }
      const k = rpmNow ? 0.08 : 0.001, n = engNodes;
      rpmNow = rpm;
      n.a.frequency.setTargetAtTime(hz(rpm), t, k);
      n.b.frequency.setTargetAtTime(hz(rpm), t, k);
      n.beat.frequency.setTargetAtTime(hz(rpm) * 2, t, k);
      n.air.frequency.setTargetAtTime(300 + rpm * 0.25, t, k);
      engTone.frequency.setTargetAtTime(650 + rpm * 0.4, t, k);
      // a little louder with power; level changes fade over about a second
      engOut.gain.setTargetAtTime(LEVEL.engine * level * (0.55 + 0.45 * Math.min(1, rpm / 2500)), t, glide == null ? 0.35 : glide);
    }
    // how: "stop" (shutdown), "bang" (mechanical failure) or "cough" (out of fuel)
    function engineQuit(how) {
      if (!engNodes) return;
      const t = now(), g = engMix.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      if (how === "cough") {
        play("cough");
        engOut.gain.cancelScheduledValues(t);
        engOut.gain.setTargetAtTime(LEVEL.engine, t, 0.05);  // heard even when the engine had faded back
        for (const [d, v] of [[0.1, 0.15], [0.3, 0.9], [0.5, 0.1], [0.8, 0.7], [0.95, 0.05], [1.2, 0.4], [1.5, 0]]) g.linearRampToValueAtTime(v, t + d);
        engineStop(1.6);
      } else {
        if (how === "bang") play("bang");
        g.linearRampToValueAtTime(0, t + (how === "bang" ? 0.08 : 0.6));
        engineStop(how === "bang" ? 0.1 : 0.65);
      }
    }

    function silence() { starter(false); horn(false); pump(false); fire(false); if (engNodes) engineQuit("stop"); }
    return { play, starter, horn, pump, fire, engine, engineQuit, silence, master, names: Object.keys(shots) };
  }

  // ---- what should be heard, from the panel's state ----
  // Pure logic, so Node can test it. Feed it each new state; it answers with the sounds that hold right now
  // and the ones to play once.
  const UP_FOR = 4;       // seconds the engine stays up after a power change in the air
  const CHIME_GAP = 3;    // an engine failure lights two warnings together: one chime is enough
  const QUIT = { mech: "bang", fuel: "cough" };
  function tracker(Sim) {
    let last = null, upUntil = 0, chimed = -Infinity;
    const warnings = s => Sim.annunciations(s).filter(a => a.level === "warn" && a.text !== "STALL").map(a => a.text);
    return s => {
      const c = s.c, on = s.eng.running, air = s.fl.air, now = { on, air, throttle: c.throttle, mixture: c.mixture, disc: s.flags.apDisc, warn: warnings(s) };
      const was = last || { ...now, air: false };
      last = now;
      const shots = [];
      if (air && (!was.air || was.throttle !== now.throttle || was.mixture !== now.mixture || !was.on)) upUntil = s.t + UP_FOR;
      if (on && !was.on) shots.push("catch");
      if (now.disc != null && now.disc !== was.disc) shots.push("apDisc");
      if (air && was.air && s.t - chimed >= CHIME_GAP && now.warn.some(w => !was.warn.includes(w))) { shots.push("chime"); chimed = s.t; }
      const powered = c.battery === "on";
      return {
        shots,
        quit: was.on && !on ? QUIT[s.fail.engFail] || "stop" : null,
        engine: on ? { rpm: s.eng.rpm, level: !air || s.t < upUntil ? ENGINE_UP : ENGINE_FAINT } : null,
        starter: powered && c.magnetos === "start" && !on,
        pump: powered && c.fuelPump === "on",
        horn: air && s.fl.ias < 50,  // the real horn is a reed in the wing: it works with the power off
        fire: s.fail.engFire === "burning"
      };
    };
  }

  // ---- the page's sound: one audio context, a mute switch, and the tracker for the current run ----
  function player(Sim, muted) {
    const AC = root.AudioContext || root.webkitAudioContext;
    let ctx = null, snd = null, track = null, away = false, eng = null;
    const live = () => snd && !muted && !away && ctx.state === "running";
    const hush = () => { eng = null; if (snd) snd.silence(); };
    return {
      // Browsers allow sound only after a tap or a key, so this runs on every one until it works.
      unlock() {
        if (!AC || muted || away) return;
        try {
          if (!ctx) { ctx = new AC(); snd = create(ctx); }
          if (ctx.state !== "running") ctx.resume().catch(() => {});
        } catch { ctx = snd = null; }
      },
      start() { hush(); track = tracker(Sim); },
      stop() { hush(); track = null; },
      click(kind) { if (snd && !muted && !away) snd.play(kind); },
      frame(s) {
        if (!track || away) return;
        const w = track(s);
        if (!live()) return;
        if (w.quit && eng) snd.engineQuit(w.quit);
        for (const k of ["starter", "pump", "horn", "fire"]) snd[k](w[k]);
        w.shots.forEach(n => snd.play(n));
        if (!w.engine) eng = null;
        else if (!eng || Math.abs(eng.rpm - w.engine.rpm) > 1 || eng.level !== w.engine.level) { eng = w.engine; snd.engine(eng.rpm, eng.level); }
      },
      setMuted(m) { muted = m; if (m) hush(); else this.unlock(); },
      setAway(a) {
        away = a;
        if (!ctx) return;
        if (!a) return this.unlock();
        hush();
        setTimeout(() => { if (away) ctx.suspend().then(() => this.unlock()); }, 800);  // after the fade; unlock does nothing while still away
      },
      get audible() { return !!AC && !muted; }
    };
  }

  const api = { create, tracker, player, LEVEL, ENGINE_UP, ENGINE_FAINT };
  if (typeof module === "object" && module.exports) module.exports = api; else root.Sound = api;
})(typeof self !== "undefined" ? self : this);
