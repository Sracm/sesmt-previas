// ============================================================================
// MOTOR DE SIRENE DO CAMINHÃO DO CORPO DE BOMBEIROS (WEB AUDIO API)
// Acústica realista de corneta/megafone + Bitonal Clássica CBM (Fá-Lá),
// Sirene Mecânica Q2B (rotor grave->agudo) e Buzina Pneumática de Caminhão
// 100% offline, sem dependência de arquivos MP3 externos
// ============================================================================

const SirenEngine = (() => {
  let ctx = null;
  let isPlaying = false;
  let masterGain = null;
  let hornBus = null;
  let activeNodes = [];
  let loopTimer = null;
  let vibrateTimer = null;
  let stopTimeout = null;
  let currentMode = 'cbm_truck'; // 'cbm_truck' | 'q2b_wail' | 'civil_defense'

  function ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // Curva suave de saturação que simula o timbre metálico da corneta de teto do caminhão
  function createHornCurve(amount = 24) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function buildHornBus(audioCtx) {
    const shaper = audioCtx.createWaveShaper();
    shaper.curve = createHornCurve(18);
    shaper.oversample = '2x';

    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(190, audioCtx.currentTime);

    const peak = audioCtx.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.setValueAtTime(1180, audioCtx.currentTime);
    peak.Q.setValueAtTime(1.6, audioCtx.currentTime);
    peak.gain.setValueAtTime(5.5, audioCtx.currentTime);

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, audioCtx.currentTime);

    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-14, audioCtx.currentTime);
    comp.ratio.setValueAtTime(6, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.85, audioCtx.currentTime);

    shaper.connect(hp);
    hp.connect(peak);
    peak.connect(lp);
    lp.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    activeNodes.push(shaper, hp, peak, lp, comp, masterGain);
    return shaper;
  }

  function clearAudioNodes() {
    if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
    if (vibrateTimer) { clearInterval(vibrateTimer); vibrateTimer = null; }
    if (stopTimeout) { clearTimeout(stopTimeout); stopTimeout = null; }
    if (navigator.vibrate) {
      try { navigator.vibrate(0); } catch {}
    }
    activeNodes.forEach(n => {
      try {
        if (typeof n.stop === 'function') n.stop();
        if (typeof n.disconnect === 'function') n.disconnect();
      } catch {}
    });
    activeNodes = [];
    masterGain = null;
    hornBus = null;
  }

  // Buzina Pneumática Pesada de Caminhão do Corpo de Bombeiros (Air Horn "FÓÓÓÓN!")
  function playTruckAirHorn(audioCtx, dest, startTime, duration = 0.58) {
    // Acorde grave de buzina pneumática de caminhão (Bb3 + D4 + F4 + oitava leve)
    const freqs = [233.08, 293.66, 349.23, 466.16];
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.42, startTime + 0.035);
    g.gain.setValueAtTime(0.40, startTime + duration - 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    g.connect(dest);
    activeNodes.push(g);

    freqs.forEach((f, idx) => {
      const osc = audioCtx.createOscillator();
      osc.type = idx < 3 ? 'sawtooth' : 'square';
      // Leve desafinação natural de corneta pneumática
      osc.frequency.setValueAtTime(f * 0.985, startTime);
      osc.frequency.linearRampToValueAtTime(f + (idx % 2 === 0 ? 1.4 : -1.2), startTime + 0.05);
      osc.frequency.setValueAtTime(f, startTime + duration - 0.06);

      const og = audioCtx.createGain();
      og.gain.setValueAtTime(idx === 3 ? 0.14 : 0.28, startTime);
      osc.connect(og);
      og.connect(g);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
      activeNodes.push(osc, og);
    });
  }

  // Sirene Clássica Bitonal de Caminhão dos Bombeiros (Fá-Lá / Hi-Lo "TÁ-TÍ-TÁ-TÍ")
  function playBitonalCBM(audioCtx, dest, startTime, pairs = 3) {
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const g = audioCtx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';

    const stepDur = 0.42; // 0.42s por nota -> ritmo clássico de caminhão ABT dos Bombeiros
    const totalDur = pairs * 2 * stepDur;

    // Frequências oficiais clássicas de viatura de bombeiros (660Hz <-> 880Hz)
    const lowF = 660;
    const highF = 880;

    let t = startTime;
    osc1.frequency.setValueAtTime(highF, t);
    osc2.frequency.setValueAtTime(highF * 1.003, t);

    for (let i = 0; i < pairs * 2; i++) {
      const target = (i % 2 === 0) ? highF : lowF;
      if (i > 0) {
        const prevTarget = (i % 2 === 0) ? lowF : highF;
        // Glide pneumático curto (28ms) entre os dois tons
        osc1.frequency.setValueAtTime(prevTarget, t - 0.028);
        osc1.frequency.linearRampToValueAtTime(target, t);
        osc2.frequency.setValueAtTime(prevTarget * 1.003, t - 0.028);
        osc2.frequency.linearRampToValueAtTime(target * 1.003, t);
      }
      t += stepDur;
    }

    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.32, startTime + 0.04);
    g.gain.setValueAtTime(0.32, startTime + totalDur - 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + totalDur);

    const g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.35, startTime);

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + totalDur + 0.03);
    osc2.stop(startTime + totalDur + 0.03);

    activeNodes.push(osc1, osc2, g, g2);
    return totalDur;
  }

  // Sirene Mecânica Pesada de Caminhão Bombeiros (Federal Q2B — giro grave->agudo)
  function playFireTruckQ2B(audioCtx, dest, startTime) {
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const oscSub = audioCtx.createOscillator();
    const g = audioCtx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    oscSub.type = 'sawtooth';

    // Aceleração pesada do rotor (300Hz -> 1220Hz), pico e desaceleração (1220Hz -> 330Hz)
    osc1.frequency.setValueAtTime(300, startTime);
    osc1.frequency.exponentialRampToValueAtTime(1220, startTime + 1.55);
    osc1.frequency.setValueAtTime(1220, startTime + 1.85);
    osc1.frequency.exponentialRampToValueAtTime(330, startTime + 3.55);

    osc2.frequency.setValueAtTime(600, startTime);
    osc2.frequency.exponentialRampToValueAtTime(2440, startTime + 1.55);
    osc2.frequency.setValueAtTime(2440, startTime + 1.85);
    osc2.frequency.exponentialRampToValueAtTime(660, startTime + 3.55);

    oscSub.frequency.setValueAtTime(150, startTime);
    oscSub.frequency.exponentialRampToValueAtTime(610, startTime + 1.55);
    oscSub.frequency.exponentialRampToValueAtTime(165, startTime + 3.55);

    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.36, startTime + 0.18);
    g.gain.setValueAtTime(0.38, startTime + 1.85);
    g.gain.linearRampToValueAtTime(0.24, startTime + 3.35);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 3.6);

    const gHarm = audioCtx.createGain();
    gHarm.gain.setValueAtTime(0.18, startTime);
    const gSub = audioCtx.createGain();
    gSub.gain.setValueAtTime(0.16, startTime);

    osc1.connect(g);
    osc2.connect(gHarm);
    gHarm.connect(g);
    oscSub.connect(gSub);
    gSub.connect(g);
    g.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    oscSub.start(startTime);
    osc1.stop(startTime + 3.65);
    osc2.stop(startTime + 3.65);
    oscSub.stop(startTime + 3.65);

    activeNodes.push(osc1, osc2, oscSub, g, gHarm, gSub);
    return 3.65;
  }

  // Tom de Atenção Defesa Civil (853Hz + 960Hz)
  function playCivilDefenseBurst(audioCtx, dest, startTime) {
    [0, 0.72].forEach(offset => {
      const oA = audioCtx.createOscillator();
      const oB = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      oA.type = 'square';
      oB.type = 'square';
      oA.frequency.setValueAtTime(853, startTime + offset);
      oB.frequency.setValueAtTime(960, startTime + offset);

      g.gain.setValueAtTime(0.001, startTime + offset);
      g.gain.linearRampToValueAtTime(0.20, startTime + offset + 0.025);
      g.gain.setValueAtTime(0.20, startTime + offset + 0.52);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + offset + 0.58);

      oA.connect(g);
      oB.connect(g);
      g.connect(dest);

      oA.start(startTime + offset);
      oB.start(startTime + offset);
      oA.stop(startTime + offset + 0.6);
      oB.stop(startTime + offset + 0.6);
      activeNodes.push(oA, oB, g);
    });
    return 1.45;
  }

  function start(mode = 'cbm_truck') {
    const audioCtx = ensureContext();
    stop();
    if (!audioCtx) return false;

    // Compatibilidade com chave legada 'fire'
    currentMode = mode === 'fire' ? 'cbm_truck' : mode;
    isPlaying = true;
    hornBus = buildHornBus(audioCtx);

    const runCycle = () => {
      if (!isPlaying || !ctx || !hornBus) return;
      const t0 = ctx.currentTime + 0.02;

      if (currentMode === 'q2b_wail') {
        // Giro mecânico Q2B de caminhão + 2 buzinas pneumáticas
        playFireTruckQ2B(ctx, hornBus, t0);
        playTruckAirHorn(ctx, hornBus, t0 + 3.7, 0.45);
        playTruckAirHorn(ctx, hornBus, t0 + 4.25, 0.62);
      } else if (currentMode === 'civil_defense') {
        // Atenção Defesa Civil + Bitonal Caminhão Bombeiros + Buzina
        const d1 = playCivilDefenseBurst(ctx, hornBus, t0);
        const d2 = playBitonalCBM(ctx, hornBus, t0 + d1 + 0.05, 2);
        playTruckAirHorn(ctx, hornBus, t0 + d1 + d2 + 0.12, 0.6);
      } else {
        // PADRÃO: Caminhão Corpo de Bombeiros (Bitonal Fá-Lá + 2 Buzinas Pneumáticas + Giro Q2B)
        const d1 = playBitonalCBM(ctx, hornBus, t0, 3); // 2.52s
        playTruckAirHorn(ctx, hornBus, t0 + d1 + 0.08, 0.44);
        playTruckAirHorn(ctx, hornBus, t0 + d1 + 0.62, 0.62);
        playFireTruckQ2B(ctx, hornBus, t0 + d1 + 1.35);
      }
    };

    runCycle();
    const intervalMs = currentMode === 'q2b_wail'
      ? 5050
      : currentMode === 'civil_defense'
        ? 4100
        : 7600;
    loopTimer = setInterval(runCycle, intervalMs);

    if (navigator.vibrate) {
      const vib = () => {
        try { navigator.vibrate([450, 150, 450, 150, 750]); } catch {}
      };
      vib();
      vibrateTimer = setInterval(vib, 2600);
    }
    return true;
  }

  function stop() {
    isPlaying = false;
    clearAudioNodes();
  }

  function unlockSilent() {
    const audioCtx = ensureContext();
    if (!audioCtx) return false;
    try {
      const buf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 22050);
      const src = audioCtx.createBufferSource();
      const g = audioCtx.createGain();
      g.gain.value = 0;
      src.buffer = buf;
      src.connect(g);
      g.connect(audioCtx.destination);
      src.start(0);
      return true;
    } catch {
      return false;
    }
  }

  function testShort(mode = 'cbm_truck', durationMs = 4200) {
    const ok = start(mode);
    if (!ok) return false;
    stopTimeout = setTimeout(() => {
      stop();
    }, durationMs);
    return true;
  }

  function playing() {
    return isPlaying;
  }

  function getMode() {
    return currentMode;
  }

  return { start, stop, testShort, unlockSilent, playing, getMode };
})();
