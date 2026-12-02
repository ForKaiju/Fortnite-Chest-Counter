/* Chest break detection — the audio path.
 *
 * Why audio: the chest prompt ("Search Chest") is only drawn while the chest is
 * in interact range, so a chest you shoot from three metres away never puts any
 * text on the screen for OCR to read. The chest still plays its open jingle
 * when it breaks, and that jingle is the one signal that is identical whether
 * you tapped E or put two rounds in it.
 *
 * How: capture the machine's own playback device through Chromium's desktop
 * loopback (the same mechanism OBS and Discord use for "capture desktop
 * audio"), keep a rolling ~4 s spectral envelope, and slide the envelope of the
 * bundled chest-open sound across it. A normalised cross-correlation peak is
 * the hit. Two bands are correlated separately — the low body of the jingle and
 * its bright metallic top — because gunfire has a bright top too but a very
 * different envelope shape.
 *
 * Nothing here reads the game's memory, injects into it, or sends it input. It
 * is a microphone pointed at the speakers.
 *
 * Public API (window.ChestAudio):
 *   start()              open the loopback and the matcher
 *   stop()               tear both down
 *   setEnabled(boolean)  cheap pause: keeps the stream, stops scoring
 *   setSensitivity(0..1) correlation threshold, higher = stricter
 *   setForeground(bool)  only score while Fortnite has focus
 *   markSelfPlay(ms)     our own count-sound playback must not re-trigger us
 *   test()               play the jingle and report the peak score observed
 *   status()             { running, score, level, hits, error, reason }
 *   on(kind, fn)         kind: 'hit' | 'level' | 'state'
 */
(function () {
  'use strict';

  const FRAME_MS = 10;           // envelope resolution → 100 frames per second
  const HISTORY_FRAMES = 400;    // 4 s of rolling envelope
  const SCAN_EVERY_FRAMES = 10;  // score 10× per second
  const REFRACTORY_MS = 1200;    // one chest cannot fire twice inside this
  const MAX_TEMPLATE_FRAMES = 160; // 1.6 s cap on the reference sound
  const EPS = 1e-9;

  let ctx = null;
  let stream = null;
  let source = null;
  let processor = null;
  let sink = null;

  let running = false;
  let enabled = true;
  let foreground = true;
  let sensitivity = 0.80;

  let sampleRate = 48000;
  let frameLen = 480;
  let pending = new Float32Array(0);

  let loRing = null;             // low band envelope
  let hiRing = null;             // bright band envelope
  let ringCount = 0;             // frames filled so far (saturates at HISTORY_FRAMES)
  let sinceScan = 0;

  let tplLo = null;
  let tplHi = null;
  let tplReady = false;
  let tplPromise = null;

  let score = 0;
  let level = 0;
  let hits = 0;
  let error = null;
  let reason = null;
  let refractoryUntil = 0;
  let selfPlayUntil = 0;
  let forcedOpen = false;        // test mode: ignore the foreground/self-play gates

  const handlers = { hit: [], level: [], state: [] };
  const emit = (kind, payload) => {
    for (const fn of handlers[kind]) {
      try { fn(payload); } catch (e) { /* a UI listener must never break detection */ }
    }
  };

  // ── envelope features ───────────────────────────────────────────────────
  // Two series per frame, both level-independent after we log-compress them:
  //   lo = 4-tap moving average (keeps the chest's wooden body)
  //   hi = first difference      (keeps the metallic shimmer)
  // Cross-correlating on shape means the match survives any volume setting.
  function frameFeatures(samples, from, len, out) {
    let acc = 0;
    let prevSmooth = 0;
    let sumLo = 0;
    let sumHi = 0;
    for (let i = 0; i < len; i++) {
      const s = samples[from + i] || 0;
      acc += s;
      if (i >= 4) acc -= (samples[from + i - 4] || 0);
      const smooth = acc / 4;
      const diff = s - prevSmooth;
      prevSmooth = smooth;
      sumLo += smooth * smooth;
      sumHi += diff * diff;
    }
    const lo = Math.sqrt(sumLo / len);
    const hi = Math.sqrt(sumHi / len);
    out.lo = Math.log10(1 + 30 * lo);
    out.hi = Math.log10(1 + 30 * hi);
    return out;
  }

  function pushFeatures(f) {
    loRing.copyWithin(0, 1);
    hiRing.copyWithin(0, 1);
    loRing[HISTORY_FRAMES - 1] = f.lo;
    hiRing[HISTORY_FRAMES - 1] = f.hi;
    if (ringCount < HISTORY_FRAMES) ringCount++;
  }

  function feed(samples) {
    // append then consume whole frames; pending stays under one frame long
    const joined = new Float32Array(pending.length + samples.length);
    joined.set(pending, 0);
    joined.set(samples, pending.length);
    let off = 0;
    const feat = { lo: 0, hi: 0 };
    while (joined.length - off >= frameLen) {
      frameFeatures(joined, off, frameLen, feat);
      pushFeatures(feat);
      off += frameLen;
      sinceScan++;
    }
    pending = joined.subarray(off);
  }

  // ── template ────────────────────────────────────────────────────────────
  function buildTemplate(buffer) {
    const ch0 = buffer.getChannelData(0);
    const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
    const n = ch0.length;
    const mono = new Float32Array(n);
    for (let i = 0; i < n; i++) mono[i] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];

    const count = Math.floor(n / frameLen);
    if (count < 8) throw new Error('template too short');
    const lo = new Float32Array(count);
    const hi = new Float32Array(count);
    const feat = { lo: 0, hi: 0 };
    for (let f = 0; f < count; f++) {
      frameFeatures(mono, f * frameLen, frameLen, feat);
      lo[f] = feat.lo;
      hi[f] = feat.hi;
    }
    // trim the tail silence so the correlation is anchored on the jingle itself
    let end = count;
    const head = Math.max(lo[0], hi[0]) * 0.6;
    while (end > 8) {
      const m = (lo[end - 1] + hi[end - 1]) * 0.5;
      if (m > head * 0.7) break;
      end--;
    }
    const len = Math.min(end, MAX_TEMPLATE_FRAMES, HISTORY_FRAMES - 8);
    tplLo = lo.slice(0, len);
    tplHi = hi.slice(0, len);
    tplReady = len >= 8;
  }

  async function ensureTemplate() {
    if (tplReady) return true;
    if (tplPromise) return tplPromise;
    tplPromise = (async () => {
      const res = await fetch('/assets/chest-open.mp3', { cache: 'force-cache' });
      if (!res.ok) throw new Error('chest-open.mp3 unavailable');
      const bytes = await res.arrayBuffer();
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      buildTemplate(buffer);
      return tplReady;
    })().catch((e) => {
      tplPromise = null;
      throw e;
    });
    return tplPromise;
  }

  // ── correlation ─────────────────────────────────────────────────────────
  // Pearson r between the ring at `off` and the template, over `len` frames.
  function pearson(ring, off, tpl, len) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[off + i];
      const b = tpl[i];
      sa += a; sb += b;
      saa += a * a; sbb += b * b;
      sab += a * b;
    }
    const denom = Math.sqrt((len * saa - sa * sa) * (len * sbb - sb * sb));
    if (!isFinite(denom) || denom < EPS) return 0;
    return (len * sab - sa * sb) / denom;
  }

  function scan() {
    if (!tplReady || ringCount < tplLo.length + 4) return;
    const len = tplLo.length;
    const last = ringCount - len;             // newest possible alignment
    if (last < 0) return;
    // walk backwards from the newest alignment: the freshest peak wins ties
    let best = -1;
    let bestRlo = 0;
    let bestRhi = 0;
    let bestOff = 0;
    for (let off = last; off >= 0; off -= 2) {
      const rlo = pearson(loRing, off, tplLo, len);
      const rhi = pearson(hiRing, off, tplHi, len);
      const s = 0.5 * (rlo + rhi);
      if (s > best) { best = s; bestRlo = rlo; bestRhi = rhi; bestOff = off; }
      if (best > 0.92) break;                 // already a confident hit
    }
    if (best < 0) return;

    // a hit needs both bands to line up: a bright impulse alone (gunshot,
    // glass, an emote) correlates the top band and not the body
    const hit = best >= sensitivity && bestRhi >= 0.55 && bestRlo >= 0.45;
    score = Math.max(0, best);
    emit('level', { score: score, level: level });

    if (hit) {
      const now = Date.now();
      const recentFrames = ringCount - bestOff <= HISTORY_FRAMES;
      if (!recentFrames) return;
      if (!forcedOpen) {
        if (!enabled || !foreground) return;
        if (now < refractoryUntil || now < selfPlayUntil) return;
      }
      refractoryUntil = now + REFRACTORY_MS;
      hits++;
      emit('hit', { score: score, rLo: bestRlo, rHi: bestRhi, at: now });
    }
  }

  // ── capture ─────────────────────────────────────────────────────────────
  // Electron 30 answers getDisplayMedia() with { audio: 'loopback' }, which is
  // the clean path: no picker, no video, just the playback mix. Older builds
  // and plain browsers only understand the legacy chromeMediaSource constraint,
  // so both are tried in order.
  async function openStream() {
    const attempts = [
      () => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }),
      () => navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'desktop' } } }),
      () => navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { chromeMediaSource: 'desktop' } },
        video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 2, maxHeight: 2, maxFrameRate: 1 } },
      }),
    ];
    let lastErr = null;
    for (const attempt of attempts) {
      try {
        const s = await attempt();
        // some builds refuse an audio-only desktop request and hand back a
        // video track as well — drop it, we only want the playback mix
        for (const t of s.getVideoTracks()) { try { t.stop(); } catch (e) {} }
        if (!s.getAudioTracks().length) {
          try { s.getTracks().forEach((t) => t.stop()); } catch (e) {}
          continue;
        }
        return s;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('no desktop audio source');
  }

  function attach(s) {
    source = ctx.createMediaStreamSource(s);
    processor = ctx.createScriptProcessor(1024, 1, 1);
    processor.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      try { feed(ch); } catch (e) { /* a dropout must never kill the graph */ }
    };
    // A ScriptProcessor is only pumped while it has a sink, but connecting it
    // straight to the destination would play the captured mix back into the
    // speakers and feed the loop. A zero-gain sink keeps it running silently.
    sink = ctx.createGain();
    sink.gain.value = 0;
    source.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);
  }

  async function start(opts) {
    if (running) return status();
    error = null;
    reason = null;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
      sampleRate = ctx.sampleRate || 48000;
      frameLen = Math.max(1, Math.round(sampleRate * FRAME_MS / 1000));
      pending = new Float32Array(0);
      loRing = new Float32Array(HISTORY_FRAMES);
      hiRing = new Float32Array(HISTORY_FRAMES);
      ringCount = 0;
      sinceScan = 0;

      stream = await openStream();
      attach(stream);
      await ensureTemplate();
      running = true;
      reason = 'listening';
      emit('state', status());
      return status();
    } catch (e) {
      error = e && e.message ? e.message : String(e);
      reason = /permission|denied/i.test(error) ? 'denied' : 'unavailable';
      await stop();
      emit('state', status());
      return status();
    }
  }

  async function stop() {
    running = false;
    try { if (processor) { processor.onaudioprocess = null; processor.disconnect(); } } catch (e) {}
    try { if (source) source.disconnect(); } catch (e) {}
    try { if (sink) sink.disconnect(); } catch (e) {}
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { if (ctx) await ctx.close(); } catch (e) {}
    processor = null; source = null; stream = null; sink = null; ctx = null;
    emit('state', status());
  }

  // ── public ──────────────────────────────────────────────────────────────
  function status() {
    return {
      running: running,
      enabled: enabled,
      foreground: foreground,
      score: Math.round(score * 1000) / 1000,
      level: level,
      hits: hits,
      sensitivity: sensitivity,
      templateFrames: tplReady ? tplLo.length : 0,
      error: error,
      reason: running ? reason : (error || reason || 'stopped'),
    };
  }

  function tickScan() {
    if (!running || !enabled) return;
    if (sinceScan < SCAN_EVERY_FRAMES) return;
    sinceScan = 0;
    if (!foreground && !forcedOpen) { score = Math.max(0, score * 0.9); emit('level', { score: score, level: level }); return; }
    try { scan(); } catch (e) { /* never let a numeric hiccup stop the loop */ }
  }
  setInterval(tickScan, 20);

  // A chest heard while Fortnite is not focused is almost certainly a stream,
  // a video or another game — gate on the foreground app the hook reports.
  function setForeground(isFortnite) {
    foreground = !!isFortnite;
  }

  async function test() {
    // Play the real jingle through the speakers and watch our own loopback for
    // it. This proves the whole chain — device, capture, matcher — on this PC.
    if (!running) {
      await start();
      if (!running) return { ok: false, error: error || 'audio capture unavailable', score: 0 };
    }
    forcedOpen = true;
    score = 0;
    const before = hits;
    try {
      const a = new Audio('/assets/chest-open.mp3');
      a.volume = 1;
      await a.play().catch(() => {});
      const peak = await new Promise((resolve) => {
        let best = 0;
        const t0 = Date.now();
        const timer = setInterval(() => {
          best = Math.max(best, score);
          if (Date.now() - t0 > 2600) { clearInterval(timer); resolve(best); }
        }, 50);
      });
      return { ok: peak >= Math.max(0.5, sensitivity - 0.15), score: Math.round(peak * 1000) / 1000, hits: hits - before };
    } finally {
      forcedOpen = false;
      setTimeout(() => { score = 0; }, 300);
    }
  }

  window.ChestAudio = {
    start: start,
    stop: stop,
    test: test,
    status: status,
    setEnabled: (v) => { enabled = !!v; emit('state', status()); },
    setSensitivity: (v) => { sensitivity = Math.min(0.99, Math.max(0.3, Number(v) || 0.8)); },
    setForeground: setForeground,
    markSelfPlay: (ms) => { selfPlayUntil = Date.now() + (Number(ms) || 0); },
    on: (kind, fn) => { if (handlers[kind]) handlers[kind].push(fn); },
  };
})();
