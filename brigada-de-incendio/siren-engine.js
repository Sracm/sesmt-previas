// ============================================================================
// MOTOR DE SIRENE DE BOMBEIRO & ALERTA ESTILO DEFESA CIVIL (WEB AUDIO API)
// 100% offline, sem dependência de arquivos MP3 externos, com suporte a vibração
// ============================================================================

const SirenEngine = (() => {
  let ctx = null;
  let isPlaying = false;
  let masterGain = null;
  let activeNodes = [];
  let loopTimer = null;
  let vibrateTimer = null;
  let currentMode = 'fire'; // 'fire' | 'civil_defense'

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

  function clearAudioNodes() {
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
    if (vibrateTimer) {
      clearInterval(vibrateTimer);
      vibrateTimer = null;
    }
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
    if (masterGain) {
      try { masterGain.disconnect(); } catch {}
      masterGain = null;
    }
  }

  // Ciclo de Sirene de Bombeiro (Wail sweep realista 520Hz -> 1320Hz -> 520Hz)
  function playFireSirenCycle(audioCtx, dest, startTime) {
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, startTime);
    filter.Q.setValueAtTime(2.5, startTime);

    // Subida e descida clássica de sirene de bombeiro (2.6s por ciclo)
    osc1.frequency.setValueAtTime(520, startTime);
    osc1.frequency.exponentialRampToValueAtTime(1320, startTime + 1.25);
    osc1.frequency.exponentialRampToValueAtTime(520, startTime + 2.55);

    osc2.frequency.setValueAtTime(524, startTime);
    osc2.frequency.exponentialRampToValueAtTime(1328, startTime + 1.25);
    osc2.frequency.exponentialRampToValueAtTime(524, startTime + 2.55);

    gain.gain.setValueAtTime(0.01, startTime);
    gain.gain.linearRampToValueAtTime(0.45, startTime + 0.12);
    gain.gain.setValueAtTime(0.45, startTime + 2.42);
    gain.gain.linearRampToValueAtTime(0.01, startTime + 2.58);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + 2.6);
    osc2.stop(startTime + 2.6);

    activeNodes.push(osc1, osc2, filter, gain);
  }

  // Ciclo Defesa Civil (Tom duplo agudo 853Hz + 960Hz pulsado + sirene)
  function playCivilDefenseCycle(audioCtx, dest, startTime) {
    // 2 pulsos duplos estilo WEA / Defesa Civil (0.8s + 0.8s)
    [0, 0.9].forEach(offset => {
      const oA = audioCtx.createOscillator();
      const oB = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      oA.type = 'square';
      oB.type = 'square';
      oA.frequency.setValueAtTime(853, startTime + offset);
      oB.frequency.setValueAtTime(960, startTime + offset);

      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, startTime + offset);

      g.gain.setValueAtTime(0.001, startTime + offset);
      g.gain.linearRampToValueAtTime(0.26, startTime + offset + 0.03);
      g.gain.setValueAtTime(0.26, startTime + offset + 0.65);
      g.gain.linearRampToValueAtTime(0.001, startTime + offset + 0.72);

      oA.connect(lp);
      oB.connect(lp);
      lp.connect(g);
      g.connect(dest);

      oA.start(startTime + offset);
      oB.start(startTime + offset);
      oA.stop(startTime + offset + 0.75);
      oB.stop(startTime + offset + 0.75);
      activeNodes.push(oA, oB, lp, g);
    });

    // Seguido de uma varredura de sirene de bombeiro
    playFireSirenCycle(audioCtx, dest, startTime + 1.8);
  }

  function start(mode = 'fire') {
    const audioCtx = ensureContext();
    stop();
    if (!audioCtx) return false;

    currentMode = mode;
    isPlaying = true;
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.85, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    const runCycle = () => {
      if (!isPlaying || !ctx || !masterGain) return;
      const now = ctx.currentTime + 0.02;
      if (currentMode === 'civil_defense') {
        playCivilDefenseCycle(ctx, masterGain, now);
      } else {
        playFireSirenCycle(ctx, masterGain, now);
      }
    };

    runCycle();
    const intervalMs = currentMode === 'civil_defense' ? 4450 : 2620;
    loopTimer = setInterval(runCycle, intervalMs);

    if (navigator.vibrate) {
      const vib = () => {
        try { navigator.vibrate([450, 180, 450, 180, 700]); } catch {}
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

  function testShort(mode = 'fire', durationMs = 2700) {
    start(mode);
    setTimeout(() => {
      stop();
    }, durationMs);
  }

  function playing() {
    return isPlaying;
  }

  function getMode() {
    return currentMode;
  }

  return { start, stop, testShort, playing, getMode };
})();
