// ==========================================================================
// Motor de Audio Dinámico y TTS Híbrido — Devocionario Pasionista
// - Usa clips neuronales MP3 pregenerados cuando la devoción los incluye (100% offline)
// - Usa la voz del dispositivo (Web Speech API) en el resto de devociones
// - Sincroniza resaltado visual, desplazamiento suave, campanilla y cuentas del rosario
// ==========================================================================

import {
  hasNativeAudioPlayer,
  onNativeAudioState,
  nativeAudioPlayQueue,
  nativeAudioToggle,
  nativeAudioNext,
  nativeAudioPrev,
  nativeAudioStop,
  nativeAudioSetOptions,
  nativeAudioGetState,
} from './native-bridge.js';

export const COMMON_PRAYER_TEXT = {
  gloria:
    'Gloria al Padre, y al Hijo, y al Espíritu Santo. Como era en el principio, ahora y siempre, por los siglos de los siglos. Amén.',
  avemaria:
    'Dios te salve, María, llena eres de gracia; el Señor es contigo. Bendita tú eres entre todas las mujeres, y bendito es el fruto de tu vientre, Jesús. Santa María, Madre de Dios, ruega por nosotros, pecadores, ahora y en la hora de nuestra muerte. Amén.',
  padrenuestro:
    'Padre nuestro, que estás en el cielo, santificado sea tu Nombre; venga a nosotros tu reino; hágase tu voluntad en la tierra como en el cielo. Danos hoy nuestro pan de cada día; perdona nuestras ofensas, como también nosotros perdonamos a los que nos ofenden; no nos dejes caer en la tentación, y líbranos del mal. Amén.',
  jaculatoria:
    'Que la Pasión de Jesucristo esté siempre grabada en nuestros corazones. Amén.',
};

const AUDIO_STORAGE = {
  rate: 'dp_audio_rate',
  chime: 'dp_audio_chime',
  lock: 'dp_audio_lock',
  ambient: 'dp_audio_ambient', // 'none' | 'capilla' | 'lluvia' | 'vigilia'
};

const SPEED_OPTIONS = [0.85, 1.0, 1.15];

// ---------------- Campanilla y atmósferas contemplativas (Web Audio API, 0 KB) ----------------

let sharedAudioCtx = null;

function getAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playSoftChime() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.085, now + 0.03);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
    master.connect(ctx.destination);

    // Dos armónicos suaves de campana de monasterio
    [528, 1056].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(i === 0 ? 1 : 0.3, now);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 1.9);
    });
  } catch {
    // Ignorar si el dispositivo bloquea Web Audio
  }
}

function createPinkNoiseBuffer(ctx, seconds = 4) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  // Filtro de ruido rosa (Paul Kellet) + fundido en bordes para bucle sin saltos
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
    b6 = white * 0.115926;
  }
  // Crossfade sutil en los extremos para bucle completamente imperceptible
  const fade = Math.min(2048, Math.floor(length * 0.05));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = out[i] * k + out[length - fade + i] * (1 - k);
  }
  return buffer;
}

const ambientSynth = {
  nodes: [],
  masterGain: null,
  currentMode: 'none',
  previewTimer: null,
};

function stopAmbient({ fadeSec = 0.6 } = {}) {
  if (ambientSynth.previewTimer) {
    clearTimeout(ambientSynth.previewTimer);
    ambientSynth.previewTimer = null;
  }
  const oldNodes = ambientSynth.nodes;
  const oldGain = ambientSynth.masterGain;
  ambientSynth.nodes = [];
  ambientSynth.masterGain = null;
  ambientSynth.currentMode = 'none';

  if (!oldGain) return;
  try {
    const ctx = getAudioCtx();
    const now = ctx ? ctx.currentTime : 0;
    oldGain.gain.cancelScheduledValues(now);
    oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
    oldGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    setTimeout(() => {
      oldNodes.forEach((n) => {
        try {
          if (typeof n.stop === 'function') n.stop();
          n.disconnect?.();
        } catch {
          // ignorar
        }
      });
      try { oldGain.disconnect(); } catch {}
    }, Math.round((fadeSec + 0.12) * 1000));
  } catch {
    // ignorar
  }
}

function startAmbient(mode, { previewMs = 0 } = {}) {
  if (!mode || mode === 'none') {
    stopAmbient({ fadeSec: 0.45 });
    return;
  }
  if (ambientSynth.currentMode === mode && !previewMs && ambientSynth.masterGain) {
    return;
  }
  stopAmbient({ fadeSec: 0.35 });

  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.connect(ctx.destination);

    const nodes = [];

    if (mode === 'capilla') {
      // Acorde modal pasionista abierto en Re menor (órgano lejano cálido)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, now);
      lp.Q.setValueAtTime(0.7, now);
      lp.connect(master);
      nodes.push(lp);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.08, now);
      lfoGain.gain.setValueAtTime(75, now);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(now);
      nodes.push(lfo, lfoGain);

      const voices = [
        { freq: 146.83, type: 'sine', vol: 0.44 },      // D3
        { freq: 147.2,  type: 'triangle', vol: 0.14 },  // D3 ligero batimiento cálido
        { freq: 174.61, type: 'sine', vol: 0.16 },      // F3 (suave modo menor)
        { freq: 220.0,  type: 'sine', vol: 0.30 },      // A3 (quinta abierta)
        { freq: 293.66, type: 'sine', vol: 0.11 },      // D4 (octava serena)
      ];
      voices.forEach((v) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = v.type;
        osc.frequency.setValueAtTime(v.freq, now);
        g.gain.setValueAtTime(v.vol, now);
        osc.connect(g);
        g.connect(lp);
        osc.start(now);
        nodes.push(osc, g);
      });

      master.gain.linearRampToValueAtTime(0.073, now + 1.4);
    } else if (mode === 'lluvia') {
      // Ruido rosa cálido filtrado como lluvia fina constante
      const src = ctx.createBufferSource();
      src.buffer = createPinkNoiseBuffer(ctx, 4.5);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(160, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(980, now);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(0.11, now);
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(now);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(master);
      src.start(now);
      nodes.push(src, hp, lp, lfo, lfoGain);

      master.gain.linearRampToValueAtTime(0.095, now + 1.2);
    } else if (mode === 'vigilia') {
      // Brisa nocturna profunda + murmullo armónico grave casi imperceptible
      const src = ctx.createBufferSource();
      src.buffer = createPinkNoiseBuffer(ctx, 5);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(55, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(270, now);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(0.06, now);
      lfoGain.gain.setValueAtTime(85, now);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(now);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(master);
      src.start(now);

      const hum = ctx.createOscillator();
      const humGain = ctx.createGain();
      hum.type = 'sine';
      hum.frequency.setValueAtTime(110, now); // A2 muy suave
      humGain.gain.setValueAtTime(0.14, now);
      hum.connect(humGain);
      humGain.connect(master);
      hum.start(now);

      nodes.push(src, hp, lp, lfo, lfoGain, hum, humGain);
      master.gain.linearRampToValueAtTime(0.127, now + 1.4);
    }

    ambientSynth.nodes = nodes;
    ambientSynth.masterGain = master;
    ambientSynth.currentMode = mode;

    if (previewMs > 0) {
      ambientSynth.previewTimer = setTimeout(() => {
        stopAmbient({ fadeSec: 0.7 });
      }, previewMs);
    }
  } catch {
    // Ignorar si el navegador bloquea Web Audio
  }
}

// ---------------- Selección de mejor voz española del dispositivo ----------------

let cachedVoices = [];

function refreshVoices() {
  if (!('speechSynthesis' in window)) return;
  const list = window.speechSynthesis.getVoices();
  if (list && list.length) cachedVoices = list;
}

if ('speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

function pickSpanishVoice() {
  refreshVoices();
  const esVoices = cachedVoices.filter((v) => /^es([-_]|$)/i.test(v.lang));
  if (!esVoices.length) return null;

  // Prioridad: español latinoamericano (MX, CO, DO, 419, US) y timbre masculino/natural si existe
  const score = (v) => {
    let s = 0;
    const lang = (v.lang || '').toLowerCase();
    const name = (v.name || '').toLowerCase();
    if (lang.includes('mx')) s += 40;
    else if (lang.includes('co') || lang.includes('do') || lang.includes('419') || lang.includes('us')) s += 30;
    else if (lang.startsWith('es')) s += 15;
    if (/jorge|gonzalo|emilio|alonso|diego|carlos|juan|pablo|tomas|male|hombre|raul/i.test(name)) s += 25;
    if (/neural|natural|google|enhanced|premium/i.test(name)) s += 20;
    if (v.localService) s += 8;
    return s;
  };

  return esVoices.slice().sort((a, b) => score(b) - score(a))[0];
}

function splitIntoChunks(text, maxLen = 190) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.match(/[^.!?;:]+[.!?;:]*/g) || [clean];
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    const part = s.trim();
    if (!part) continue;
    if ((buf + ' ' + part).trim().length <= maxLen) {
      buf = (buf + ' ' + part).trim();
    } else {
      if (buf) chunks.push(buf);
      buf = part;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

// ---------------- Constructor de guiones por tipo de devoción ----------------

export function hasRecordedAudio(data, varianteId) {
  return (
    (data?.id === 'cinco-llagas' && varianteId === 'tradicional') ||
    (data?.id === 'siete-dolores' && varianteId === 'biblica') ||
    (data?.id === 'grados-pasion' && varianteId === 'tradicional') ||
    data?.id === 'viacrucis' ||
    data?.id === 'siete-palabras' ||
    data?.id === 'reloj-pasion' ||
    data?.id === 'soneto-no-me-mueve' ||
    data?.id === 'letanias-dolorosa' ||
    data?.id === 'letanias-pasion' ||
    data?.tipo === 'diario'
  );
}

export function buildDevotionScript(data, ctx = {}) {
  const steps = [];
  if (!data) return steps;

  if (data.tipo === 'corona') {
    const variante =
      data.variantes.find((v) => v.id === ctx.varianteId) || data.variantes[0];
    const recorded = hasRecordedAudio(data, variante.id);
    const audioDir = data.id === 'siete-dolores' ? 'siete-dolores' : 'cinco-llagas';
    const mysteryPrefix = data.id === 'siete-dolores' ? 'dolor' : 'llaga';
    const estrofaFile = data.id === 'siete-dolores' ? 'jaculatoria.ogg' : 'estrofa.ogg';
    const estrofaTexto = variante.estrofa
      ? variante.estrofa.versos.join(' ')
      : '¡Oh María, Madre de los Dolores, ruega por nosotros!';

    // 1. Inicio
    const inicioSpoken = variante.inicio
      .filter((l) => l.rol !== 'Rubrica')
      .map((l) => l.texto)
      .join(' ');
    steps.push({
      label: 'Inicio de la Corona',
      text: `${data.titulo}. ${inicioSpoken}`,
      audioSrc: recorded ? `./audio/${audioDir}/inicio.ogg` : null,
      targetSelector: '#corona-inicio',
      pauseMs: 500,
    });

    if (variante.inicio.some((l) => /gloria/i.test(l.texto))) {
      steps.push({
        label: 'Inicio · Gloria al Padre',
        text: COMMON_PRAYER_TEXT.gloria,
        audioSrc: recorded ? './audio/comunes/gloria.ogg' : null,
        targetSelector: '#corona-inicio',
        pauseMs: variante.estrofa ? 450 : 850,
        chimeAfter: !variante.estrofa,
      });
    }

    if (variante.estrofa) {
      steps.push({
        label: 'Inicio · Estrofa',
        text: estrofaTexto,
        audioSrc: recorded ? `./audio/${audioDir}/${estrofaFile}` : null,
        targetSelector: '#corona-inicio',
        pauseMs: 850,
        chimeAfter: true,
      });
    }

    // 2. Misterios + cuentas
    variante.misterios.forEach((m, mIdx) => {
      let bodyText = '';
      if (m.lectura) bodyText += `${m.lectura} `;
      if (m.dias && ctx.diaActivo) {
        bodyText += `${m.base} ${m.dias[ctx.diaActivo]}`;
      } else if (m.oracion) {
        bodyText += m.oracion;
      }

      steps.push({
        label: `${m.numero} · ${m.titulo}`,
        text: `${m.numero}. ${m.titulo}. ${bodyText}`.trim(),
        audioSrc: recorded ? `./audio/${audioDir}/${mysteryPrefix}-${mIdx + 1}.ogg` : null,
        targetSelector: `#mystery-${mIdx}`,
        pauseMs: m.silencio ? 1600 : 750,
      });

      const cfg = data.cuentasPorMisterio;
      if (cfg.tipo === 'cinco-llagas') {
        for (let i = 1; i <= cfg.glorias; i++) {
          const beadId = `m${mIdx}_g${i}`;
          steps.push({
            label: `${m.numero} · Gloria ${i} de ${cfg.glorias}`,
            text: COMMON_PRAYER_TEXT.gloria,
            audioSrc: recorded ? './audio/comunes/gloria.ogg' : null,
            targetSelector: `#mystery-${mIdx}`,
            beadId,
            mysteryIdx: mIdx,
            pauseMs: 380,
          });
        }
        steps.push({
          label: `${m.numero} · Avemaría`,
          text: COMMON_PRAYER_TEXT.avemaria,
          audioSrc: recorded ? './audio/comunes/avemaria.ogg' : null,
          targetSelector: `#mystery-${mIdx}`,
          beadId: `m${mIdx}_am`,
          mysteryIdx: mIdx,
          revealStanzaAfter: true,
          pauseMs: 550,
        });
      } else if (cfg.tipo === 'siete-dolores') {
        steps.push({
          label: `${m.numero} · Padrenuestro`,
          text: COMMON_PRAYER_TEXT.padrenuestro,
          audioSrc: recorded ? './audio/comunes/padrenuestro.ogg' : null,
          targetSelector: `#mystery-${mIdx}`,
          beadId: `m${mIdx}_pn`,
          mysteryIdx: mIdx,
          pauseMs: 420,
        });
        for (let i = 1; i <= cfg.avemarias; i++) {
          steps.push({
            label: `${m.numero} · Avemaría ${i} de ${cfg.avemarias}`,
            text: COMMON_PRAYER_TEXT.avemaria,
            audioSrc: recorded ? './audio/comunes/avemaria.ogg' : null,
            targetSelector: `#mystery-${mIdx}`,
            beadId: `m${mIdx}_am${i}`,
            mysteryIdx: mIdx,
            pauseMs: 360,
          });
        }
        steps.push({
          label: `${m.numero} · Gloria al Padre`,
          text: COMMON_PRAYER_TEXT.gloria,
          audioSrc: recorded ? './audio/comunes/gloria.ogg' : null,
          targetSelector: `#mystery-${mIdx}`,
          beadId: `m${mIdx}_gl`,
          mysteryIdx: mIdx,
          revealStanzaAfter: true,
          pauseMs: 520,
        });
      }

      // Estrofa o jaculatoria final del misterio
      steps.push({
        label: `${m.numero} · ${variante.estrofa ? 'Estrofa' : 'Jaculatoria'}`,
        text: estrofaTexto,
        audioSrc: recorded ? `./audio/${audioDir}/${estrofaFile}` : null,
        targetSelector: `#stanza-reveal-${mIdx}`,
        fallbackSelector: `#mystery-${mIdx}`,
        revealMysteryIdx: mIdx,
        clearRevealAfter: true,
        pauseMs: 950,
        chimeAfter: true,
      });
    });

    // 3. Cierre
    if (variante.cierre) {
      const versiculoTxt = variante.cierre.versiculo
        ? variante.cierre.versiculo.map((l) => l.texto).join(' ') + ' '
        : '';
      steps.push({
        label: `Conclusión · ${variante.cierre.titulo}`,
        text: `${versiculoTxt}${variante.cierre.titulo}. ${variante.cierre.texto}`,
        audioSrc: recorded ? `./audio/${audioDir}/cierre.ogg` : null,
        targetSelector: '#corona-cierre',
        pauseMs: 650,
        chimeAfter: !(data.cuentasPorMisterio.cierreAvemarias > 0),
      });

      const cierreAm = data.cuentasPorMisterio.cierreAvemarias || 0;
      for (let i = 1; i <= cierreAm; i++) {
        steps.push({
          label: `Conclusión · Avemaría ${i} de ${cierreAm}`,
          text: COMMON_PRAYER_TEXT.avemaria,
          audioSrc: recorded ? './audio/comunes/avemaria.ogg' : null,
          targetSelector: '#corona-cierre',
          beadId: `cierre_am${i}`,
          isCierreBead: true,
          pauseMs: 420,
        });
      }

      if (cierreAm > 0) {
        steps.push({
          label: 'Jaculatoria Pasionista',
          text: COMMON_PRAYER_TEXT.jaculatoria,
          audioSrc: recorded ? './audio/comunes/jaculatoria-pasionista.ogg' : null,
          targetSelector: '#stanza-reveal-cierre',
          fallbackSelector: '#corona-cierre',
          revealCierre: true,
          pauseMs: 600,
          chimeAfter: true,
        });
      }
    }
    return steps;
  }

  if (data.tipo === 'viacrucis') {
    const beadMap = ctx.beadMap || {};
    const isEstDone = (n) =>
      Boolean(beadMap[`e${n}_pn`] && beadMap[`e${n}_am`] && beadMap[`e${n}_gl`]);
    let startPaso = ctx.vcPaso >= 1 && ctx.vcPaso <= 14 ? ctx.vcPaso : 0;
    if (startPaso === 0) {
      const anyDone = data.estaciones.some(
        (e) => beadMap[`e${e.numero}_pn`] || beadMap[`e${e.numero}_am`] || beadMap[`e${e.numero}_gl`]
      );
      const firstIncomplete = data.estaciones.find((e) => !isEstDone(e.numero));
      if (anyDone && firstIncomplete) {
        startPaso = firstIncomplete.numero;
      }
    }

    if (startPaso === 0) {
      steps.push({
        label: 'Viacrucis · Introducción',
        text: `${data.titulo}. ${data.oracionInicial.texto}`,
        audioSrc: './audio/viacrucis/intro.ogg',
        targetSelector: '#vc-intro-block',
        vcPaso: 0,
        pauseMs: 900,
        chimeAfter: true,
      });
    }

    const ORDINAL_ESTACION = [
      '', 'Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta', 'Sexta', 'Séptima',
      'Octava', 'Novena', 'Décima', 'Undécima', 'Duodécima', 'Decimotercera', 'Decimocuarta',
    ];
    const aclamacionTxt = data.aclamacion.map((l) => l.texto).join(' ');
    data.estaciones.forEach((est) => {
      if (est.numero < startPaso) return;
      const ordNombre = ORDINAL_ESTACION[est.numero] || `${est.numero}ª`;
      const tag = String(est.numero).padStart(2, '0');
      steps.push({
        label: `${est.romano} Estación · ${est.titulo}`,
        text: `${ordNombre} Estación: ${est.titulo}. ${aclamacionTxt}`,
        audioQueue: [`./audio/viacrucis/est-${tag}-titulo.ogg`, './audio/viacrucis/aclamacion.ogg'],
        targetSelector: '#vc-open-lightbox',
        fallbackSelector: '#vc-station-block',
        vcPaso: est.numero,
        pauseMs: 850,
      });
      steps.push({
        label: `${est.romano} Estación · Meditación`,
        text: `${est.lectura || ''} ${est.meditacion || ''} ${est.oracion || ''}`.trim(),
        audioSrc: `./audio/viacrucis/est-${tag}-med.ogg`,
        targetSelector: '#vc-station-block',
        scrollSelector: '#vc-med-wrap',
        vcPaso: est.numero,
        pauseMs: 1100,
      });
      steps.push({
        label: `${est.romano} Estación · Padrenuestro`,
        text: COMMON_PRAYER_TEXT.padrenuestro,
        audioSrc: './audio/comunes/padrenuestro.ogg',
        targetSelector: '#vc-station-block',
        vcPaso: est.numero,
        vcBeadId: `e${est.numero}_pn`,
        pauseMs: 380,
      });
      steps.push({
        label: `${est.romano} Estación · Avemaría`,
        text: COMMON_PRAYER_TEXT.avemaria,
        audioSrc: './audio/comunes/avemaria.ogg',
        targetSelector: '#vc-station-block',
        vcPaso: est.numero,
        vcBeadId: `e${est.numero}_am`,
        pauseMs: 380,
      });
      steps.push({
        label: `${est.romano} Estación · Gloria al Padre`,
        text: COMMON_PRAYER_TEXT.gloria,
        audioSrc: './audio/comunes/gloria.ogg',
        targetSelector: '#vc-station-block',
        vcPaso: est.numero,
        vcBeadId: `e${est.numero}_gl`,
        pauseMs: 500,
      });
      steps.push({
        label: `${est.romano} Estación · Jaculatoria`,
        text: data.jaculatoria,
        audioSrc: './audio/viacrucis/jaculatoria.ogg',
        targetSelector: '#vc-jaculatoria-reveal',
        fallbackSelector: '#vc-station-block',
        vcPaso: est.numero,
        pauseMs: 1000,
        chimeAfter: true,
      });
    });

    steps.push({
      label: 'Viacrucis · Oración final',
      text: `${data.oracionFinal.titulo}. ${data.oracionFinal.texto} ${COMMON_PRAYER_TEXT.jaculatoria}`,
      audioSrc: './audio/viacrucis/final.ogg',
      targetSelector: '#vc-final-block',
      vcPaso: 15,
      pauseMs: 700,
      chimeAfter: true,
    });
    return steps;
  }

  if (data.tipo === 'palabras') {
    steps.push({
      label: 'Siete Palabras · Oración inicial',
      text: `${data.titulo}. ${data.oracionInicial} ${data.invocacion}`,
      audioQueue: ['./audio/siete-palabras/inicio.ogg', './audio/siete-palabras/invocacion.ogg'],
      targetSelector: '#palabras-inicio',
      pauseMs: 900,
      chimeAfter: true,
    });

    data.palabras.forEach((p, idx) => {
      steps.push({
        label: `${p.numero} (${p.cita})`,
        text: `${p.numero}. ${p.texto}`,
        audioSrc: `./audio/siete-palabras/p-${idx + 1}.ogg`,
        targetSelector: `#palabra-${idx}`,
        palabraIdx: idx,
        pauseMs: 1200,
      });
      steps.push({
        label: `${p.numero} · Invocación`,
        text: data.invocacion,
        audioSrc: './audio/siete-palabras/invocacion.ogg',
        targetSelector: `#stanza-reveal-palabra-${idx}`,
        fallbackSelector: `#palabra-${idx}`,
        revealPalabraIdx: idx,
        clearRevealAfter: true,
        pauseMs: 950,
        chimeAfter: true,
      });
    });

    steps.push({
      label: 'Siete Palabras · Oración conclusiva',
      text: data.oracionFinal,
      audioSrc: './audio/siete-palabras/cierre.ogg',
      targetSelector: '#palabras-cierre',
      pauseMs: 700,
      chimeAfter: true,
    });
    return steps;
  }

  if (data.tipo === 'grados') {
    const variante =
      data.variantes.find((v) => v.id === ctx.varianteId) || data.variantes[0];
    const recorded = hasRecordedAudio(data, variante.id);
    variante.items.forEach((item, idx) => {
      const cuerpo = item.versos ? item.versos.join(' ') : item.texto;
      const yaTieneResp = /ten piedad/i.test(cuerpo);
      const tag = String(idx + 1).padStart(2, '0');
      steps.push({
        label: `Grado ${item.num}`,
        text: yaTieneResp ? cuerpo : `${cuerpo} ${variante.respuesta}`,
        audioQueue: recorded ? [`./audio/grados-pasion/g-${tag}.ogg`, './audio/grados-pasion/resp.ogg'] : null,
        targetSelector: `#grado-${idx}`,
        pauseMs: 750,
      });
    });
    if (variante.oracionFinal) {
      steps.push({
        label: variante.oracionFinal.titulo,
        text: `${variante.oracionFinal.titulo}. ${variante.oracionFinal.texto}`,
        audioSrc: recorded ? './audio/grados-pasion/cierre.ogg' : null,
        targetSelector: '#grados-cierre',
        pauseMs: 700,
        chimeAfter: true,
      });
    }
    return steps;
  }

  if (data.tipo === 'letania') {
    const recorded = hasRecordedAudio(data, null);
    const dir = data.id;
    const respAudioFor = (respText = '') => {
      const low = respText.toLowerCase();
      if (low.includes('ruega')) return './audio/comunes/resp-ruega.ogg';
      if (low.includes('líbranos') || low.includes('libranos')) return './audio/comunes/resp-libranos.ogg';
      return './audio/comunes/resp-piedad.ogg';
    };

    if (data.apertura?.length) {
      steps.push({
        label: 'Invocación inicial',
        text: data.apertura.join(' '),
        audioSrc: recorded ? `./audio/${dir}/apertura.ogg` : null,
        targetSelector: '#litany-apertura',
        pauseMs: 650,
      });
    }
    data.bloques.forEach((b, bIdx) => {
      const respSrc = recorded ? respAudioFor(b.respuesta) : null;
      b.lineas.forEach((linea, lIdx) => {
        steps.push({
          label: `${linea} (${lIdx + 1}/${b.lineas.length})`,
          text: `${linea}, ${b.respuesta}`,
          audioQueue: recorded ? [`./audio/${dir}/b${bIdx}-${lIdx}.ogg`, respSrc] : null,
          targetSelector: `#litany-row-${bIdx}-${lIdx}`,
          pauseMs: 280,
        });
      });
    });
    if (data.cordero?.length) {
      steps.push({
        label: 'Cordero de Dios',
        text: data.cordero.map((c) => `${c.invocacion} ${c.respuesta}`).join(' '),
        audioSrc: recorded ? `./audio/${dir}/cordero.ogg` : null,
        targetSelector: '#litany-cordero',
        pauseMs: 650,
      });
    }
    if (data.antifona?.length) {
      steps.push({
        label: 'Antífona',
        text: data.antifona.map((a) => a.texto).join(' '),
        audioSrc: recorded ? `./audio/${dir}/antifona.ogg` : null,
        targetSelector: '#litany-antifona',
        pauseMs: 650,
      });
    }
    if (data.oracionFinal) {
      steps.push({
        label: data.oracionFinal.titulo,
        text: `${data.oracionFinal.titulo}. ${data.oracionFinal.parrafos.join(' ')} ${data.despedida || ''}`.trim(),
        audioSrc: recorded ? `./audio/${dir}/cierre.ogg` : null,
        targetSelector: '#litany-cierre',
        pauseMs: 700,
        chimeAfter: true,
      });
    }
    return steps;
  }

  if (data.tipo === 'reloj') {
    const startH = typeof ctx.relojHour === 'number' ? ctx.relojHour : new Date().getHours();
    const cur = data.horas.find((x) => x.hora === startH) || data.horas[0];
    const hTag = (n) => String(n).padStart(2, '0');
    steps.push({
      label: `Hora · ${cur.etiqueta}`,
      text: `Reloj de la Pasión. ${cur.etiqueta}. ${cur.texto} ${data.jaculatoriaSugerida}`,
      audioQueue: [`./audio/reloj-pasion/h-${hTag(cur.hora)}.ogg`, './audio/reloj-pasion/jaculatoria.ogg'],
      targetSelector: '#clock-hero',
      pauseMs: 800,
      chimeAfter: true,
    });
    return steps;
  }

  if (data.tipo === 'poema') {
    data.estrofas.forEach((est, idx) => {
      steps.push({
        label: `Estrofa ${idx + 1} de ${data.estrofas.length}`,
        text: est.join(' '),
        audioSrc: `./audio/soneto/est-${idx + 1}.ogg`,
        targetSelector: `#poem-stanza-${idx}`,
        pauseMs: 950,
        chimeAfter: idx === data.estrofas.length - 1,
      });
    });
    return steps;
  }

  if (data.tipo === 'diario') {
    const paras = data.parrafos || [];
    paras.forEach((p, idx) => {
      steps.push({
        label:
          paras.length > 1
            ? `${data.diasRetiro} · Párrafo ${idx + 1} de ${paras.length}`
            : `${data.diasRetiro} · ${data.fechaCorta}`,
        text: p,
        audioSrc: `./audio/diario/${data.entryId}-p${idx}.ogg`,
        targetSelector: `#diario-p-${idx}`,
        pauseMs: idx === paras.length - 1 ? 850 : 480,
        chimeAfter: idx === paras.length - 1,
        diarioEntryId: idx === paras.length - 1 ? data.entryId : null,
      });
    });
    return steps;
  }

  return steps;
}

// ---------------- Controlador de reproducción dinámica ----------------

export function createAudioController(hooks) {
  const engine = {
    active: false,
    playing: false,
    paused: false,
    completed: false,
    devocionId: null,
    devocionTipo: null,
    devocionTitle: '',
    mode: 'tts', // 'recorded' | 'tts'
    steps: [],
    stepIdx: 0,
    clipIdx: 0,
    rate: Number(localStorage.getItem(AUDIO_STORAGE.rate) || '1') || 1,
    chime: localStorage.getItem(AUDIO_STORAGE.chime) !== 'false',
    locked: localStorage.getItem(AUDIO_STORAGE.lock) !== 'false',
    ambient: localStorage.getItem(AUDIO_STORAGE.ambient) || 'none',
    audioEl: new Audio(),
    pauseTimer: null,
    finishTimer: null,
    runToken: 0,
    currentBeadId: null,
    lastAutoScrollAt: 0,
    nativeMode: false,
    nativeLastAppliedIdx: -1,
    nativeProgressTimer: null,
  };

  engine.audioEl.preload = 'auto';

  function stopNativeProgressLoop() {
    if (engine.nativeProgressTimer) {
      clearInterval(engine.nativeProgressTimer);
      engine.nativeProgressTimer = null;
    }
  }

  function startNativeProgressLoop() {
    stopNativeProgressLoop();
    engine.nativeProgressTimer = setInterval(async () => {
      if (!engine.active || !engine.nativeMode || !engine.playing || engine.completed) return;
      if (document.visibilityState !== 'visible') return;
      const step = engine.steps[engine.stepIdx];
      if (!step || step.beadId || step.vcBeadId) return;
      if (getStepClips(step).length !== 1) return;

      const snap = await nativeAudioGetState();
      if (!snap || !snap.active || !snap.playing) return;
      if (Number(snap.stepIdx) !== engine.stepIdx) return;
      const dur = Number(snap.durationMs) || 0;
      const pos = Number(snap.positionMs) || 0;
      if (dur > 0 && pos >= 0) {
        syncProgressiveScroll(step, pos / dur);
      }
    }, 450);
  }

  function handleNativeState(snap) {
    if (!engine.active || !engine.nativeMode || !snap) return;

    if (!snap.active) {
      const wasCompleted = engine.completed;
      const doneInfo = {
        devocionId: engine.devocionId,
        tipo: engine.devocionTipo,
      };
      engine.active = false;
      engine.playing = false;
      engine.paused = false;
      engine.completed = false;
      engine.nativeMode = false;
      stopNativeProgressLoop();
      clearHighlight();
      notifyUI();
      if (wasCompleted) {
        hooks.onPlaybackComplete?.(doneInfo);
      }
      return;
    }

    const prevIdx = engine.stepIdx;
    const prevClipIdx = engine.clipIdx;
    const nextIdx = Math.max(0, Math.min(engine.steps.length - 1, Number(snap.stepIdx) || 0));
    const nextClipIdx = Math.max(0, Number(snap.fileIdx) || 0);

    if (nextIdx > prevIdx) {
      const from = Math.max(0, engine.nativeLastAppliedIdx + 1);
      for (let k = from; k < nextIdx; k += 1) {
        applyStepCompletion(engine.steps[k], { silent: true });
      }
      engine.nativeLastAppliedIdx = Math.max(engine.nativeLastAppliedIdx, nextIdx - 1);
    } else if (nextIdx < prevIdx) {
      for (let k = prevIdx; k >= nextIdx; k -= 1) {
        revertStepState(engine.steps[k]);
      }
      engine.nativeLastAppliedIdx = nextIdx - 1;
    }

    if (snap.completed && engine.nativeLastAppliedIdx < engine.steps.length - 1) {
      const from = Math.max(0, engine.nativeLastAppliedIdx + 1);
      for (let k = from; k < engine.steps.length; k += 1) {
        applyStepCompletion(engine.steps[k], { silent: true });
      }
      engine.nativeLastAppliedIdx = engine.steps.length - 1;
    }

    engine.stepIdx = nextIdx;
    engine.clipIdx = nextClipIdx;
    const prevMutedPause = Boolean(engine.pausedByMute);
    engine.playing = Boolean(snap.playing);
    engine.completed = Boolean(snap.completed);
    engine.pausedByMute = Boolean(snap.pausedByMute);
    engine.paused = !engine.playing && !engine.completed;

    if (engine.pausedByMute && !prevMutedPause) {
      hooks.onMutedAutoPause?.();
    }

    if (engine.completed) {
      stopNativeProgressLoop();
      clearHighlight();
      notifyUI();
      return;
    }

    if (engine.playing) startNativeProgressLoop();
    else stopNativeProgressLoop();

    const step = engine.steps[nextIdx];
    const viewVisible = typeof hooks.isCurrentViewVisible === 'function' ? hooks.isCurrentViewVisible() : true;
    // Si seguimos en el mismo paso y solo cambió la voz (clip 1 -> clip 2 en letanías/grados/viacrucis),
    // actualizar .is-responding sin re-desplazar la pantalla
    if (nextIdx === prevIdx && nextClipIdx !== prevClipIdx && step) {
      if (viewVisible) {
        const target =
          (step.targetSelector && document.querySelector(step.targetSelector)) ||
          (step.fallbackSelector && document.querySelector(step.fallbackSelector));
        if (target) {
          target.classList.add('is-speaking');
          target.classList.toggle('is-responding', nextClipIdx > 0);
        }
      }
      notifyUI();
      return;
    }

    ensureStepVisibleState(step);
    requestAnimationFrame(() => {
      if (!engine.active || !engine.nativeMode) return;
      notifyUI();
      if (typeof hooks.isCurrentViewVisible === 'function' && !hooks.isCurrentViewVisible()) return;
      applyHighlight(step);
      const target =
        (step?.targetSelector && document.querySelector(step.targetSelector)) ||
        (step?.fallbackSelector && document.querySelector(step.fallbackSelector));
      if (target) {
        target.classList.toggle('is-responding', nextClipIdx > 0);
      }
    });
  }

  onNativeAudioState(handleNativeState);

  function clearTimersAndMedia() {
    if (engine.pauseTimer) {
      clearTimeout(engine.pauseTimer);
      engine.pauseTimer = null;
    }
    if (engine.finishTimer) {
      clearTimeout(engine.finishTimer);
      engine.finishTimer = null;
    }
    engine.audioEl.pause();
    engine.audioEl.onended = null;
    engine.audioEl.onerror = null;
    engine.audioEl.ontimeupdate = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function clearHighlight() {
    document.querySelectorAll('.is-speaking').forEach((el) => el.classList.remove('is-speaking'));
    document.querySelectorAll('.is-responding').forEach((el) => el.classList.remove('is-responding'));
    document.querySelectorAll('.is-speaking-bead').forEach((el) => el.classList.remove('is-speaking-bead'));
    engine.currentBeadId = null;
  }

  function getSafeAreaBounds() {
    const topbar = document.getElementById('topbar');
    const dock = document.getElementById('audio-dock');
    const safeTop = (topbar ? topbar.getBoundingClientRect().bottom : 60) + 12;
    const safeBottom =
      (dock && dock.classList.contains('is-visible') ? dock.getBoundingClientRect().top : window.innerHeight - 70) - 14;
    const safeHeight = Math.max(120, safeBottom - safeTop);
    return { safeTop, safeBottom, safeHeight };
  }

  function resolveScrollElement(step) {
    if (!step) return null;
    if (step.scrollSelector) {
      const custom = document.querySelector(step.scrollSelector);
      if (custom) return custom;
    }
    return (
      (step.targetSelector && document.querySelector(step.targetSelector)) ||
      (step.fallbackSelector && document.querySelector(step.fallbackSelector)) ||
      null
    );
  }

  function scrollElementIntoSafeArea(el) {
    if (!el) return;
    const { safeTop, safeHeight } = getSafeAreaBounds();
    const rect = el.getBoundingClientRect();
    const elTopDoc = window.scrollY + rect.top;

    let targetY;
    if (rect.height <= safeHeight) {
      targetY = elTopDoc - safeTop - (safeHeight - rect.height) / 2;
    } else {
      targetY = elTopDoc - safeTop;
    }
    window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
  }

  function syncProgressiveScroll(step, fraction) {
    if (!engine.playing || !engine.locked || !step) return;
    if (typeof hooks.isCurrentViewVisible === 'function' && !hooks.isCurrentViewVisible()) return;
    if (step.beadId || step.vcBeadId) return;
    if (!Number.isFinite(fraction)) return;

    const now = performance.now();
    if (now - engine.lastAutoScrollAt < 380) return;

    const el = resolveScrollElement(step);
    if (!el) return;
    const { safeTop, safeHeight } = getSafeAreaBounds();
    const rect = el.getBoundingClientRect();
    const overflow = rect.height - safeHeight;
    if (overflow <= 24) return;

    // Margen tranquilo al principio (0–14%) y al final (86–100%)
    const t = Math.min(1, Math.max(0, (fraction - 0.14) / 0.72));
    const elTopDoc = window.scrollY + rect.top;
    const desiredY = Math.max(0, elTopDoc - safeTop + overflow * t);
    if (Math.abs(desiredY - window.scrollY) > 16) {
      engine.lastAutoScrollAt = now;
      window.scrollTo({ top: desiredY, behavior: 'smooth' });
    }
  }

  function applyHighlight(step) {
    clearHighlight();
    if (!step) return;
    if (typeof hooks.isCurrentViewVisible === 'function' && !hooks.isCurrentViewVisible()) return;
    const target =
      (step.targetSelector && document.querySelector(step.targetSelector)) ||
      (step.fallbackSelector && document.querySelector(step.fallbackSelector));
    if (target) {
      target.classList.add('is-speaking');
    }

    let scrollTarget = resolveScrollElement(step);
    if (step.beadId || step.vcBeadId) {
      const bid = step.beadId || step.vcBeadId;
      engine.currentBeadId = bid;
      const beadEl = document.querySelector(`[data-bead-id="${CSS.escape(bid)}"]`);
      if (beadEl) {
        beadEl.classList.add('is-speaking-bead');
        // Si la tarjeta del misterio es alta, enfocar la bandeja de cuentas por encima del reproductor
        const trayEl = beadEl.closest('.bead-tray') || beadEl;
        scrollTarget = trayEl;
      }
    }

    if (scrollTarget) {
      engine.lastAutoScrollAt = performance.now();
      scrollElementIntoSafeArea(scrollTarget);
    }
  }

  function updateMediaSession(step) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: step?.label || engine.devocionTitle,
        artist: engine.devocionTitle || 'Devocionario Pasionista',
        album: 'Memoria de la Pasión',
        artwork: [
          { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.setActionHandler('play', () => resume());
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => prev());
      navigator.mediaSession.setActionHandler('nexttrack', () => next());
    } catch {
      // Algunos navegadores limitan MediaSession
    }
  }

  function notifyUI() {
    hooks.onStateChange?.({
      active: engine.active,
      playing: engine.playing,
      paused: engine.paused,
      blockedAutoplay: Boolean(engine.blockedAutoplay),
      pausedByMute: Boolean(engine.pausedByMute),
      completed: engine.completed,
      mode: engine.mode,
      devocionId: engine.devocionId,
      devocionTipo: engine.devocionTipo,
      devocionTitle: engine.devocionTitle,
      stepIdx: engine.stepIdx,
      totalSteps: engine.steps.length,
      currentStep: engine.steps[engine.stepIdx] || null,
      rate: engine.rate,
      chime: engine.chime,
      locked: engine.locked,
      ambient: engine.ambient,
    });
  }

  function applyStepCompletion(step, { silent = false } = {}) {
    if (!step) return;
    if (step.beadId) {
      hooks.onBeadSet?.(step, true, { silent });
    } else if (step.vcBeadId) {
      hooks.onVcBeadSet?.(step, true, { silent });
    } else if (typeof step.palabraIdx === 'number') {
      hooks.onPalabraSet?.(step.palabraIdx, true, { silent });
    } else if (step.clearRevealAfter) {
      hooks.onClearReveal?.();
    }
    if (step.diarioEntryId) {
      hooks.onDiarioComplete?.(step.diarioEntryId);
    }
  }

  function revertStepState(step) {
    if (!step) return;
    if (step.beadId) {
      hooks.onBeadSet?.(step, false, { silent: true });
    } else if (step.vcBeadId) {
      hooks.onVcBeadSet?.(step, false, { silent: true });
    } else if (typeof step.palabraIdx === 'number') {
      hooks.onPalabraSet?.(step.palabraIdx, false, { silent: true });
    }
  }

  function ensureStepVisibleState(step) {
    if (!step) return;
    if (typeof step.vcPaso === 'number') {
      hooks.onEnsureViacrucisPaso?.(step.vcPaso);
    }
    if (typeof step.revealMysteryIdx === 'number') {
      hooks.onEnsureReveal?.({ mysteryIdx: step.revealMysteryIdx });
    } else if (typeof step.revealPalabraIdx === 'number') {
      hooks.onEnsureReveal?.({ palabraIdx: step.revealPalabraIdx });
    } else if (step.revealCierre) {
      hooks.onEnsureReveal?.({ cierre: true });
    }
  }

  function scheduleAutoFinish(token) {
    engine.playing = false;
    engine.paused = false;
    engine.completed = true;
    stopAmbient({ fadeSec: 1.5 });
    clearHighlight();
    notifyUI();

    if (engine.finishTimer) clearTimeout(engine.finishTimer);
    engine.finishTimer = setTimeout(() => {
      if (token !== engine.runToken || !engine.active) return;
      const doneInfo = {
        devocionId: engine.devocionId,
        tipo: engine.devocionTipo,
      };
      stop();
      hooks.onPlaybackComplete?.(doneInfo);
    }, 5000);
  }

  function finishStepAndAdvance(step, token) {
    if (token !== engine.runToken || !engine.active) return;

    applyStepCompletion(step, { silent: false });

    if (step.chimeAfter && engine.chime) {
      playSoftChime();
    }

    if (engine.stepIdx >= engine.steps.length - 1) {
      scheduleAutoFinish(token);
      return;
    }

    const waitMs = Math.round((step.pauseMs || 500) / Math.max(0.75, engine.rate));
    engine.pauseTimer = setTimeout(() => {
      if (token !== engine.runToken || !engine.playing) return;
      engine.stepIdx += 1;
      playCurrentStep();
    }, waitMs);
  }

  function speakViaWebSpeech(text, token, onDone, step = null) {
    if (!('speechSynthesis' in window)) {
      // Si el navegador no tiene TTS, avanza suavemente tras breve pausa
      engine.pauseTimer = setTimeout(() => onDone(), 2400);
      return;
    }
    const chunks = splitIntoChunks(text, 185);
    const voice = pickSpanishVoice();
    let idx = 0;

    const speakNext = () => {
      if (token !== engine.runToken || !engine.playing) return;
      if (idx >= chunks.length) {
        onDone();
        return;
      }
      if (step && chunks.length > 1) {
        syncProgressiveScroll(step, idx / (chunks.length - 1));
      }
      const utt = new SpeechSynthesisUtterance(chunks[idx]);
      utt.lang = voice?.lang || 'es-MX';
      if (voice) utt.voice = voice;
      utt.rate = Math.min(1.4, Math.max(0.65, engine.rate * 0.92));
      utt.pitch = 0.96;
      utt.onend = () => {
        if (token !== engine.runToken || !engine.playing) return;
        idx += 1;
        speakNext();
      };
      utt.onerror = () => {
        if (token !== engine.runToken || !engine.playing) return;
        idx += 1;
        speakNext();
      };
      window.speechSynthesis.speak(utt);
    };

    window.speechSynthesis.cancel();
    speakNext();
  }

  function getStepClips(step) {
    if (!step) return [];
    if (Array.isArray(step.audioQueue) && step.audioQueue.length) {
      return step.audioQueue.filter(Boolean);
    }
    return step.audioSrc ? [step.audioSrc] : [];
  }

  function playRecordedClipQueue(step, clips, startClipIdx, token) {
    const playClipAt = (cIdx) => {
      if (token !== engine.runToken || !engine.playing) return;
      if (cIdx >= clips.length) {
        finishStepAndAdvance(step, token);
        return;
      }
      engine.clipIdx = cIdx;
      const target =
        (step.targetSelector && document.querySelector(step.targetSelector)) ||
        (step.fallbackSelector && document.querySelector(step.fallbackSelector));
      if (target) {
        target.classList.toggle('is-responding', cIdx > 0);
      }

      engine.audioEl.src = clips[cIdx];
      engine.audioEl.playbackRate = engine.rate;
      engine.audioEl.ontimeupdate =
        clips.length === 1 && !step.beadId && !step.vcBeadId
          ? () => {
              if (token !== engine.runToken || !engine.playing) return;
              const dur = engine.audioEl.duration;
              if (dur > 0) syncProgressiveScroll(step, engine.audioEl.currentTime / dur);
            }
          : null;
      engine.audioEl.onended = () => {
        if (token !== engine.runToken || !engine.playing) return;
        engine.audioEl.ontimeupdate = null;
        if (cIdx + 1 < clips.length) {
          engine.pauseTimer = setTimeout(() => playClipAt(cIdx + 1), 110);
        } else {
          finishStepAndAdvance(step, token);
        }
      };
      engine.audioEl.onerror = () => {
        engine.audioEl.ontimeupdate = null;
        speakViaWebSpeech(step.text, token, () => finishStepAndAdvance(step, token), step);
      };
      const p = engine.audioEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          engine.audioEl.ontimeupdate = null;
          if (err && err.name === 'NotAllowedError') {
            // Navegador web bloqueó autorreproducción sin gesto previo: quedar listo y reanudar al primer toque
            engine.playing = false;
            engine.paused = true;
            engine.blockedAutoplay = true;
            stopAmbient({ fadeSec: 0.25 });
            notifyUI();
            armAutoplayGestureUnlock();
            return;
          }
          speakViaWebSpeech(step.text, token, () => finishStepAndAdvance(step, token), step);
        });
      }
    };
    playClipAt(startClipIdx);
  }

  let gestureUnlockCleanup = null;

  function disarmAutoplayGestureUnlock() {
    if (typeof gestureUnlockCleanup === 'function') {
      gestureUnlockCleanup();
      gestureUnlockCleanup = null;
    }
  }

  function armAutoplayGestureUnlock() {
    disarmAutoplayGestureUnlock();
    const onFirstGesture = (ev) => {
      disarmAutoplayGestureUnlock();
      if (!engine.active || !engine.blockedAutoplay) return;
      if (ev?.target?.closest?.('#audio-btn-close, #audio-btn-toggle, #reader-listen-btn, .bottom-nav, #btn-back')) {
        return;
      }
      resume();
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, once: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, once: true });
    gestureUnlockCleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture, { capture: true });
      window.removeEventListener('keydown', onFirstGesture, { capture: true });
    };
  }

  function playCurrentStep() {
    const step = engine.steps[engine.stepIdx];
    if (!step) {
      stop();
      return;
    }
    disarmAutoplayGestureUnlock();
    engine.runToken += 1;
    const token = engine.runToken;
    engine.playing = true;
    engine.paused = false;
    engine.blockedAutoplay = false;
    engine.completed = false;
    engine.clipIdx = 0;

    clearTimersAndMedia();
    if (engine.ambient !== 'none') {
      startAmbient(engine.ambient);
    }

    // Asegurar que la vista/estación/estrofa del paso actual esté visible
    ensureStepVisibleState(step);

    // Esperar un frame por si la vista acaba de re-renderizarse
    requestAnimationFrame(() => {
      if (token !== engine.runToken) return;
      notifyUI();
      applyHighlight(step);
      updateMediaSession(step);

      const clips = getStepClips(step);
      if (engine.mode === 'recorded' && clips.length) {
        playRecordedClipQueue(step, clips, 0, token);
      } else {
        speakViaWebSpeech(step.text, token, () => finishStepAndAdvance(step, token), step);
      }
    });
  }

  function findResumeStepIndex(script, data, ctx) {
    const beadMap = ctx?.beadMap;
    if (!beadMap || !script.length) return 0;

    if (data?.tipo === 'corona') {
      const beadSteps = script.filter((s) => s.beadId);
      const anyDone = beadSteps.some((s) => Boolean(beadMap[s.beadId]));
      if (!anyDone) return 0;
      const firstPendingIdx = script.findIndex((s) => s.beadId && !beadMap[s.beadId]);
      if (firstPendingIdx === -1) return 0; // Ya estaba 100 % completada: volver al inicio
      // Si el paso inmediato anterior es la lectura del misterio o la oración de cierre (sin cuenta), empezar ahí
      if (firstPendingIdx > 0 && !script[firstPendingIdx - 1].beadId && !script[firstPendingIdx - 1].clearRevealAfter) {
        return firstPendingIdx - 1;
      }
      return firstPendingIdx;
    }

    if (data?.tipo === 'viacrucis') {
      const vcBeadSteps = script.filter((s) => s.vcBeadId);
      const anyDone = vcBeadSteps.some((s) => Boolean(beadMap[s.vcBeadId]));
      if (!anyDone) return 0;
      const firstPendingIdx = script.findIndex((s) => s.vcBeadId && !beadMap[s.vcBeadId]);
      if (firstPendingIdx === -1) return 0;
      // Si es la primera cuenta (PN) de la estación, comenzar en el encabezado de esa estación
      const pendingStep = script[firstPendingIdx];
      const isFirstBeadOfStation =
        firstPendingIdx === 0 || script[firstPendingIdx - 1].vcPaso !== pendingStep.vcPaso || !script[firstPendingIdx - 1].vcBeadId;
      if (isFirstBeadOfStation) {
        const stationStartIdx = script.findIndex((s) => s.vcPaso === pendingStep.vcPaso);
        if (stationStartIdx >= 0) return stationStartIdx;
      }
      return firstPendingIdx;
    }

    if (data?.tipo === 'palabras') {
      const wordSteps = script.filter((s) => typeof s.palabraIdx === 'number');
      const anyDone = wordSteps.some((s) => Boolean(beadMap[`p${s.palabraIdx}`]));
      if (!anyDone) return 0;
      const firstPendingIdx = script.findIndex(
        (s) => typeof s.palabraIdx === 'number' && !beadMap[`p${s.palabraIdx}`]
      );
      return firstPendingIdx === -1 ? 0 : firstPendingIdx;
    }

    return 0;
  }

  function start(data, ctx = {}) {
    const script = buildDevotionScript(data, ctx);
    if (!script.length) return false;

    const recordedAvailable = script.every((s) => getStepClips(s).length > 0);
    engine.active = true;
    engine.completed = false;
    engine.devocionId = data.id;
    engine.devocionTipo = data.tipo || null;
    engine.devocionTitle = data.titulo;
    engine.steps = script;
    engine.stepIdx = findResumeStepIndex(script, data, ctx);
    engine.clipIdx = 0;
    engine.mode = recordedAvailable ? 'recorded' : 'tts';

    if (recordedAvailable && hasNativeAudioPlayer()) {
      clearTimersAndMedia();
      stopAmbient({ fadeSec: 0.2 });
      const startPaused = Boolean(ctx.startPaused);
      engine.nativeMode = true;
      engine.nativeLastAppliedIdx = engine.stepIdx - 1;
      engine.playing = !startPaused;
      engine.paused = startPaused;
      engine.pausedByMute = Boolean(ctx.pausedByMute);
      if (!startPaused) startNativeProgressLoop();
      else stopNativeProgressLoop();

      const startStep = engine.steps[engine.stepIdx];
      ensureStepVisibleState(startStep);
      requestAnimationFrame(() => {
        if (!engine.active || !engine.nativeMode) return;
        notifyUI();
        applyHighlight(startStep);
      });

      const lastCierreIdx = engine.steps.reduce((acc, s, i) => (s.isCierreBead ? i : acc), -1);
      nativeAudioPlayQueue({
        title: engine.devocionTitle || 'Devocionario Pasionista',
        startIndex: engine.stepIdx,
        startPaused,
        rate: engine.rate,
        chime: engine.chime,
        haptics: Boolean(hooks.isHapticsEnabled ? hooks.isHapticsEnabled() : true),
        ambient: engine.ambient,
        steps: engine.steps.map((s, idx) => ({
          label: s.label || engine.devocionTitle || 'Oración',
          files: getStepClips(s),
          pauseMs: Math.round((s.pauseMs || 500) / Math.max(0.75, engine.rate)),
          chimeAfter: Boolean(s.chimeAfter),
          hapticKind:
            s.revealStanzaAfter || (s.isCierreBead && idx === lastCierreIdx) || typeof s.palabraIdx === 'number'
              ? 'mystery'
              : s.beadId || s.vcBeadId
              ? 'bead'
              : '',
        })),
      });
      return true;
    }

    engine.nativeMode = false;
    engine.pausedByMute = false;
    playCurrentStep();
    return true;
  }

  function pause() {
    if (!engine.active || !engine.playing) return;
    if (engine.nativeMode) {
      nativeAudioToggle();
      return;
    }
    engine.playing = false;
    engine.paused = true;
    engine.runToken += 1;
    if (engine.pauseTimer) {
      clearTimeout(engine.pauseTimer);
      engine.pauseTimer = null;
    }
    if (engine.mode === 'recorded') {
      engine.audioEl.pause();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopAmbient({ fadeSec: 0.5 });
    notifyUI();
  }

  function resume() {
    if (!engine.active) return;
    if (engine.playing) return;
    disarmAutoplayGestureUnlock();
    engine.blockedAutoplay = false;
    engine.pausedByMute = false;
    if (engine.nativeMode) {
      nativeAudioToggle();
      return;
    }

    // Si estaba al final y el usuario pulsa Play de nuevo, volver al principio
    if (!engine.paused && engine.stepIdx >= engine.steps.length - 1) {
      engine.stepIdx = 0;
      playCurrentStep();
      return;
    }

    if (engine.mode === 'recorded' && engine.paused && engine.audioEl.src && !engine.audioEl.ended) {
      engine.playing = true;
      engine.paused = false;
      engine.runToken += 1;
      const token = engine.runToken;
      const step = engine.steps[engine.stepIdx];
      const clips = getStepClips(step);
      engine.audioEl.playbackRate = engine.rate;
      engine.audioEl.ontimeupdate =
        clips.length === 1 && !step.beadId && !step.vcBeadId
          ? () => {
              if (token !== engine.runToken || !engine.playing) return;
              const dur = engine.audioEl.duration;
              if (dur > 0) syncProgressiveScroll(step, engine.audioEl.currentTime / dur);
            }
          : null;
      engine.audioEl.onended = () => {
        if (token !== engine.runToken || !engine.playing) return;
        engine.audioEl.ontimeupdate = null;
        if (engine.clipIdx + 1 < clips.length) {
          engine.pauseTimer = setTimeout(() => playRecordedClipQueue(step, clips, engine.clipIdx + 1, token), 110);
        } else {
          finishStepAndAdvance(step, token);
        }
      };
      engine.audioEl.play().catch(() => playCurrentStep());
      if (engine.ambient !== 'none') startAmbient(engine.ambient);
      notifyUI();
    } else {
      playCurrentStep();
    }
  }

  function togglePlayPause() {
    if (engine.playing) pause();
    else resume();
  }

  function next() {
    if (!engine.active) return;
    if (engine.nativeMode) {
      nativeAudioNext();
      return;
    }
    const currentStep = engine.steps[engine.stepIdx];
    // Al adelantar, marcar la cuenta/paso que se saltó como rezado
    applyStepCompletion(currentStep, { silent: true });

    if (engine.stepIdx < engine.steps.length - 1) {
      engine.stepIdx += 1;
      playCurrentStep();
    } else {
      engine.runToken += 1;
      clearTimersAndMedia();
      scheduleAutoFinish(engine.runToken);
    }
  }

  function prev() {
    if (!engine.active) return;
    if (engine.nativeMode) {
      nativeAudioPrev();
      return;
    }
    const currentStep = engine.steps[engine.stepIdx];
    // Si el paso actual ya estaba marcado por algún motivo, desmarcarlo también
    revertStepState(currentStep);

    if (engine.stepIdx > 0) {
      engine.stepIdx -= 1;
      const targetStep = engine.steps[engine.stepIdx];
      // Al retroceder a una cuenta ya rezada (roja), desmarcarla (volverla negra) para rezarla de nuevo
      revertStepState(targetStep);
    }
    playCurrentStep();
  }

  function setRate(newRate) {
    const val = Number(newRate) || 1;
    engine.rate = val;
    localStorage.setItem(AUDIO_STORAGE.rate, String(engine.rate));
    if (engine.active) {
      if (engine.nativeMode) {
        nativeAudioSetOptions({ rate: engine.rate });
      } else if (engine.mode === 'recorded') {
        engine.audioEl.playbackRate = engine.rate;
      } else if (engine.playing) {
        playCurrentStep();
      }
    }
    notifyUI();
    return engine.rate;
  }

  function cycleRate() {
    const idx = SPEED_OPTIONS.findIndex((r) => Math.abs(r - engine.rate) < 0.05);
    return setRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  }

  function setChime(enabled) {
    engine.chime = Boolean(enabled);
    localStorage.setItem(AUDIO_STORAGE.chime, String(engine.chime));
    if (engine.active && engine.nativeMode) {
      nativeAudioSetOptions({ chime: engine.chime });
    }
    if (engine.chime) playSoftChime();
    notifyUI();
    return engine.chime;
  }

  function setHaptics(enabled) {
    if (engine.active && engine.nativeMode) {
      nativeAudioSetOptions({ haptics: Boolean(enabled) });
    }
  }

  function toggleChime() {
    return setChime(!engine.chime);
  }

  function setLock(enabled) {
    engine.locked = Boolean(enabled);
    localStorage.setItem(AUDIO_STORAGE.lock, String(engine.locked));
    notifyUI();
    return engine.locked;
  }

  function toggleLock() {
    return setLock(!engine.locked);
  }

  function setAmbient(mode, { preview = true } = {}) {
    const valid = ['none', 'capilla', 'lluvia', 'vigilia'].includes(mode) ? mode : 'none';
    engine.ambient = valid;
    localStorage.setItem(AUDIO_STORAGE.ambient, valid);
    if (engine.active && engine.nativeMode) {
      nativeAudioSetOptions({ ambient: valid });
    } else if (engine.active && engine.playing) {
      if (valid === 'none') stopAmbient({ fadeSec: 0.45 });
      else startAmbient(valid);
    } else if (preview) {
      if (valid === 'none') stopAmbient({ fadeSec: 0.35 });
      else startAmbient(valid, { previewMs: 3600 });
    }
    notifyUI();
    return engine.ambient;
  }

  function getSettings() {
    return {
      rate: engine.rate,
      chime: engine.chime,
      locked: engine.locked,
      ambient: engine.ambient,
    };
  }

  function stop() {
    disarmAutoplayGestureUnlock();
    const wasNative = engine.nativeMode;
    engine.active = false;
    engine.playing = false;
    engine.paused = false;
    engine.blockedAutoplay = false;
    engine.pausedByMute = false;
    engine.completed = false;
    engine.nativeMode = false;
    stopNativeProgressLoop();
    engine.runToken += 1;
    clearTimersAndMedia();
    stopAmbient({ fadeSec: 0.55 });
    if (wasNative) {
      nativeAudioStop();
    }
    clearHighlight();
    notifyUI();
  }

  function reapplyHighlight({ scroll = false } = {}) {
    if (!engine.active) return;
    if (typeof hooks.isCurrentViewVisible === 'function' && !hooks.isCurrentViewVisible()) return;
    const step = engine.steps[engine.stepIdx];
    if (!step) return;
    if (scroll) {
      ensureStepVisibleState(step);
      applyHighlight(step);
      return;
    }
    const target =
      (step.targetSelector && document.querySelector(step.targetSelector)) ||
      (step.fallbackSelector && document.querySelector(step.fallbackSelector));
    if (target) target.classList.add('is-speaking');
    if (engine.currentBeadId) {
      const beadEl = document.querySelector(`[data-bead-id="${CSS.escape(engine.currentBeadId)}"]`);
      if (beadEl) beadEl.classList.add('is-speaking-bead');
    }
  }

  return {
    start,
    pause,
    resume,
    togglePlayPause,
    next,
    prev,
    setRate,
    cycleRate,
    setChime,
    setHaptics,
    toggleChime,
    setLock,
    toggleLock,
    setAmbient,
    getSettings,
    stop,
    reapplyHighlight,
    refreshUI: () => notifyUI(),
    isActive: () => engine.active,
    isPlaying: () => engine.playing,
    isLocked: () => Boolean(engine.active && engine.locked),
    getDevocionId: () => engine.devocionId,
  };
}
