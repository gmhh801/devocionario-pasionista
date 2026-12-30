// ==========================================================================
// Devocionario Pasionista — Aplicación de bolsillo 100% offline
// ==========================================================================

import { createAudioController, hasRecordedAudio } from './audio-engine.js';
import { createDraggableSheet } from './fluid-motion.js';
import {
  isNativeAndroid,
  initNativeShell,
  syncNativeHourlyNotifications,
  syncNativeDailyNotification,
  getNativeMediaVolume,
  openNativeVolumePanel,
  nativeHaptic,
} from './native-bridge.js';

const STORAGE = {
  theme: 'dp_theme',
  font: 'dp_font',
  wakeLock: 'dp_wakelock',
  haptics: 'dp_haptics',
  smartReset: 'dp_smart_reset',
  showVariants: 'dp_show_variants',
  dailyDevotion: 'dp_daily_devotion',       // 'auto' | devotionId
  autoOpenDaily: 'dp_auto_open_daily',      // 'true' | 'false' (por defecto true)
  autoOpenDailyLastDate: 'dp_auto_open_daily_last', // 'YYYY-MM-DD'
  dailyReminder: 'dp_daily_reminder',       // 'true' | 'false'
  dailyReminderTime: 'dp_daily_rem_time',   // 'HH:MM'
  dailyReminderLast: 'dp_daily_rem_last',   // 'YYYY-MM-DD'
  hourlyNotify: 'dp_hourly_notify',
  hourlyMode: 'dp_hourly_mode',       // '24h' | 'viernes' | 'indefinido'
  hourlyUntil: 'dp_hourly_until',     // timestamp ms para modo 24h
  hourlyQuiet: 'dp_hourly_quiet',     // descanso nocturno 22:00-06:00
  favorites: 'dp_favorites',
  beadsPrefix: 'dp_beads_',
  beadsMetaPrefix: 'dp_beads_meta_',
  tourPrefix: 'dp_tour_seen_v1_',
  setupDone: 'dp_initial_setup_v1',
  diarioLeidas: 'dp_diario_leidas',
  diarioLast: 'dp_diario_last',
  intentions: 'dp_intentions_v1',
};

const INTENTION_CATEGORIES = [
  { id: 'personal', label: 'Personal', icon: '✦' },
  { id: 'familia', label: 'Familia', icon: '♡' },
  { id: 'enfermos', label: 'Salud', icon: '✚' },
  { id: 'difuntos', label: 'Difuntos', icon: '✝' },
  { id: 'iglesia', label: 'Iglesia', icon: '⛪' },
  { id: 'gratitud', label: 'Gratitud', icon: '☀' },
];

function loadIntentions() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE.intentions) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

const WEEKLY_PRAYER_PLAN = [
  { id: 'letanias-pasion', dia: 'Domingo', motivo: 'Día del Señor · Alabanza a Cristo Redentor.' },
  { id: 'cinco-llagas', dia: 'Lunes', motivo: 'Comenzar la semana contemplando las Cinco Llagas de Jesús.' },
  { id: 'letanias-dolorosa', dia: 'Martes', motivo: 'Caminar junto a María Dolorosa en sus súplicas.' },
  { id: 'grados-pasion', dia: 'Miércoles', motivo: 'Recorrer paso a paso los misterios de la Pasión del Señor.' },
  { id: 'siete-palabras', dia: 'Jueves', motivo: 'Escuchar con amor las Siete Palabras de Jesús desde la Cruz.' },
  { id: 'viacrucis', dia: 'Viernes', motivo: 'Viernes · Día de la Pasión del Señor.' },
  { id: 'siete-dolores', dia: 'Sábado', motivo: 'Sábado mariano · Memoria de los Siete Dolores de María.' },
];

const state = {
  catalogo: null,
  citasData: null,
  signoData: null,
  comunidadData: null,
  santosData: null,
  diarioData: null,
  cacheDevociones: new Map(),
  relojData: null,
  vista: 'inicio',         // 'inicio' | 'reloj' | 'favoritos' | 'comunidad' | 'devocion' | 'signo' | 'santos' | 'diario'
  comunidadTab: 'carisma', // 'carisma' | 'provincia' | 'iglesia' | 'fuentes'
  favoritosTab: 'devociones', // 'devociones' | 'intenciones'
  intenciones: loadIntentions(),
  intencionesFiltro: 'activas', // 'activas' | 'agradecidas' | 'todas'
  intencionDraftCat: 'personal',
  intencionEditingId: null,
  intencionConfirmDeleteId: null,
  intencionesBannerMsg: '',
  readerIntentionsOpen: false,
  tourSampleFavId: null,
  tourDemoWordReveal: false,
  tourDemoDiarioId: null,
  pendingFirstRunTour: false,
  santosFiltro: 'todos',
  santoActivoId: null,
  diarioFiltro: 'todos',
  diarioActivoId: null,
  coverSlideIdx: 0,
  diarioLeidas: new Set(JSON.parse(localStorage.getItem(STORAGE.diarioLeidas) || '[]')),
  diarioLastId: localStorage.getItem(STORAGE.diarioLast) || null,
  catalogExpanded: false,
  autoPlayDevocion: null,
  relojPreviewHour: null,
  devocionActual: null,
  signoActivoId: 'cruz',
  signoVistos: new Set(['cruz']),
  vcPaso: 0,               // 0=Inicio, 1..14=Estaciones, 15=Final
  vcVistaGrid: false,
  varianteActiva: {},      // { [devocionId]: variantId }
  diaActivo: null,         // 'dia1' | 'dia2' | 'dia3'
  stanzaRevealIdx: null,   // índice del misterio/palabra cuya oración final está desplegada
  cierreDoneReveal: false, // muestra jaculatoria final tras las 3 Avemarías de cierre
  fraseIdx: null,          // índice dentro de las citas elegibles para portada (26)
  exploreCitaIdx: 0,       // índice dentro de las 28 citas al abrir la hoja de contexto
  busqueda: '',
  favoritos: new Set(JSON.parse(localStorage.getItem(STORAGE.favorites) || '[]')),
  haptics: localStorage.getItem(STORAGE.haptics) !== 'false',
  smartReset: localStorage.getItem(STORAGE.smartReset) === 'true',
  showVariants: localStorage.getItem(STORAGE.showVariants) === 'true',
  dailyDevotion: localStorage.getItem(STORAGE.dailyDevotion) || 'auto',
  autoOpenDaily: localStorage.getItem(STORAGE.autoOpenDaily) !== 'false',
  dailyReminder: localStorage.getItem(STORAGE.dailyReminder) === 'true',
  dailyReminderTime: localStorage.getItem(STORAGE.dailyReminderTime) || '08:00',
  hourlyNotify: localStorage.getItem(STORAGE.hourlyNotify) === 'true',
  hourlyMode: localStorage.getItem(STORAGE.hourlyMode) || '24h',
  hourlyUntil: Number(localStorage.getItem(STORAGE.hourlyUntil) || '0'),
  hourlyQuiet: localStorage.getItem(STORAGE.hourlyQuiet) !== 'false',
  lastNotifiedHour: new Date().getHours(),
  currentDateKey: '',
  wakeLockEnabled: localStorage.getItem(STORAGE.wakeLock) !== 'false',
  wakeLock: null,
};

const $root = document.getElementById('app-root');
const $btnBack = document.getElementById('btn-back');
const $topbarKicker = document.getElementById('topbar-kicker');
const $topbarTitle = document.getElementById('topbar-title');

// ---------------- Utilidades ----------------

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function vibrate(pattern = 16) {
  if (!state.haptics) return;
  if (isNativeAndroid()) {
    if (Array.isArray(pattern)) {
      nativeHaptic(pattern.length >= 5 ? 'nona' : 'mystery');
    } else {
      nativeHaptic(pattern >= 14 ? 'bead' : 'light');
    }
    return;
  }
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
  }
}

let volumeToastTimer = null;

function showVolumeToast({ isMuted = false, paused = false } = {}) {
  const existing = document.getElementById('volume-toast');
  if (existing) existing.remove();
  if (volumeToastTimer) {
    clearTimeout(volumeToastTimer);
    volumeToastTimer = null;
  }

  const el = document.createElement('div');
  el.id = 'volume-toast';
  el.className = 'nona-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="nona-toast-top">
      <span class="nona-toast-kicker">${
        isMuted
          ? paused
            ? '🔇 Volumen en silencio · Audio en pausa'
            : '🔇 Volumen multimedia en silencio'
          : '🔈 Volumen multimedia bajo'
      }</span>
      <button class="nona-toast-close" aria-label="Cerrar">✕</button>
    </div>
    <p class="nona-toast-body">
      ${
        isMuted
          ? paused
            ? 'Pausamos el audio para que no avance en silencio. Sube el volumen y toca ▶ para escuchar.'
            : 'Sube el volumen de tu dispositivo para escuchar la oración recomendada de hoy.'
          : 'Te recomendamos subir un poco el volumen para escuchar la oración con claridad.'
      }
    </p>
    ${
      isNativeAndroid()
        ? `<div class="volume-toast-actions">
            <button class="volume-toast-btn" id="volume-toast-open-panel" type="button">Subir volumen</button>
          </div>`
        : ''
    }
  `;
  document.body.appendChild(el);
  const remove = () => {
    if (volumeToastTimer) {
      clearTimeout(volumeToastTimer);
      volumeToastTimer = null;
    }
    el.remove();
  };
  el.querySelector('.nona-toast-close')?.addEventListener('click', remove);
  el.querySelector('#volume-toast-open-panel')?.addEventListener('click', () => {
    vibrate(12);
    openNativeVolumePanel();
    remove();
  });
  volumeToastTimer = setTimeout(remove, 7000);
}

async function startDailyAutoplayWithVolumeCheck(devocionId) {
  const data = state.cacheDevociones.get(devocionId);
  if (!data) return;
  const vol = await getNativeMediaVolume();
  if (vol?.isMuted) {
    audioCtrl.start(data, {
      ...getAudioContextFor(data),
      startPaused: true,
      pausedByMute: true,
    });
    showVolumeToast({ isMuted: true, paused: true });
    return;
  }
  audioCtrl.start(data, getAudioContextFor(data));
  if (vol?.isLow) {
    showVolumeToast({ isMuted: false, paused: false });
  }
}

function shouldAutoOpenDailyToday() {
  return (
    Boolean(state.autoOpenDaily) &&
    localStorage.getItem(STORAGE.autoOpenDailyLastDate) !== getLocalDateKey()
  );
}

function markAutoOpenDailyToday() {
  localStorage.setItem(STORAGE.autoOpenDailyLastDate, getLocalDateKey());
}

function showNonaToast() {
  const existing = document.getElementById('nona-toast');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = 'nona-toast';
  el.className = 'nona-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="nona-toast-top">
      <span class="nona-toast-kicker">✝ Hora Nona · Viernes 15:00</span>
      <button class="nona-toast-close" aria-label="Cerrar">✕</button>
    </div>
    <p class="nona-toast-body">
      <strong>Jesús muere en la Cruz.</strong> <em>«Padre, a tus manos encomiendo mi espíritu»</em> (Lc 23, 46). Detente un instante en silencio ante el Crucificado.
    </p>
  `;
  document.body.appendChild(el);
  const remove = () => el.remove();
  el.querySelector('.nona-toast-close')?.addEventListener('click', remove);
  setTimeout(remove, 7000);
}

function triggerHourlyAlert(item, { forceNona = false } = {}) {
  const isFridayNona = forceNona || (isFridaySpecial() && item.hora === 15);
  if (isFridayNona) {
    // Tres toques solemnes (como 3 campanadas de las tres de la tarde)
    vibrate([75, 240, 75, 240, 130]);
    showNonaToast();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const n = new Notification('✝ Hora Nona · Viernes 15:00', {
          body: 'Jesús muere en la Cruz. «Padre, a tus manos encomiendo mi espíritu» (Lc 23, 46). Detente un instante en silencio.',
          icon: './icons/icon-192.png',
          tag: 'devocionario-hora-nona',
        });
        n.onclick = () => {
          window.focus();
          navegar('#reloj');
        };
      } catch {
        // Algunos navegadores móviles requieren SW para Notification
      }
    }
    return;
  }

  vibrate([20, 80, 28]);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const prefix = isFridaySpecial() ? 'Viernes de la Pasión' : 'Reloj de la Pasión';
      new Notification(`${prefix} · ${item.etiqueta}`, {
        body: item.texto,
        icon: './icons/icon-192.png',
        tag: 'devocionario-reloj',
      });
    } catch {
      // ignorar si el navegador requiere SW
    }
  }
}

function scrollToNextSection(elId) {
  setTimeout(() => {
    const nextEl = document.getElementById(elId);
    if (nextEl) {
      nextEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 420);
}

function getLiturgyState() {
  const now = new Date();
  if (now.getDay() === 5) {
    return now.getHours() === 15 ? 'hora-nona' : 'viernes';
  }
  return 'normal';
}

function isFridaySpecial() {
  const lit = getLiturgyState();
  return lit === 'viernes' || lit === 'hora-nona';
}

function applyLiturgyStyle() {
  const lit = getLiturgyState();
  if (lit === 'normal') {
    document.documentElement.removeAttribute('data-liturgy');
  } else {
    document.documentElement.setAttribute('data-liturgy', lit);
  }
}

function isQuietHour(h) {
  return h >= 22 || h <= 6;
}

function checkHourlyExpiration() {
  if (state.hourlyNotify && state.hourlyMode === '24h' && state.hourlyUntil > 0 && Date.now() > state.hourlyUntil) {
    state.hourlyNotify = false;
    state.hourlyUntil = 0;
    localStorage.setItem(STORAGE.hourlyNotify, 'false');
    localStorage.removeItem(STORAGE.hourlyUntil);
  }
}

function formatHourlySummary() {
  checkHourlyExpiration();
  if (!state.hourlyNotify) {
    return 'Desactivado por defecto · al encender dura 24 horas';
  }
  const quietTxt = state.hourlyQuiet ? ' · silencio 22:00–06:00' : ' · incluye madrugada';
  if (state.hourlyMode === '24h') {
    const until = state.hourlyUntil ? new Date(state.hourlyUntil) : new Date(Date.now() + 86400000);
    const hh = String(until.getHours()).padStart(2, '0');
    const mm = String(until.getMinutes()).padStart(2, '0');
    return `Activo por 24 h (hasta mañana ${hh}:${mm})${quietTxt}`;
  }
  if (state.hourlyMode === 'viernes') {
    return `Activo solo los viernes (Día de la Pasión)${quietTxt}`;
  }
  return `Activo todos los días (indefinido)${quietTxt}`;
}

function getSuggestedDay() {
  const dayNum = ((new Date().getDate() - 1) % 3) + 1;
  return `dia${dayNum}`;
}

function getCurrentHourInfo() {
  if (!state.relojData) return null;
  const now = new Date();
  const h = now.getHours();
  const item = state.relojData.horas.find((x) => x.hora === h) || state.relojData.horas[0];
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return { item, relojTexto: `${hh}:${mm}` };
}

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`No se pudo cargar ${path}`);
  return res.json();
}

async function cargarDevocion(id) {
  if (state.cacheDevociones.has(id)) {
    return state.cacheDevociones.get(id);
  }
  const meta = state.catalogo.devociones.find((d) => d.id === id);
  if (!meta) return null;
  const data = await fetchJSON(`./contenido/${meta.archivo}`);
  state.cacheDevociones.set(id, data);
  return data;
}

// ---------------- Persistencia de cuentas ----------------

function getLocalDateKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getBeadMap(key) {
  try {
    const raw = localStorage.getItem(STORAGE.beadsPrefix + key);
    if (!raw) return {};
    const map = JSON.parse(raw);
    const today = getLocalDateKey();
    const metaRaw = localStorage.getItem(STORAGE.beadsMetaPrefix + key);
    const meta = metaRaw ? JSON.parse(metaRaw) : null;

    if (!meta || !meta.date) {
      localStorage.setItem(
        STORAGE.beadsMetaPrefix + key,
        JSON.stringify({ date: today, complete: false })
      );
      return map;
    }

    if (meta.date !== today) {
      // Por defecto: reinicio automático diario. Con reinicio inteligente: solo reinicia si ayer quedó completa.
      if (!state.smartReset || meta.complete) {
        resetBeadMap(key);
        return {};
      }
    }
    return map;
  } catch {
    return {};
  }
}

function saveBeadMap(key, map, { complete = false } = {}) {
  localStorage.setItem(STORAGE.beadsPrefix + key, JSON.stringify(map));
  localStorage.setItem(
    STORAGE.beadsMetaPrefix + key,
    JSON.stringify({ date: getLocalDateKey(), complete: Boolean(complete) })
  );
}

function resetBeadMap(key) {
  localStorage.removeItem(STORAGE.beadsPrefix + key);
  localStorage.removeItem(STORAGE.beadsMetaPrefix + key);
}

// ---------------- Preferencias y Wake Lock ----------------

let themeTransitionTimer = null;

function applyTheme(theme, { animate = false, persist = true } = {}) {
  if (animate) {
    document.documentElement.classList.add('theme-transitioning');
    if (themeTransitionTimer) clearTimeout(themeTransitionTimer);
    themeTransitionTimer = setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
      themeTransitionTimer = null;
    }, 280);
  }
  document.documentElement.setAttribute('data-theme', theme);
  if (persist) {
    localStorage.setItem(STORAGE.theme, theme);
  }
  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setTheme === theme);
  });
}

function applyFont(font) {
  document.documentElement.setAttribute('data-font', font);
  localStorage.setItem(STORAGE.font, font);
  document.querySelectorAll('[data-set-font]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setFont === font);
  });
}

function syncWakeLockUI(enabled) {
  const toggle = document.getElementById('toggle-wakelock');
  if (toggle) toggle.checked = enabled;
  const setupToggle = document.getElementById('setup-wakelock');
  if (setupToggle) setupToggle.checked = enabled;
  const setupHint = document.getElementById('setup-wakelock-hint');
  if (setupHint) {
    setupHint.textContent = enabled
      ? 'La pantalla permanecerá encendida mientras rezas'
      : 'Usará el tiempo normal de tu teléfono';
  }
}

async function setWakeLock(enabled, { persist = true } = {}) {
  state.wakeLockEnabled = Boolean(enabled);
  if (persist) {
    localStorage.setItem(STORAGE.wakeLock, String(state.wakeLockEnabled));
  }
  syncWakeLockUI(state.wakeLockEnabled);

  if (!('wakeLock' in navigator)) {
    return;
  }
  try {
    if (state.wakeLockEnabled) {
      if (!state.wakeLock) {
        state.wakeLock = await navigator.wakeLock.request('screen');
        state.wakeLock.addEventListener('release', () => {
          state.wakeLock = null;
        });
      }
    } else if (state.wakeLock) {
      await state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch {
    // Si el navegador aún requiere interacción o no está visible, mantenemos la preferencia
    // y se reintentará al volver a enfocarse.
  }
}

function toggleFavorito(id) {
  if (state.favoritos.has(id)) {
    state.favoritos.delete(id);
  } else {
    state.favoritos.add(id);
    vibrate(14);
  }
  localStorage.setItem(STORAGE.favorites, JSON.stringify([...state.favoritos]));
}

// ---------------- Navegación y encabezado ----------------

function setTopbar({ kicker, title, showBack }) {
  $topbarKicker.textContent = kicker;
  $topbarTitle.textContent = title;
  $btnBack.hidden = !showBack;
}

function updateBottomNav(activeKey) {
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === activeKey);
  });
}

function navegar(hash) {
  window.location.hash = hash;
}

async function handleRoute() {
  if (tourState.active) endTour({ fromRoute: true });
  state.relojPreviewHour = null;
  state.stanzaRevealIdx = null;
  state.cierreDoneReveal = false;
  const raw = (window.location.hash || '#inicio').slice(1);
  const syncPersistentAudioAfterRoute = () => {
    if (!audioCtrl.isActive()) return;
    audioCtrl.refreshUI();
    if (isViewingActiveAudio()) {
      requestAnimationFrame(() => audioCtrl.reapplyHighlight({ scroll: true }));
    }
  };
  if (raw.startsWith('devocion/')) {
    const id = raw.slice('devocion/'.length);
    await renderDevocion(id);
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'reloj') {
    await renderDevocion('reloj-pasion', { fromTab: true });
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'signo') {
    await renderSignoView();
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'santos' || raw.startsWith('santos/')) {
    state.santoActivoId = raw.startsWith('santos/') ? raw.slice('santos/'.length) : null;
    await renderSantosView();
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'diario' || raw.startsWith('diario/')) {
    state.diarioActivoId = raw.startsWith('diario/') ? raw.slice('diario/'.length) : null;
    await renderDiarioView();
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw.startsWith('cita/')) {
    const citaId = raw.slice('cita/'.length);
    state.vista = 'inicio';
    renderInicio();
    openQuoteSheetById(citaId);
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'daily-autoplay') {
    const daily = getDailyPrayerInfo();
    if (daily) {
      state.autoPlayDevocion = daily.dev.id;
      history.replaceState(null, '', `#devocion/${daily.dev.id}`);
      await renderDevocion(daily.dev.id);
      syncPersistentAudioAfterRoute();
      return;
    }
  }
  if (raw === 'favoritos' || raw === 'intenciones') {
    state.vista = 'favoritos';
    if (raw === 'intenciones') state.favoritosTab = 'intenciones';
    renderFavoritos();
    syncPersistentAudioAfterRoute();
    return;
  }
  if (raw === 'comunidad' || raw === 'fuentes') {
    state.vista = 'comunidad';
    if (raw === 'fuentes') state.comunidadTab = 'fuentes';
    await renderComunidad();
    syncPersistentAudioAfterRoute();
    return;
  }
  state.vista = 'inicio';
  renderInicio();
  syncPersistentAudioAfterRoute();
}

// ---------------- Icono discreto por tipo ----------------

function marcaTipo(tipo) {
  switch (tipo) {
    case 'reloj': return '◷';
    case 'corona': return '✦';
    case 'viacrucis': return 'XIV';
    case 'grados': return '✝';
    case 'palabras': return 'VII';
    case 'letania': return '℟';
    case 'poema': return '❦';
    default: return '✝';
  }
}

function getCitasPortada() {
  const todas = state.citasData?.citas || [];
  return todas.filter((c) => !c.soloExplorar);
}

function getFraseActual() {
  const portada = getCitasPortada();
  if (!portada.length) {
    return { id: null, texto: state.catalogo.lema, autor: state.catalogo.autorLema, categoria: 'Espiritualidad pasionista', idx: 0, total: 1 };
  }
  if (state.fraseIdx === null) {
    const start = new Date(new Date().getFullYear(), 0, 0);
    const dayOfYear = Math.floor((Date.now() - start.getTime()) / 86400000);
    state.fraseIdx = dayOfYear % portada.length;
  }
  const f = portada[state.fraseIdx % portada.length];
  return {
    id: f.id,
    texto: `«${f.texto}»`,
    autor: 'San Pablo de la Cruz',
    categoria: f.categoria,
    idx: state.fraseIdx % portada.length,
    total: portada.length,
  };
}

const quoteAudio = new Audio();
quoteAudio.preload = 'auto';
let quoteAudioPlaying = false;

function updateQuotePlayBtn() {
  const btn = document.getElementById('quote-play-btn');
  if (!btn) return;
  btn.classList.toggle('is-playing', quoteAudioPlaying);
  btn.textContent = quoteAudioPlaying ? '❚❚ Pausar voz' : '▶ Escuchar sentencia';
}

function stopQuoteAudio() {
  quoteAudio.pause();
  quoteAudio.currentTime = 0;
  quoteAudio.onended = null;
  quoteAudio.onerror = null;
  quoteAudioPlaying = false;
  updateQuotePlayBtn();
}

function playQuoteAudio(cita) {
  if (!cita?.id) return;
  if (audioCtrl.isActive()) audioCtrl.stop();
  quoteAudio.pause();
  quoteAudio.src = `./audio/citas/${cita.id}.ogg`;
  quoteAudio.playbackRate = audioCtrl.getSettings().rate || 1;
  quoteAudioPlaying = true;
  updateQuotePlayBtn();

  quoteAudio.onended = () => {
    quoteAudioPlaying = false;
    updateQuotePlayBtn();
  };
  quoteAudio.onerror = () => {
    quoteAudioPlaying = false;
    updateQuotePlayBtn();
  };
  const p = quoteAudio.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      quoteAudioPlaying = false;
      updateQuotePlayBtn();
    });
  }
}

function renderQuoteSheet({ autoplay = false } = {}) {
  const todas = state.citasData?.citas || [];
  if (!todas.length) return;
  const total = todas.length;
  const idx = ((state.exploreCitaIdx % total) + total) % total;
  state.exploreCitaIdx = idx;
  const c = todas[idx];

  document.getElementById('quote-sheet-cat').textContent = c.categoria;
  document.getElementById('quote-sheet-text').textContent = `«${c.texto}»`;

  const varEl = document.getElementById('quote-sheet-variant');
  if (c.variante) {
    varEl.hidden = false;
    varEl.textContent = c.variante;
  } else {
    varEl.hidden = true;
  }

  document.getElementById('quote-sheet-context').textContent = c.contexto;
  document.getElementById('quote-sheet-source').textContent = `Fuente: ${c.fuente} (${c.id})`;
  document.getElementById('quote-counter').textContent = `${idx + 1} / ${total}`;

  if (autoplay) {
    playQuoteAudio(c);
  } else {
    stopQuoteAudio();
  }
}

function openQuoteSheetById(citaId) {
  const todas = state.citasData?.citas || [];
  const foundIdx = todas.findIndex((c) => c.id === citaId);
  state.exploreCitaIdx = foundIdx >= 0 ? foundIdx : 0;
  openSheet('quote-sheet');
  renderQuoteSheet({ autoplay: true });
}

// ---------------- Vista: Inicio ----------------

function getDailyPrayerInfo() {
  const dayIdx = new Date().getDay();
  const plan = WEEKLY_PRAYER_PLAN[dayIdx] || WEEKLY_PRAYER_PLAN[1];
  const isCustom = state.dailyDevotion && state.dailyDevotion !== 'auto';
  const targetId = isCustom ? state.dailyDevotion : plan.id;
  const dev = state.catalogo?.devociones?.find((d) => d.id === targetId) || state.catalogo?.devociones?.[1];
  if (!dev) return null;
  return {
    dev,
    dia: isCustom ? 'Tu devoción fija' : plan.dia,
    motivo: isCustom
      ? 'Elegida por ti como oración diaria predeterminada (puedes cambiarla en Ajustes).'
      : plan.motivo,
  };
}

function showDailyReminderToast(daily) {
  const existing = document.getElementById('daily-toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'daily-toast';
  el.className = 'nona-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="nona-toast-top">
      <span class="nona-toast-kicker">✝ Recordatorio de oración</span>
      <button class="nona-toast-close" aria-label="Cerrar">✕</button>
    </div>
    <p class="nona-toast-body">
      Es momento de tu oración de hoy: <strong>${esc(daily.dev.titulo)}</strong>.
    </p>
  `;
  document.body.appendChild(el);
  const remove = () => el.remove();
  el.querySelector('.nona-toast-close')?.addEventListener('click', remove);
  el.addEventListener('click', (e) => {
    if (e.target.closest('.nona-toast-close')) return;
    remove();
    navegar(`#devocion/${daily.dev.id}`);
  });
  setTimeout(remove, 8000);
}

function checkDailyReminderNow() {
  if (!state.dailyReminder || !state.catalogo) return;
  const today = getLocalDateKey();
  if (localStorage.getItem(STORAGE.dailyReminderLast) === today) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  if (`${hh}:${mm}` !== state.dailyReminderTime) return;

  localStorage.setItem(STORAGE.dailyReminderLast, today);
  const daily = getDailyPrayerInfo();
  if (!daily) return;
  vibrate([20, 80, 28]);
  showDailyReminderToast(daily);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification('Devocionario Pasionista · Oración de hoy', {
        body: `Te invitamos a rezar hoy: ${daily.dev.titulo}.`,
        icon: './icons/icon-192.png',
        tag: 'devocionario-diaria',
      });
      n.onclick = () => {
        window.focus();
        navegar(`#devocion/${daily.dev.id}`);
      };
    } catch {
      // ignorar si el navegador requiere SW
    }
  }
}

function getTodaySaint() {
  const list = state.santosData?.santos || [];
  if (!list.length) return null;
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return list.find((s) => s.mes === m && Array.isArray(s.dias) && s.dias.includes(d)) || null;
}

function getNextUpcomingSaint() {
  const list = state.santosData?.santos || [];
  if (!list.length) return null;
  const now = new Date();
  const todayScore = (now.getMonth() + 1) * 100 + now.getDate();
  const sorted = list.slice().sort((a, b) => a.mes * 100 + a.dias[0] - (b.mes * 100 + b.dias[0]));
  return sorted.find((s) => s.mes * 100 + s.dias[0] >= todayScore) || sorted[0];
}

function renderInicio() {
  const lit = getLiturgyState();
  const isNona = lit === 'hora-nona';
  const isViernes = lit === 'viernes';
  setTopbar({
    kicker: isNona
      ? '✝ Hora Nona · 15:00 · Muerte del Señor'
      : isViernes
      ? '✝ Viernes · Memoria de la Pasión'
      : 'Congregación de la Pasión',
    title: 'Devocionario Pasionista',
    showBack: false,
  });
  updateBottomNav('inicio');

  const nowInfo = getCurrentHourInfo();
  const frase = getFraseActual();
  const daily = getDailyPrayerInfo();
  const todaySaint = getTodaySaint();
  const todayDiario = getTodayDiarioEntry(state.diarioData?.entradas || []);
  const coverSlides = [];
  if (todaySaint) coverSlides.push({ kind: 'saint', saint: todaySaint });
  if (todayDiario) coverSlides.push({ kind: 'diario', entry: todayDiario });
  if (!coverSlides.length) coverSlides.push({ kind: 'quote' });
  const activeSlideIdx = state.coverSlideIdx % coverSlides.length;
  const activeSlide = coverSlides[activeSlideIdx];
  const canSwitchSpecial = coverSlides.length > 1;
  const q = state.busqueda.trim().toLowerCase();
  const showCatalog = state.catalogExpanded || Boolean(q);

  let coverHtml = '';
  if (activeSlide.kind === 'saint') {
    const s = activeSlide.saint;
    coverHtml = `
      <section class="pocket-cover is-saint-cover" id="cover-quote-card" data-cover-kind="saint" role="button" tabindex="0" title="Toca para conocer la vida y oración de ${esc(s.nombre)}">
        <div class="pocket-cover-band"></div>
        <div class="pocket-cover-body">
          <div class="cover-portrait-wrap">
            <img class="cover-saint-portrait" src="${esc(s.imagen)}" alt="${esc(s.nombre)}" />
            <span class="cover-emblem-tag">Hoy</span>
          </div>
          <div style="flex:1;min-width:0;">
            <div class="cover-special-kicker">✝ Fiesta de hoy · ${esc(s.categoria)} pasionista</div>
            <h2 class="cover-special-title">${esc(s.nombre)}</h2>
            <p class="pocket-cover-quote cover-special-quote">${esc(s.frase)}</p>
            <div class="pocket-cover-meta">
              <span class="pocket-cover-author">${esc(s.fechaEtiqueta.split('(')[0].trim())}</span>
              <div class="pocket-cover-actions">
                <span class="pocket-cover-hint">Vida y oración →</span>
                ${canSwitchSpecial ? '<button class="cover-next-btn" id="cover-next-slide" aria-label="Ver Diario Espiritual de hoy" title="Ver Diario Espiritual de hoy">↻</button>' : ''}
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  } else if (activeSlide.kind === 'diario') {
    const e = activeSlide.entry;
    coverHtml = `
      <section class="pocket-cover is-diario-cover" id="cover-quote-card" data-cover-kind="diario" role="button" tabindex="0" title="Toca para leer y escuchar esta jornada del Diario Espiritual">
        <div class="pocket-cover-band"></div>
        <div class="pocket-cover-body">
          <button class="cover-emblem-btn" id="open-signum-btn" aria-label="Explorar el Signo Pasionista" title="Toca el Signo Pasionista para conocer su significado">
            <img class="pocket-cover-emblem" src="./icons/signum.svg" alt="Emblema Pasionista" />
            <span class="cover-emblem-tag">El Signo</span>
          </button>
          <div style="flex:1;min-width:0;">
            <div class="cover-special-kicker">❦ Diario Espiritual · ${esc(e.diasRetiro)} (${esc(e.fechaCorta)}, 1720)</div>
            <p class="pocket-cover-quote">${esc(e.fraseDestacada)}</p>
            <div class="pocket-cover-meta">
              <span class="pocket-cover-author">San Pablo de la Cruz · ${esc(e.titulo)}</span>
              <div class="pocket-cover-actions">
                <span class="pocket-cover-hint">Leer y escuchar →</span>
                ${canSwitchSpecial ? '<button class="cover-next-btn" id="cover-next-slide" aria-label="Ver fiesta de hoy" title="Ver fiesta de hoy">↻</button>' : ''}
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  } else {
    coverHtml = `
      <section class="pocket-cover" id="cover-quote-card" data-cover-kind="quote" role="button" tabindex="0" title="Toca para leer y escuchar el contexto de esta carta">
        <div class="pocket-cover-band"></div>
        <div class="pocket-cover-body">
          <button class="cover-emblem-btn" id="open-signum-btn" aria-label="Explorar el Signo Pasionista" title="Toca el Signo Pasionista para conocer su significado">
            <img class="pocket-cover-emblem" src="./icons/signum.svg" alt="Emblema Pasionista" />
            <span class="cover-emblem-tag">El Signo</span>
          </button>
          <div style="flex:1;min-width:0;">
            <p class="pocket-cover-quote">${esc(frase.texto)}</p>
            <div class="pocket-cover-meta">
              <span class="pocket-cover-author">${esc(frase.autor)}</span>
              <div class="pocket-cover-actions">
                <span class="pocket-cover-hint">Leer carta</span>
                <button class="cover-next-btn" id="cover-next-quote" aria-label="Siguiente frase" title="Cambiar frase">↻</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  const filtradas = state.catalogo.devociones.filter((d) => {
    if (!q) return true;
    const hay = [d.titulo, d.subtitulo, ...(d.etiquetas || [])].join(' ').toLowerCase();
    return hay.includes(q);
  });

  const categoriasHtml = state.catalogo.categorias
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((cat) => {
      const items = filtradas.filter((d) => d.categoria === cat.id);
      if (!items.length) return '';
      return `
        <section class="cat-section">
          <h2 class="cat-heading">${esc(cat.nombre)}</h2>
          <div class="devotion-list">
            ${items.map((d) => renderDevotionCard(d)).join('')}
          </div>
        </section>
      `;
    })
    .join('');

  const activeIntentions = getActiveIntentions();
  const topIntention = activeIntentions[0] || null;
  const intentionsSubtitle = topIntention
    ? `«${topIntention.texto.length > 58 ? `${topIntention.texto.slice(0, 57).trim()}…` : topIntention.texto}»`
    : 'Anota por quién ofreces tu oración cada día';

  $root.innerHTML = `
    ${coverHtml}

    ${
      isNona
        ? `
      <section class="nona-banner">
        <div class="nona-cross">✝</div>
        <div class="friday-banner-kicker">Viernes · Hora Nona (15:00)</div>
        <p class="nona-verse">
          «Jesús, dando una gran voz, entregó el espíritu.» <span class="nona-verse-ref">(Lc 23, 46)</span>
        </p>
        <p class="nona-invite">
          Es la hora en que Cristo murió en la Cruz por amor a nosotros. Detente un instante en silencio ante el Crucificado.
        </p>
        <div class="friday-banner-actions">
          <button class="friday-chip" id="nona-go-palabras">VII Palabras</button>
          <button class="friday-chip" id="friday-go-llagas">✦ Cinco Llagas</button>
          <button class="friday-chip" id="friday-go-viacrucis">✝ Viacrucis</button>
        </div>
      </section>
    `
        : isViernes
        ? `
      <section class="friday-banner">
        <div class="friday-banner-kicker">✝ Viernes · Día de la Pasión del Señor</div>
        <p class="friday-banner-text">
          Cada viernes la Iglesia y nuestra familia pasionista hacen memoria especial de Cristo Crucificado. Dedica hoy un momento a acompañarlo.
        </p>
        <div class="friday-banner-actions">
          <button class="friday-chip" id="friday-go-viacrucis">✝ Viacrucis</button>
          <button class="friday-chip" id="friday-go-reloj">◷ Reloj 24h</button>
          <button class="friday-chip" id="friday-go-llagas">✦ Llagas</button>
        </div>
      </section>
    `
        : ''
    }

    ${
      daily
        ? `
      <section class="daily-card" id="daily-prayer-card">
        <div class="daily-card-top">
          <span class="daily-kicker">✝ Tu oración de hoy</span>
          <span class="daily-day-pill">${esc(daily.dia)}</span>
        </div>
        <h2 class="daily-title">${esc(daily.dev.titulo)}</h2>
        <p class="daily-motivo">${esc(daily.motivo)}</p>
        <div class="daily-actions">
          <button class="daily-btn-pri" id="daily-pray-btn">Rezar ahora</button>
          <button class="daily-btn-sec" id="daily-listen-btn">▶ Escuchar</button>
        </div>
      </section>
    `
        : ''
    }

    ${
      nowInfo
        ? `
      <button class="live-hour-card" id="open-live-hour">
        <div class="live-hour-top">
          <span class="live-badge"><span class="live-dot"></span>Reloj de la Pasión · Ahora</span>
          <span class="live-time">${esc(nowInfo.relojTexto)}</span>
        </div>
        <p class="live-hour-text">${esc(nowInfo.item.texto)}</p>
        <div class="live-hour-cta">Toca para contemplar las 24 horas →</div>
      </button>
    `
        : ''
    }

    <button class="catalog-toggle-btn" id="toggle-catalog-btn" aria-expanded="${showCatalog ? 'true' : 'false'}">
      <span>Todas las devociones (${state.catalogo.devociones.length})</span>
      <span>${showCatalog ? 'Ocultar ↑' : 'Explorar ↓'}</span>
    </button>

    ${
      showCatalog
        ? `
      <div class="search-wrap">
        <svg class="search-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input
          type="search"
          class="search-input"
          id="search-input"
          placeholder="Buscar devoción, rosario, letanía…"
          value="${esc(state.busqueda)}"
          autocomplete="off"
        />
      </div>

      ${
        categoriasHtml ||
        `<div class="empty-state">No se encontraron devociones para «${esc(state.busqueda)}».</div>`
      }
    `
        : ''
    }

    <button class="home-intentions-strip" id="home-go-intenciones">
      <div>
        <strong>${activeIntentions.length ? `Cuaderno de intenciones (${activeIntentions.length})` : 'Cuaderno de intenciones'}</strong>
        <span>${esc(intentionsSubtitle)}</span>
      </div>
      <span>→</span>
    </button>

    <button class="home-community-strip" id="home-go-comunidad">
      <div>
        <strong>Carisma, Provincia e Iglesia</strong>
        <span>Diario Espiritual, Santos, Signo Pasionista, vocaciones y Santa Sede</span>
      </div>
      <span>→</span>
    </button>
  `;

  bindListEvents();

  if (daily) {
    document.getElementById('daily-pray-btn')?.addEventListener('click', () => {
      vibrate(12);
      navegar(`#devocion/${daily.dev.id}`);
    });
    document.getElementById('daily-listen-btn')?.addEventListener('click', () => {
      vibrate(14);
      state.autoPlayDevocion = daily.dev.id;
      navegar(`#devocion/${daily.dev.id}`);
    });
  }

  document.getElementById('toggle-catalog-btn')?.addEventListener('click', () => {
    state.catalogExpanded = !state.catalogExpanded;
    if (!state.catalogExpanded) state.busqueda = '';
    renderInicio();
  });

  document.getElementById('home-go-intenciones')?.addEventListener('click', () => {
    state.favoritosTab = 'intenciones';
    navegar('#intenciones');
  });

  document.getElementById('home-go-comunidad')?.addEventListener('click', () => {
    state.comunidadTab = 'carisma';
    navegar('#comunidad');
  });

  const coverCard = document.getElementById('cover-quote-card');
  const nextBtn = document.getElementById('cover-next-quote');
  const nextSlideBtn = document.getElementById('cover-next-slide');
  const signumBtn = document.getElementById('open-signum-btn');
  const portadaCitas = getCitasPortada();

  if (signumBtn) {
    signumBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      vibrate(14);
      navegar('#signo');
    });
  }

  if (nextSlideBtn && coverSlides.length > 1) {
    nextSlideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.coverSlideIdx = (activeSlideIdx + 1) % coverSlides.length;
      renderInicio();
    });
  }

  if (nextBtn && portadaCitas.length > 1) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.fraseIdx = (state.fraseIdx + 1) % portadaCitas.length;
      renderInicio();
    });
  }

  if (coverCard) {
    const openCoverTarget = () => {
      vibrate(12);
      if (activeSlide.kind === 'saint') {
        navegar(`#santos/${activeSlide.saint.id}`);
      } else if (activeSlide.kind === 'diario') {
        navegar(`#diario/${activeSlide.entry.id}`);
      } else if (state.citasData?.citas?.length) {
        openQuoteSheetById(frase.id);
      }
    };
    coverCard.addEventListener('click', (e) => {
      if (
        e.target.closest('#cover-next-quote') ||
        e.target.closest('#cover-next-slide') ||
        e.target.closest('#open-signum-btn')
      ) {
        return;
      }
      openCoverTarget();
    });
    coverCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCoverTarget();
      }
    });
  }

  const liveCard = document.getElementById('open-live-hour');
  if (liveCard) {
    liveCard.addEventListener('click', () => navegar('#reloj'));
  }

  document.getElementById('friday-go-viacrucis')?.addEventListener('click', () => navegar('#devocion/viacrucis'));
  document.getElementById('friday-go-reloj')?.addEventListener('click', () => navegar('#reloj'));
  document.getElementById('friday-go-llagas')?.addEventListener('click', () => navegar('#devocion/cinco-llagas'));
  document.getElementById('nona-go-palabras')?.addEventListener('click', () => navegar('#devocion/siete-palabras'));

  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.busqueda = e.target.value;
      renderInicio();
      const el = document.getElementById('search-input');
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }

  // En la primera ejecución, tras concluir o salir de la oración automática del día, mostrar el tutorial general
  if (state.pendingFirstRunTour && !tourState.active && !localStorage.getItem(STORAGE.tourPrefix + 'general')) {
    state.pendingFirstRunTour = false;
    setTimeout(() => {
      if (!tourState.active && state.vista === 'inicio' && !localStorage.getItem(STORAGE.tourPrefix + 'general')) {
        startTour();
      }
    }, 380);
  }
}

function renderDevotionCard(d, { isSample = false } = {}) {
  const isFav = isSample || state.favoritos.has(d.id);
  return `
    <div class="devotion-card ${isSample ? 'is-sample' : ''}" data-open-devocion="${esc(d.id)}" role="button" tabindex="0">
      <div class="devotion-mark" aria-hidden="true">${marcaTipo(d.tipo)}</div>
      <div class="devotion-info">
        <div class="devotion-title-row">
          <h3>${esc(d.titulo)}</h3>
          ${isSample ? '<span class="intention-sample-badge">Ejemplo</span>' : ''}
        </div>
        <p>${esc(isSample ? 'Ejemplo de la guía · desaparecerá al terminar este recorrido' : d.subtitulo)}</p>
      </div>
      <div class="devotion-meta">
        <span class="duration-pill">${esc(d.duracion)}</span>
        <button
          class="fav-mini ${isFav ? 'is-fav' : ''}"
          data-toggle-fav="${esc(d.id)}"
          aria-label="${isFav ? 'Quitar de guardadas' : 'Guardar devoción'}"
          title="${isFav ? 'Quitar de guardadas' : 'Guardar devoción'}"
        >${isFav ? '★' : '☆'}</button>
      </div>
    </div>
  `;
}

function bindListEvents() {
  $root.querySelectorAll('[data-open-devocion]').forEach((card) => {
    const open = () => {
      const id = card.dataset.openDevocion;
      if (id === 'reloj-pasion') navegar('#reloj');
      else navegar(`#devocion/${id}`);
    };
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-toggle-fav]')) return;
      open();
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });

  $root.querySelectorAll('[data-toggle-fav]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorito(btn.dataset.toggleFav);
      if (state.vista === 'favoritos') renderFavoritos();
      else renderInicio();
    });
  });
}

// ---------------- Cuaderno personal de intenciones ----------------

function saveIntentions() {
  const persistent = state.intenciones.filter((x) => !x._tourSample);
  localStorage.setItem(STORAGE.intentions, JSON.stringify(persistent));
}

function clearTourSampleIntentions() {
  const before = state.intenciones.length;
  state.intenciones = state.intenciones.filter((x) => !x._tourSample);
  return state.intenciones.length !== before;
}

function ensureTourSampleIntention() {
  if (getActiveIntentions().length > 0) return false;
  const today = getLocalDateKey();
  state.intenciones.unshift({
    id: 'int_tour_sample',
    texto: 'Por la paz de mi familia y por quienes más sufren hoy',
    categoria: 'familia',
    nota: 'Ejemplo de la guía · desaparecerá al terminar este recorrido',
    fijada: false,
    estado: 'activa',
    creada: today,
    createdTs: Date.now(),
    ofrecidaEn: null,
    _tourSample: true,
  });
  return true;
}

function getIntentionCategory(catId) {
  return INTENTION_CATEGORIES.find((c) => c.id === catId) || INTENTION_CATEGORIES[0];
}

function getActiveIntentions() {
  return state.intenciones
    .filter((item) => item.estado !== 'cumplida')
    .sort((a, b) => {
      if (Boolean(b.fijada) !== Boolean(a.fijada)) return b.fijada ? 1 : -1;
      return (b.createdTs || 0) - (a.createdTs || 0);
    });
}

function formatShortDateEs(dateKey) {
  if (!dateKey) return '';
  const parts = String(dateKey).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${parts[2]} ${months[(parts[1] - 1) % 12]}`;
}

function addIntention({ texto, categoria, nota }) {
  const cleanText = String(texto || '').trim();
  if (!cleanText) return null;
  const today = getLocalDateKey();
  const entry = {
    id: `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    texto: cleanText,
    categoria: getIntentionCategory(categoria).id,
    nota: String(nota || '').trim(),
    fijada: false,
    estado: 'activa',
    creada: today,
    createdTs: Date.now(),
    ofrecidaEn: null,
  };
  state.intenciones.unshift(entry);
  saveIntentions();
  return entry;
}

function updateIntention(id, patch) {
  const idx = state.intenciones.findIndex((x) => x.id === id);
  if (idx === -1) return null;
  state.intenciones[idx] = { ...state.intenciones[idx], ...patch };
  saveIntentions();
  return state.intenciones[idx];
}

function deleteIntention(id) {
  state.intenciones = state.intenciones.filter((x) => x.id !== id);
  if (state.intencionEditingId === id) state.intencionEditingId = null;
  if (state.intencionConfirmDeleteId === id) state.intencionConfirmDeleteId = null;
  saveIntentions();
}

function offerAllActiveIntentionsToday() {
  const today = getLocalDateKey();
  let count = 0;
  state.intenciones.forEach((item) => {
    if (item.estado !== 'cumplida') {
      item.ofrecidaEn = today;
      count += 1;
    }
  });
  if (count > 0) saveIntentions();
  return count;
}

function renderReaderIntentionsBar() {
  const active = getActiveIntentions();
  if (!active.length) return '';
  const today = getLocalDateKey();
  const allOfferedToday = active.every((x) => x.ofrecidaEn === today);
  const open = state.readerIntentionsOpen;
  const countLabel = active.length === 1 ? '1 intención' : `${active.length} intenciones`;

  return `
    <section class="reader-intentions-bar ${open ? 'is-open' : ''}" id="reader-intentions-bar">
      <button class="reader-intentions-toggle" id="reader-intentions-toggle" aria-expanded="${open ? 'true' : 'false'}">
        <span class="reader-intentions-summary">
          <span class="reader-intentions-icon">✦</span>
          <span>En tu oración hoy · <strong>${countLabel}</strong></span>
          ${allOfferedToday ? '<span class="reader-offered-pill">✓ Ofrecidas</span>' : ''}
        </span>
        <span class="reader-intentions-chevron">${open ? '▴' : '▾'}</span>
      </button>
      ${
        open
          ? `
        <div class="reader-intentions-body">
          <p class="reader-intentions-prayer">«Señor, por los méritos de tu santa Pasión, te ofrezco esta oración por:»</p>
          <ul class="reader-intentions-list">
            ${active
              .map((item) => {
                const cat = getIntentionCategory(item.categoria);
                const offered = item.ofrecidaEn === today;
                return `
                  <li class="${offered ? 'is-offered' : ''}">
                    <span class="reader-int-cat" aria-hidden="true">${cat.icon}</span>
                    <div class="reader-int-copy">
                      <span>${esc(item.texto)}</span>
                      ${item.nota ? `<small>${esc(item.nota)}</small>` : ''}
                    </div>
                    ${offered ? '<span class="reader-int-check" title="Ofrecida hoy">✓</span>' : ''}
                  </li>
                `;
              })
              .join('')}
          </ul>
          <div class="reader-intentions-footer">
            <button class="reader-offer-btn ${allOfferedToday ? 'is-done' : ''}" id="reader-offer-all-btn">
              ${allOfferedToday ? '✓ Ofrecidas hoy en oración' : '✝ Ofrecer ahora'}
            </button>
            <button class="reader-edit-notebook-btn" id="reader-open-notebook-btn">Cuaderno →</button>
          </div>
        </div>
      `
          : ''
      }
    </section>
  `;
}

// ---------------- Vista: Guardadas e Intenciones ----------------

function renderFavoritos({ skipAutoTour = false } = {}) {
  const tab = state.favoritosTab || 'devociones';
  const activeIntentions = getActiveIntentions();
  const completedIntentions = state.intenciones.filter((x) => x.estado === 'cumplida');
  const savedDevotions = state.catalogo.devociones.filter((d) => state.favoritos.has(d.id));

  setTopbar({
    kicker: tab === 'intenciones' ? 'Cuaderno personal' : 'Acceso rápido',
    title: tab === 'intenciones' ? 'Mis intenciones' : 'Guardadas',
    showBack: false,
  });
  updateBottomNav('favoritos');

  const tabsHtml = `
    <div class="favoritos-tabs" role="tablist">
      <button class="favoritos-tab-btn ${tab === 'devociones' ? 'active' : ''}" data-fav-tab="devociones">
        Devociones${savedDevotions.length ? ` (${savedDevotions.length})` : ''}
      </button>
      <button class="favoritos-tab-btn ${tab === 'intenciones' ? 'active' : ''}" data-fav-tab="intenciones">
        Intenciones${activeIntentions.length ? ` (${activeIntentions.length})` : ''}
      </button>
    </div>
  `;

  if (tab === 'devociones') {
    const sampleDev =
      !savedDevotions.length && state.tourSampleFavId
        ? state.catalogo.devociones.find((d) => d.id === state.tourSampleFavId) || state.catalogo.devociones[0]
        : null;

    const listHtml = savedDevotions.length
      ? `<div class="devotion-list">${savedDevotions.map((d) => renderDevotionCard(d)).join('')}</div>`
      : sampleDev
      ? `<div class="devotion-list">${renderDevotionCard(sampleDev, { isSample: true })}</div>`
      : `<div class="empty-state">
          <p>Todavía no has guardado ninguna devoción.</p>
          <p style="font-size:0.86rem;">Toca la estrella <strong>☆</strong> en cualquier devoción para tenerla siempre a mano.</p>
        </div>`;

    $root.innerHTML = `
      ${tabsHtml}
      <div style="display:flex;justify-content:flex-end;margin:-4px 0 10px;">
        <button class="mini-guide-btn" id="guardadas-guide-btn">✦ Cómo usar Guardadas</button>
      </div>
      ${listHtml}
      <button class="home-intentions-strip" id="fav-go-intenciones" style="margin-top:14px;">
        <div>
          <strong>${activeIntentions.length ? `Cuaderno de intenciones (${activeIntentions.length} activas)` : 'Abrir cuaderno de intenciones'}</strong>
          <span>Anota las personas y necesidades que pones en tu oración diaria</span>
        </div>
        <span>→</span>
      </button>
    `;

    bindListEvents();
    $root.querySelectorAll('[data-fav-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.favoritosTab = btn.dataset.favTab;
        renderFavoritos();
      });
    });
    document.getElementById('guardadas-guide-btn')?.addEventListener('click', () => {
      vibrate(12);
      startSectionTour('guardadas');
    });
    document.getElementById('fav-go-intenciones')?.addEventListener('click', () => {
      state.favoritosTab = 'intenciones';
      renderFavoritos();
    });
    return;
  }

  // Sub-pestaña: Cuaderno de intenciones personales
  const today = getLocalDateKey();
  const editingItem = state.intencionEditingId
    ? state.intenciones.find((x) => x.id === state.intencionEditingId) || null
    : null;
  const activeCat = editingItem ? editingItem.categoria : state.intencionDraftCat || 'personal';
  const filter = state.intencionesFiltro || 'activas';

  const visibleList = state.intenciones
    .filter((item) => {
      if (filter === 'activas') return item.estado !== 'cumplida';
      if (filter === 'agradecidas') return item.estado === 'cumplida';
      return true;
    })
    .sort((a, b) => {
      if (a.estado !== b.estado) return a.estado === 'cumplida' ? 1 : -1;
      if (Boolean(b.fijada) !== Boolean(a.fijada)) return b.fijada ? 1 : -1;
      return (b.createdTs || 0) - (a.createdTs || 0);
    });

  const pendingOfferCount = activeIntentions.filter((x) => x.ofrecidaEn !== today).length;

  const cardsHtml = visibleList.length
    ? visibleList
        .map((item) => {
          const cat = getIntentionCategory(item.categoria);
          const isCompleted = item.estado === 'cumplida';
          const isOfferedToday = item.ofrecidaEn === today;
          const isConfirmingDelete = state.intencionConfirmDeleteId === item.id;
          return `
            <article class="intention-card ${item.fijada ? 'is-pinned' : ''} ${isCompleted ? 'is-completed' : ''} ${item._tourSample ? 'is-sample' : ''}">
              <div class="intention-card-top">
                <span class="intention-cat-tag">${cat.icon} ${esc(cat.label)}</span>
                <div class="intention-badges">
                  ${item._tourSample ? '<span class="intention-sample-badge">Ejemplo</span>' : ''}
                  ${item.fijada && !isCompleted ? '<span class="intention-pin-badge">★ Fijada</span>' : ''}
                  ${isOfferedToday && !isCompleted ? '<span class="intention-offered-badge">✓ Ofrecida hoy</span>' : ''}
                  ${isCompleted ? '<span class="intention-done-badge">☀ Agradecida</span>' : ''}
                  <span class="intention-date">${esc(formatShortDateEs(item.creada))}</span>
                </div>
              </div>
              <p class="intention-text">${esc(item.texto)}</p>
              ${item.nota ? `<p class="intention-note">${esc(item.nota)}</p>` : ''}
              ${
                isConfirmingDelete
                  ? `
                <div class="intention-delete-confirm">
                  <span>¿Quitar esta intención del cuaderno?</span>
                  <div class="intention-delete-btns">
                    <button class="int-del-yes" data-int-del-yes="${esc(item.id)}">Sí, quitar</button>
                    <button class="int-del-no" data-int-del-no="${esc(item.id)}">Cancelar</button>
                  </div>
                </div>
              `
                  : `
                <div class="intention-actions">
                  ${
                    !isCompleted
                      ? `
                    <button class="int-act-btn ${isOfferedToday ? 'is-active' : ''}" data-int-offer="${esc(item.id)}" title="${isOfferedToday ? 'Quitar marca de ofrecida hoy' : 'Marcar como ofrecida hoy'}">
                      ${isOfferedToday ? '✓ Ofrecida' : '✝ Ofrecer hoy'}
                    </button>
                    <button class="int-act-btn ${item.fijada ? 'is-active' : ''}" data-int-pin="${esc(item.id)}" title="${item.fijada ? 'Quitar de fijadas' : 'Fijar arriba'}">
                      ${item.fijada ? '★' : '☆'}
                    </button>
                  `
                      : ''
                  }
                  <button class="int-act-btn ${isCompleted ? 'is-active' : ''}" data-int-toggle-done="${esc(item.id)}" title="${isCompleted ? 'Volver a poner en oración' : 'Marcar como agradecida o concluida'}">
                    ${isCompleted ? '↺ Rezar de nuevo' : '☀ Agradecer'}
                  </button>
                  <button class="int-act-btn" data-int-edit="${esc(item.id)}" aria-label="Editar intención" title="Editar">✎</button>
                  <button class="int-act-btn is-danger" data-int-del="${esc(item.id)}" aria-label="Quitar intención" title="Quitar">✕</button>
                </div>
              `
              }
            </article>
          `;
        })
        .join('')
    : `
      <div class="empty-state intention-empty">
        ${
          filter === 'agradecidas'
            ? '<p>Aún no has pasado ninguna intención a «Agradecidas».</p><p style="font-size:0.85rem;">Cuando una gracia se cumpla o concluya, toca <strong>☀ Agradecer</strong> para guardarla en tu memoria de gratitud.</p>'
            : '<p>Tu cuaderno está listo para tus intenciones.</p><p style="font-size:0.85rem;">Escribe arriba el nombre de alguien o una necesidad: aparecerán discretamente al abrir cualquier devoción para que puedas ofrecerlas al Señor.</p>'
        }
      </div>
    `;

  $root.innerHTML = `
    ${tabsHtml}

    <section class="intentions-intro" id="intentions-intro">
      <p class="intentions-epigraph">«Ponga en las llagas de Jesús a todas las personas por quienes desea rogar.»</p>
      <div class="intentions-intro-meta">
        <span>San Pablo de la Cruz</span>
        <span class="intentions-privacy-note">Privado · solo en tu teléfono, nunca se comparte</span>
      </div>
    </section>

    <div style="display:flex;justify-content:flex-end;margin:-6px 0 12px;">
      <button class="mini-guide-btn" id="intenciones-guide-btn">✦ Cómo usar el cuaderno</button>
    </div>

    <form class="intention-form-card" id="intention-form">
      <div class="intention-form-head">
        <span class="block-kicker">${editingItem ? 'Editar intención' : 'Nueva intención'}</span>
        ${editingItem ? '<button type="button" class="int-cancel-edit" id="int-cancel-edit">Cancelar</button>' : ''}
      </div>
      <textarea
        id="int-text-input"
        class="intention-textarea"
        rows="2"
        maxlength="240"
        placeholder="¿Por quién o por qué ofreces tu oración hoy?"
        required
      >${esc(editingItem ? editingItem.texto : '')}</textarea>
      <input
        type="text"
        id="int-note-input"
        class="intention-note-input"
        maxlength="160"
        placeholder="Nota breve opcional (p. ej. fecha, detalle o agradecimiento)"
        value="${esc(editingItem ? editingItem.nota : '')}"
      />
      <div class="intention-cat-pills" role="group" aria-label="Categoría de la intención">
        ${INTENTION_CATEGORIES.map(
          (c) => `
          <button
            type="button"
            class="int-cat-pill ${activeCat === c.id ? 'active' : ''}"
            data-int-cat="${c.id}"
          >${c.icon} ${esc(c.label)}</button>
        `
        ).join('')}
      </div>
      <button type="submit" class="daily-btn-pri intention-submit-btn">
        ${editingItem ? 'Guardar cambios' : '✦ Guardar en mi cuaderno'}
      </button>
    </form>

    ${
      state.intencionesBannerMsg
        ? `<div class="intentions-toast-banner">${esc(state.intencionesBannerMsg)}</div>`
        : ''
    }

    ${
      state.intenciones.length
        ? `
      <div class="intention-toolbar">
        <div class="intention-filters" role="tablist">
          <button class="int-filter-btn ${filter === 'activas' ? 'active' : ''}" data-int-filter="activas">
            En oración (${activeIntentions.length})
          </button>
          <button class="int-filter-btn ${filter === 'agradecidas' ? 'active' : ''}" data-int-filter="agradecidas">
            Agradecidas (${completedIntentions.length})
          </button>
          <button class="int-filter-btn ${filter === 'todas' ? 'active' : ''}" data-int-filter="todas">
            Todas
          </button>
        </div>
        ${
          filter !== 'agradecidas' && pendingOfferCount > 0
            ? `<button class="int-offer-all-btn" id="int-offer-all-btn">✝ Ofrecer todas hoy (${pendingOfferCount})</button>`
            : ''
        }
      </div>
    `
        : ''
    }

    <div class="intentions-list">
      ${cardsHtml}
    </div>
  `;

  state.intencionesBannerMsg = '';

  $root.querySelectorAll('[data-fav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.favoritosTab = btn.dataset.favTab;
      state.intencionEditingId = null;
      state.intencionConfirmDeleteId = null;
      renderFavoritos();
    });
  });

  $root.querySelectorAll('[data-int-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.intCat;
      state.intencionDraftCat = catId;
      $root.querySelectorAll('[data-int-cat]').forEach((b) => {
        b.classList.toggle('active', b.dataset.intCat === catId);
      });
    });
  });

  document.getElementById('int-cancel-edit')?.addEventListener('click', () => {
    state.intencionEditingId = null;
    state.intencionDraftCat = 'personal';
    renderFavoritos();
  });

  const form = document.getElementById('intention-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = document.getElementById('int-text-input')?.value || '';
    const nota = document.getElementById('int-note-input')?.value || '';
    const selectedBtn = $root.querySelector('[data-int-cat].active');
    const categoria = selectedBtn ? selectedBtn.dataset.intCat : state.intencionDraftCat || 'personal';
    if (!texto.trim()) return;

    if (editingItem) {
      updateIntention(editingItem.id, { texto: texto.trim(), nota: nota.trim(), categoria });
      state.intencionEditingId = null;
      state.intencionesBannerMsg = '✓ Intención actualizada.';
    } else {
      addIntention({ texto, categoria, nota });
      state.intencionesFiltro = 'activas';
      state.intencionesBannerMsg = '✦ Intención guardada en tu cuaderno.';
    }
    state.intencionDraftCat = 'personal';
    vibrate(16);
    renderFavoritos();
  });

  $root.querySelectorAll('[data-int-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.intencionesFiltro = btn.dataset.intFilter;
      state.intencionConfirmDeleteId = null;
      renderFavoritos();
    });
  });

  document.getElementById('int-offer-all-btn')?.addEventListener('click', () => {
    const n = offerAllActiveIntentionsToday();
    if (n > 0) {
      state.intencionesBannerMsg =
        n === 1
          ? '✝ Intención puesta hoy en el Corazón de Jesús.'
          : `✝ ${n} intenciones puestas hoy en el Corazón de Jesús.`;
      vibrate([16, 60, 22]);
      renderFavoritos();
    }
  });

  $root.querySelectorAll('[data-int-offer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.intOffer;
      const item = state.intenciones.find((x) => x.id === id);
      if (!item) return;
      const nowKey = getLocalDateKey();
      const nextVal = item.ofrecidaEn === nowKey ? null : nowKey;
      updateIntention(id, { ofrecidaEn: nextVal });
      vibrate(14);
      renderFavoritos();
    });
  });

  $root.querySelectorAll('[data-int-pin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.intPin;
      const item = state.intenciones.find((x) => x.id === id);
      if (!item) return;
      updateIntention(id, { fijada: !item.fijada });
      vibrate(12);
      renderFavoritos();
    });
  });

  $root.querySelectorAll('[data-int-toggle-done]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.intToggleDone;
      const item = state.intenciones.find((x) => x.id === id);
      if (!item) return;
      const nextEstado = item.estado === 'cumplida' ? 'activa' : 'cumplida';
      updateIntention(id, { estado: nextEstado, fijada: nextEstado === 'cumplida' ? false : item.fijada });
      state.intencionesBannerMsg =
        nextEstado === 'cumplida'
          ? '☀ Guardada en tu memoria de gratitud.'
          : '✦ Vuelta a poner en tus intenciones activas.';
      vibrate(14);
      renderFavoritos();
    });
  });

  $root.querySelectorAll('[data-int-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.intEdit;
      const item = state.intenciones.find((x) => x.id === id);
      if (!item) return;
      state.intencionEditingId = id;
      state.intencionDraftCat = item.categoria;
      state.intencionConfirmDeleteId = null;
      renderFavoritos();
      document.getElementById('int-text-input')?.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  $root.querySelectorAll('[data-int-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.intencionConfirmDeleteId = btn.dataset.intDel;
      renderFavoritos();
    });
  });

  $root.querySelectorAll('[data-int-del-no]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.intencionConfirmDeleteId = null;
      renderFavoritos();
    });
  });

  document.getElementById('intenciones-guide-btn')?.addEventListener('click', () => {
    vibrate(12);
    startSectionTour('intenciones');
  });

  $root.querySelectorAll('[data-int-del-yes]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteIntention(btn.dataset.intDelYes);
      vibrate(14);
      renderFavoritos();
    });
  });
}

// ---------------- Vista: Comunidad (Provincia, Iglesia y Fuentes) ----------------

function renderSocialIcon(tipo) {
  if (tipo === 'instagram') {
    return `<svg class="web-chip-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/></svg>`;
  }
  if (tipo === 'facebook') {
    return `<svg class="web-chip-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>`;
  }
  return '';
}

async function renderComunidad() {
  setTopbar({
    kicker: 'Familia Pasionista e Iglesia',
    title: 'Comunidad',
    showBack: false,
  });
  updateBottomNav('comunidad');

  if (!state.comunidadData) {
    try {
      state.comunidadData = await fetchJSON('./contenido/comunidad.json');
    } catch {
      state.comunidadData = null;
    }
  }

  const com = state.comunidadData;
  const tab = state.comunidadTab || 'carisma';

  const tabsHtml = `
    <div class="comunidad-tabs" role="tablist">
      <button class="comunidad-tab-btn ${tab === 'carisma' ? 'active' : ''}" data-com-tab="carisma">Carisma</button>
      <button class="comunidad-tab-btn ${tab === 'provincia' ? 'active' : ''}" data-com-tab="provincia">Provincia</button>
      <button class="comunidad-tab-btn ${tab === 'iglesia' ? 'active' : ''}" data-com-tab="iglesia">Iglesia</button>
      <button class="comunidad-tab-btn ${tab === 'fuentes' ? 'active' : ''}" data-com-tab="fuentes">Fuentes</button>
    </div>
  `;

  let bodyHtml = '';

  if (tab === 'carisma') {
    const entradas = state.diarioData?.entradas || [];
    const todayDiario = getTodayDiarioEntry(entradas);
    const readCount = state.diarioLeidas.size;
    const todaySaint = getTodaySaint();
    const featuredSaint = todaySaint || getNextUpcomingSaint();
    const totalSantos = state.santosData?.santos?.length || 15;

    bodyHtml = `
      <section class="charism-hero-card" id="fuentes-open-diario" role="button" tabindex="0">
        <div class="charism-card-top">
          <span class="charism-kicker">❦ Escritos del Fundador · 1720–1721</span>
          <span class="charism-pill">${todayDiario ? `Hoy · ${esc(todayDiario.diasRetiro)}` : `${readCount}/${entradas.length || 34} leídas`}</span>
        </div>
        <h3 class="charism-hero-title">Diario Espiritual de San Pablo de la Cruz</h3>
        <p class="charism-hero-desc">
          ${
            todayDiario
              ? `${esc(todayDiario.fechaCorta)}: ${esc(todayDiario.titulo)}. ${esc(todayDiario.fraseDestacada)}`
              : 'Los cuarenta días de retiro en San Carlos de Castellazzo, en traducción fiel al español, listos para leer y escuchar párrafo a párrafo.'
          }
        </p>
        <div class="charism-hero-footer">
          <span>40 días de retiro en Castellazzo</span>
          <span class="charism-cta">Abrir Diario →</span>
        </div>
      </section>

      <section class="charism-feature-card" id="fuentes-open-santos" role="button" tabindex="0">
        ${
          featuredSaint
            ? `<img class="charism-thumb" src="${esc(featuredSaint.imagen)}" alt="${esc(featuredSaint.nombre)}" />`
            : `<div class="charism-thumb-fallback">✦</div>`
        }
        <div class="charism-feature-body">
          <div class="charism-feature-kicker">✦ Testigos de la Pasión · ${totalSantos} semblanzas</div>
          <h3 class="charism-feature-title">Santos y Beatos Pasionistas</h3>
          <p class="charism-feature-desc">
            ${
              todaySaint
                ? `Fiesta de hoy: ${esc(todaySaint.nombre)}.`
                : featuredSaint
                ? `Próxima fiesta (${esc(featuredSaint.fechaEtiqueta.split('(')[0].trim())}): ${esc(featuredSaint.nombre)}.`
                : 'Calendario propio, retratos, semblanzas y oraciones de nuestra familia religiosa.'
            }
          </p>
          <span class="charism-feature-cta">Explorar galería y oraciones →</span>
        </div>
      </section>

      <section class="charism-feature-card" id="fuentes-open-signo" role="button" tabindex="0">
        <div class="charism-signum-box">
          <img src="./icons/signum.svg" alt="El Signo Pasionista" />
        </div>
        <div class="charism-feature-body">
          <div class="charism-feature-kicker">✝ Emblema de la Congregación</div>
          <h3 class="charism-feature-title">El Signo Pasionista</h3>
          <p class="charism-feature-desc">
            Recorrido interactivo por el corazón negro, la cruz blanca, los tres clavos, la inscripción y las ramas de palma y olivo.
          </p>
          <span class="charism-feature-cta">Explorar cada símbolo →</span>
        </div>
      </section>
    `;
  } else if (tab === 'provincia' && com) {
    const prov = com.provincia;
    const voc = prov.vocaciones;
    bodyHtml = `
      <article class="colophon-card">
        <div class="block-kicker">Nuestra Provincia · México y RD</div>
        <h3 class="block-title">${esc(prov.nombre)}</h3>
        <p class="prayer-text" style="font-style:italic;color:var(--gold-soft);margin-bottom:8px;">${esc(prov.lema)}</p>
        <p class="prayer-text">${esc(prov.resumen)}</p>
        <div class="contact-offline-box">
          <strong>Vocaciones y contacto:</strong><br/>
          Correo: ${esc(voc.contactoOffline.correo)}<br/>
          Tel.: ${esc(voc.contactoOffline.telefono)}<br/>
          ${esc(voc.contactoOffline.direccion)}
        </div>
        <div class="web-links">
          ${(prov.enlaces || [])
            .map(
              (l) =>
                `<a class="web-chip ${l.icono ? `is-${esc(l.icono)}` : ''}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${renderSocialIcon(l.icono)}<span>${esc(l.nombre)}</span> ↗</a>`
            )
            .join('')}
        </div>
      </article>

      <div class="prayer-block">
        <div class="block-kicker">Pastoral Vocacional</div>
        <h3 class="block-title">${esc(voc.titulo)}</h3>
        <p class="prayer-text" style="font-size:0.94rem;">${esc(voc.texto)}</p>
        ${
          voc.enlaces?.length
            ? `<div class="web-links">
                ${voc.enlaces
                  .map(
                    (l) =>
                      `<a class="web-chip ${l.icono ? `is-${esc(l.icono)}` : ''}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${renderSocialIcon(l.icono)}<span>${esc(l.nombre)}</span> ↗</a>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>

      <h3 class="cat-heading">Familia Pasionista</h3>
      ${com.familiaPasionista
        .map(
          (f) => `
        <article class="prayer-block">
          <div class="block-kicker">Vida religiosa pasionista</div>
          <h3 class="block-title">${esc(f.nombre)}</h3>
          <p class="prayer-text" style="font-size:0.94rem;">${esc(f.descripcion)}</p>
          <p class="rubric-line" style="font-style:normal;color:var(--text-muted);margin-top:8px;">${esc(f.ubicacion)}</p>
          ${
            f.enlaces?.length
              ? `<div class="web-links">
                  ${f.enlaces
                    .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
                    .join('')}
                </div>`
              : ''
          }
        </article>
      `
        )
        .join('')}
    `;
  } else if (tab === 'iglesia' && com) {
    const ss = com.santaSede;
    const enc = ss.enciclica;
    bodyHtml = `
      <article class="colophon-card">
        <div class="block-kicker">${esc(ss.kicker)}</div>
        <h3 class="block-title">${esc(ss.papa)}</h3>
        <p class="prayer-text">${esc(ss.intro)}</p>
        <div class="web-links">
          ${ss.enlaces
            .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
            .join('')}
        </div>
      </article>

      <article class="prayer-block">
        <div class="block-kicker">Magisterio reciente</div>
        <h3 class="block-title">${esc(enc.titulo)}</h3>
        <p class="rubric-line" style="margin:0 0 8px;">${esc(enc.fecha)} · ${esc(enc.tema)}</p>
        <p class="prayer-text" style="font-size:0.94rem;margin-bottom:12px;">${esc(enc.resumen)}</p>

        ${enc.capitulos
          .map(
            (cap, idx) => `
          <details class="chapter-acc" ${idx === 0 ? 'open' : ''}>
            <summary>
              <span class="chapter-num">${esc(cap.num)}</span>
              <span>${esc(cap.titulo)}</span>
            </summary>
            <p class="chapter-body">${esc(cap.ideas)}</p>
          </details>
        `
          )
          .join('')}

        <div class="note-box" style="margin:12px 0 0;">${esc(enc.notaExtra)}</div>
      </article>

      <h3 class="cat-heading">Iglesia en México y República Dominicana</h3>
      ${com.iglesiaLocal
        .map(
          (ig) => `
        <article class="prayer-block">
          <div class="block-kicker">Iglesia particular</div>
          <h3 class="block-title">${esc(ig.pais)}</h3>
          <p class="prayer-text" style="font-size:0.94rem;">${esc(ig.descripcion)}</p>
          <div class="web-links">
            ${ig.enlaces
              .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
              .join('')}
          </div>
        </article>
      `
        )
        .join('')}
    `;
  } else {
    const c = state.catalogo.creditos;
    const creditosHtml = c
      ? `
        <article class="colophon-card">
          <div class="block-kicker">Edición digital y comunidad</div>
          <h3 class="block-title">${esc(c.autor)}</h3>
          ${c.comunidad ? `<div class="community-pill">${esc(c.comunidad)}</div>` : ''}
          ${c.provincia ? `<p class="prayer-text" style="color:var(--gold-soft);font-size:0.84rem;margin-bottom:8px;">${esc(c.provincia)}</p>` : ''}
          <p class="prayer-text">${esc(c.rol)}.</p>
          <p class="prayer-text" style="margin-top:6px;opacity:0.88;">${esc(c.colaboracion)}.</p>
          <p class="prayer-text" style="margin-top:8px;font-style:italic;opacity:0.86;">${esc(c.nota)}</p>
          ${
            c.enlaces?.length
              ? `<div class="web-links">
                  ${c.enlaces
                    .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
                    .join('')}
                </div>`
              : ''
          }
          <div class="colophon-meta">
            <span>Versión ${esc(state.catalogo.version)}</span>
            <span>${esc(c.anio)} · Memoria de la Pasión</span>
          </div>
        </article>
      `
      : '';

    const fuentesHtml = state.catalogo.fuentes
      .map(
        (f) => `
        <div class="prayer-block">
          <div class="block-kicker">Fuente impresa</div>
          <h3 class="block-title">${esc(f.titulo)}</h3>
          <p class="prayer-text" style="font-size:0.94rem;">${esc(f.editorial)}</p>
          ${f.autor ? `<p class="rubric-line">${esc(f.autor)}</p>` : ''}
          ${
            f.enlaces?.length
              ? `<div class="web-links">
                  ${f.enlaces
                    .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
                    .join('')}
                </div>`
              : ''
          }
        </div>
      `
      )
      .join('');

    const sister = state.catalogo.appHermana;
    const sisterHtml = sister
      ? `
        <article class="prayer-block">
          <div class="block-kicker">${esc(sister.kicker || 'Aplicación hermana')}</div>
          <h3 class="block-title">${esc(sister.titulo)}</h3>
          <p class="prayer-text" style="font-size:0.94rem;">${esc(sister.descripcion)}</p>
          ${
            sister.enlaces?.length
              ? `<div class="web-links">
                  ${sister.enlaces
                    .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
                    .join('')}
                </div>`
              : ''
          }
        </article>
      `
      : '';

    bodyHtml = `
      ${creditosHtml}
      ${sisterHtml}
      <div style="margin-bottom:14px;">
        <button class="tour-launch-btn" id="fuentes-launch-tour">
          <span>✦ Recorrer guía interactiva del devocionario</span>
          <span>→</span>
        </button>
      </div>
      <div class="note-box">
        Este devocionario de bolsillo reúne prácticas tradicionales de la espiritualidad pasionista para acompañar la oración personal y comunitaria.
      </div>
      ${fuentesHtml}
      <div class="prayer-block">
        <div class="block-kicker">En tu teléfono</div>
        <h3 class="block-title">Cómo llevarlo en tu pantalla de inicio</h3>
        <p class="prayer-text" style="font-size:0.94rem;">
          En Android puedes tocar <strong>«Instalar aplicación»</strong> en el menú del navegador; en iPhone toca <strong>Compartir → Añadir a pantalla de inicio</strong>.
        </p>
      </div>
    `;
  }

  $root.innerHTML = `${tabsHtml}${bodyHtml}`;

  $root.querySelectorAll('[data-com-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.comunidadTab = btn.dataset.comTab;
      renderComunidad();
    });
  });

  const bindCharismCard = (id, hash) => {
    const el = document.getElementById(id);
    if (!el) return;
    const go = () => {
      vibrate(12);
      navegar(hash);
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  };

  bindCharismCard('fuentes-open-signo', '#signo');
  bindCharismCard('fuentes-open-santos', '#santos');
  bindCharismCard('fuentes-open-diario', '#diario');

  document.getElementById('fuentes-launch-tour')?.addEventListener('click', () => startTour());
}

// ---------------- Vista: Diario Espiritual de San Pablo de la Cruz ----------------

function getTodayDiarioEntry(entradas = []) {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const key = `${mm}-${dd}`;
  return entradas.find((e) => Array.isArray(e.fechasMatch) && e.fechasMatch.includes(key)) || null;
}

function saveDiarioLeidas() {
  localStorage.setItem(STORAGE.diarioLeidas, JSON.stringify([...state.diarioLeidas]));
}

function toggleDiarioLeida(id) {
  if (state.diarioLeidas.has(id)) {
    state.diarioLeidas.delete(id);
  } else {
    state.diarioLeidas.add(id);
  }
  saveDiarioLeidas();
}

async function renderDiarioView({ skipAutoTour = false } = {}) {
  state.vista = 'diario';
  if (!state.diarioData) {
    state.diarioData = await fetchJSON('./contenido/diario-espiritual.json');
  }
  const data = state.diarioData;
  const entradas = data.entradas || [];
  const todayEntry = getTodayDiarioEntry(entradas);

  if (state.diarioActivoId) {
    const idx = entradas.findIndex((e) => e.id === state.diarioActivoId);
    const e = idx >= 0 ? entradas[idx] : entradas[0];
    if (!e) {
      navegar('#diario');
      return;
    }

    state.diarioLastId = e.id;
    localStorage.setItem(STORAGE.diarioLast, e.id);

    setTopbar({
      kicker: `Diario Espiritual · ${e.diasRetiro}`,
      title: e.fechaCorta,
      showBack: true,
    });
    updateBottomNav('');

    const isRead = state.diarioLeidas.has(e.id);
    const isToday = todayEntry?.id === e.id;
    const prevEntry = idx > 0 ? entradas[idx - 1] : null;
    const nextEntry = idx < entradas.length - 1 ? entradas[idx + 1] : null;
    const diarioAudioId = `diario-${e.id}`;
    const activeHere = audioCtrl.isActive() && audioCtrl.getDevocionId() === diarioAudioId;
    const playingHere = activeHere && audioCtrl.isPlaying();

    $root.innerHTML = `
      <header class="reader-header">
        <div class="diario-entry-meta">
          <span class="daily-day-pill ${isToday ? 'is-today-pill' : ''}">${isToday ? '✝ Hoy en el retiro · ' : ''}${esc(e.diasRetiro)}</span>
          <span class="daily-day-pill">${esc(e.tema)}</span>
        </div>
        <h2 class="reader-title">${esc(e.titulo)}</h2>
        <p class="reader-subtitle">${esc(e.fecha)}</p>
        <!-- Lectura serena con voz neuronal sincronizada párrafo a párrafo -->
        <div class="reader-action-bar">
          <button class="listen-btn has-recorded ${playingHere ? 'is-playing' : ''}" id="reader-listen-btn">
            <span id="reader-listen-icon">${playingHere ? '❚❚' : '▶'}</span>
            <span id="reader-listen-text">${playingHere ? 'Pausar lectura' : activeHere ? 'Continuar lectura' : 'Escuchar jornada'}</span>
          </button>
        </div>
      </header>

      <div class="stanza diario-quote-callout">${esc(e.fraseDestacada)}</div>

      <article class="prayer-block diario-reading-card">
        <div class="block-kicker">${esc(data.autor)} · Retiro en San Carlos de Castellazzo</div>
        ${e.parrafos.map((p, pIdx) => `<p class="prayer-text diario-paragraph" id="diario-p-${pIdx}">${esc(p)}</p>`).join('')}
      </article>

      <div class="diario-read-action">
        <button class="diario-mark-btn ${isRead ? 'is-read' : ''}" id="diario-toggle-read">
          ${isRead ? '✓ Jornada marcada como leída' : '○ Marcar esta jornada como leída'}
        </button>
      </div>

      <div class="vc-nav-bar">
        <button class="tour-btn-sec" id="diario-prev" ${prevEntry ? '' : 'disabled'}>← Anterior</button>
        <button class="reset-btn" id="diario-index">Índice (40 días)</button>
        <button class="tour-btn-pri" id="diario-next" ${nextEntry ? '' : 'disabled'}>Siguiente →</button>
      </div>

      <footer class="source-footer">
        <strong>Fuente:</strong> ${esc(data.fuente)}
      </footer>
    `;

    window.scrollTo({ top: 0, behavior: 'instant' });

    document.getElementById('reader-listen-btn')?.addEventListener('click', () => {
      vibrate(12);
      stopQuoteAudio();
      if (audioCtrl.isActive() && audioCtrl.getDevocionId() === diarioAudioId) {
        audioCtrl.togglePlayPause();
      } else {
        audioCtrl.start(
          {
            id: diarioAudioId,
            tipo: 'diario',
            entryId: e.id,
            titulo: `Diario Espiritual · ${e.fechaCorta}`,
            diasRetiro: e.diasRetiro,
            fechaCorta: e.fechaCorta,
            parrafos: e.parrafos,
          },
          {}
        );
      }
    });

    document.getElementById('diario-toggle-read')?.addEventListener('click', () => {
      vibrate(14);
      toggleDiarioLeida(e.id);
      const nowRead = state.diarioLeidas.has(e.id);
      const btn = document.getElementById('diario-toggle-read');
      if (btn) {
        btn.classList.toggle('is-read', nowRead);
        btn.textContent = nowRead
          ? '✓ Jornada marcada como leída'
          : '○ Marcar esta jornada como leída';
      }
    });
    document.getElementById('diario-prev')?.addEventListener('click', () => {
      if (!prevEntry) return;
      navegar(`#diario/${prevEntry.id}`);
    });
    document.getElementById('diario-next')?.addEventListener('click', () => {
      if (!nextEntry) return;
      navegar(`#diario/${nextEntry.id}`);
    });
    document.getElementById('diario-index')?.addEventListener('click', () => {
      navegar('#diario');
    });
    return;
  }

  setTopbar({
    kicker: 'Conocimiento del Carisma',
    title: data.titulo,
    showBack: true,
  });
  updateBottomNav('');

  const filtro = state.diarioFiltro || 'todos';
  const filtered = entradas.filter((e) => (filtro === 'todos' ? true : e.mes === filtro));

  const lastEntry = state.diarioLastId ? entradas.find((e) => e.id === state.diarioLastId) : null;
  const nextUnread = entradas.find((e) => !state.diarioLeidas.has(e.id)) || entradas[0];
  const featured = todayEntry || lastEntry || nextUnread;
  const featuredKicker = todayEntry
    ? `✝ Hoy en el retiro de 1720 · ${todayEntry.diasRetiro} (${todayEntry.fechaCorta})`
    : lastEntry
    ? `❦ Continuar lectura · ${lastEntry.diasRetiro} (${lastEntry.fechaCorta})`
    : `❦ Comenzar el retiro · ${featured.diasRetiro} (${featured.fechaCorta})`;

  const demoReadExtra = state.tourDemoDiarioId && !state.diarioLeidas.has(state.tourDemoDiarioId) ? 1 : 0;
  const readCount = state.diarioLeidas.size + demoReadExtra;
  const pct = entradas.length ? Math.round((readCount / entradas.length) * 100) : 0;

  $root.innerHTML = `
    <header class="reader-header">
      <div class="diario-epigraph">${esc(data.epigrafe)}</div>
      <h2 class="reader-title">${esc(data.titulo)}</h2>
      <p class="reader-subtitle">${esc(data.subtitulo)}</p>
    </header>

    <div style="display:flex;justify-content:flex-end;margin:-6px 0 12px;">
      <button class="mini-guide-btn" id="diario-guide-btn">✦ Cómo usar el Diario</button>
    </div>

    ${
      featured
        ? `
      <section class="diario-featured-card ${todayEntry ? 'is-today' : ''}" data-open-diario="${esc(featured.id)}" role="button" tabindex="0">
        <div class="diario-featured-kicker">${esc(featuredKicker)}</div>
        <h3 class="diario-featured-title">${esc(featured.titulo)}</h3>
        <p class="diario-featured-quote">${esc(featured.fraseDestacada)}</p>
        <span class="feast-cta">Leer esta jornada →</span>
      </section>
    `
        : ''
    }

    <details class="encyclical-item diario-intro-box" id="diario-intro-details">
      <summary>
        <span class="encyclical-num">1720</span>
        <span class="encyclical-title">Historia del retiro en San Carlos de Castellazzo</span>
      </summary>
      <p class="prayer-text" style="font-size:0.9rem;margin-top:8px;">${esc(data.introduccion)}</p>
      <p class="rubric-line" style="font-style:normal;color:var(--text-muted);margin-top:8px;">${esc(data.notaEditorial)}</p>
    </details>

    <div class="diario-progress-card" id="diario-progress-card">
      <div class="diario-progress-top">
        <span>Progreso de lectura · <strong>${readCount} de ${entradas.length}</strong> jornadas${demoReadExtra ? ' <span class="intention-sample-badge" style="margin-left:4px;">Ejemplo</span>' : ''}</span>
        ${state.diarioLeidas.size > 0 ? '<button class="reset-btn" id="diario-reset-progress">Reiniciar</button>' : ''}
      </div>
      <div class="diario-progress-bar" aria-hidden="true">
        <div class="diario-progress-fill" style="transform:scaleX(${(pct / 100).toFixed(4)})"></div>
      </div>
    </div>

    <div class="saints-filter-row" id="diario-filter-row">
      <button class="day-pill ${filtro === 'todos' ? 'active' : ''}" data-diario-filter="todos">Todos (${entradas.length})</button>
      <button class="day-pill ${filtro === 'noviembre' ? 'active' : ''}" data-diario-filter="noviembre">Noviembre</button>
      <button class="day-pill ${filtro === 'diciembre' ? 'active' : ''}" data-diario-filter="diciembre">Diciembre</button>
      <button class="day-pill ${filtro === 'enero' ? 'active' : ''}" data-diario-filter="enero">1 de enero</button>
    </div>

    <div class="diario-list">
      ${filtered
        .map((e) => {
          const isDemoRead = !state.diarioLeidas.has(e.id) && state.tourDemoDiarioId === e.id;
          const isRead = state.diarioLeidas.has(e.id) || isDemoRead;
          const isToday = todayEntry?.id === e.id;
          return `
            <button class="diario-row ${isRead ? 'is-read' : ''} ${isDemoRead ? 'is-sample' : ''} ${isToday ? 'is-today' : ''}" data-open-diario="${esc(e.id)}">
              <div class="diario-row-date">
                <span class="diario-row-day">${esc(e.fechaCorta)}</span>
                <span class="diario-row-num">${esc(e.diasRetiro)}</span>
              </div>
              <div class="diario-row-body">
                <span class="diario-row-title">${esc(e.titulo)}${isDemoRead ? ' <span class="intention-sample-badge">Ejemplo</span>' : ''}</span>
                <span class="diario-row-sub">${isToday ? '✝ Hoy en el retiro · ' : ''}${esc(e.tema)}</span>
              </div>
              <span class="diario-row-mark" aria-hidden="true">${isRead ? '✓' : '›'}</span>
            </button>
          `;
        })
        .join('')}
    </div>

    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(data.fuente)}
    </footer>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });

  document.getElementById('diario-guide-btn')?.addEventListener('click', () => {
    vibrate(12);
    startSectionTour('diario');
  });

  $root.querySelectorAll('[data-diario-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.diarioFiltro = btn.dataset.diarioFilter;
      renderDiarioView();
    });
  });

  document.getElementById('diario-reset-progress')?.addEventListener('click', () => {
    vibrate(12);
    state.diarioLeidas.clear();
    saveDiarioLeidas();
    renderDiarioView();
  });

  $root.querySelectorAll('[data-open-diario]').forEach((el) => {
    const open = () => {
      vibrate(12);
      navegar(`#diario/${el.dataset.openDiario}`);
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        open();
      }
    });
  });
}

// ---------------- Vista: Santos y Beatos Pasionistas ----------------

async function renderSantosView() {
  state.vista = 'santos';
  if (!state.santosData) {
    state.santosData = await fetchJSON('./contenido/santos-pasionistas.json');
  }
  const data = state.santosData;
  const list = data.santos || [];
  const todaySaint = getTodaySaint();

  if (state.santoActivoId) {
    const idx = list.findIndex((s) => s.id === state.santoActivoId);
    const s = idx >= 0 ? list[idx] : list[0];
    if (!s) {
      navegar('#santos');
      return;
    }

    setTopbar({
      kicker: 'Santos y Beatos Pasionistas',
      title: s.nombre,
      showBack: true,
    });
    updateBottomNav('');

    const prevSaint = list[(idx - 1 + list.length) % list.length];
    const nextSaint = list[(idx + 1) % list.length];

    $root.innerHTML = `
      <header class="reader-header" style="text-align:center;">
        <h2 class="reader-title">${esc(s.nombre)}</h2>
        <p class="reader-subtitle">${esc(s.apelativo)}</p>
      </header>

      <figure class="saint-hero-frame" id="saint-open-lightbox" title="Toca para ampliar">
        <img class="saint-hero-img" src="${esc(s.imagen)}" alt="${esc(s.nombre)}" />
        <span class="vc-mosaic-zoom">Ampliar ⤢</span>
      </figure>

      <div class="saint-meta-pills">
        <span class="daily-day-pill">${esc(s.categoria)}</span>
        <span class="daily-day-pill">${esc(s.fechaEtiqueta)}</span>
        <span class="daily-day-pill">${esc(s.fechasVida)}</span>
      </div>

      <article class="prayer-block">
        <div class="block-kicker">Testimonio pasionista</div>
        <p class="prayer-text">${esc(s.semblanza)}</p>
        <div class="stanza" style="margin-top:12px;">${esc(s.frase)}</div>
      </article>

      <article class="prayer-block">
        <div class="block-kicker">Oración</div>
        <p class="prayer-text">${esc(s.oracion)}</p>
      </article>

      <div class="vc-nav-bar">
        <button class="tour-btn-sec" id="saint-prev">← Anterior</button>
        <button class="reset-btn" id="saint-all">Ver los ${list.length}</button>
        <button class="tour-btn-pri" id="saint-next">Siguiente →</button>
      </div>

      <footer class="source-footer">
        <strong>Referencia:</strong> ${esc(data.fuente)}
      </footer>
    `;

    window.scrollTo({ top: 0, behavior: 'instant' });

    document.getElementById('saint-open-lightbox')?.addEventListener('click', () => {
      openMosaicLightbox(s.imagen, `${s.nombre} · ${s.fechaEtiqueta}`, 'Familia Pasionista');
    });
    document.getElementById('saint-prev')?.addEventListener('click', () => {
      navegar(`#santos/${prevSaint.id}`);
    });
    document.getElementById('saint-next')?.addEventListener('click', () => {
      navegar(`#santos/${nextSaint.id}`);
    });
    document.getElementById('saint-all')?.addEventListener('click', () => {
      navegar('#santos');
    });
    return;
  }

  setTopbar({
    kicker: 'Conocimiento del Carisma',
    title: data.titulo,
    showBack: true,
  });
  updateBottomNav('');

  const featured = todaySaint || getNextUpcomingSaint();
  const filtro = state.santosFiltro || 'todos';
  const filtered = list.filter((s) => {
    if (filtro === 'santos') return s.categoria === 'Santo' || s.categoria === 'Patrona';
    if (filtro === 'beatos') return s.categoria === 'Beato';
    return true;
  });

  $root.innerHTML = `
    <header class="reader-header">
      <h2 class="reader-title">${esc(data.titulo)}</h2>
      <p class="reader-subtitle">${esc(data.subtitulo)}</p>
    </header>

    ${
      featured
        ? `
      <section class="feast-card" data-open-saint="${esc(featured.id)}" role="button" tabindex="0">
        <img class="feast-thumb" src="${esc(featured.imagen)}" alt="${esc(featured.nombre)}" />
        <div class="feast-info">
          <div class="feast-kicker">${todaySaint ? '✝ Fiesta de hoy' : '◷ Próxima fiesta en el calendario'} · ${esc(featured.fechaEtiqueta.split('(')[0].trim())}</div>
          <h3 class="feast-title">${esc(featured.nombre)}</h3>
          <p class="feast-sub">${esc(featured.resumenCorto)}</p>
          <span class="feast-cta">Leer ficha y oración →</span>
        </div>
      </section>
    `
        : ''
    }

    <div class="saints-filter-row">
      <button class="day-pill ${filtro === 'todos' ? 'active' : ''}" data-saint-filter="todos">Todos (${list.length})</button>
      <button class="day-pill ${filtro === 'santos' ? 'active' : ''}" data-saint-filter="santos">Santos y Patrona</button>
      <button class="day-pill ${filtro === 'beatos' ? 'active' : ''}" data-saint-filter="beatos">Beatos</button>
    </div>

    <div class="saints-grid">
      ${filtered
        .map(
          (s) => `
        <button class="saint-card ${todaySaint?.id === s.id ? 'is-today' : ''}" data-open-saint="${esc(s.id)}">
          <img class="saint-card-img" src="${esc(s.imagen)}" alt="${esc(s.nombre)}" loading="lazy" />
          <span class="saint-card-date">${esc(s.fechaEtiqueta.split('(')[0].trim())}</span>
          <span class="saint-card-name">${esc(s.nombre)}</span>
        </button>
      `
        )
        .join('')}
    </div>

    <footer class="source-footer">
      <strong>Referencia:</strong> ${esc(data.fuente)}
    </footer>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });

  $root.querySelectorAll('[data-saint-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.santosFiltro = btn.dataset.saintFilter;
      renderSantosView();
    });
  });

  $root.querySelectorAll('[data-open-saint]').forEach((el) => {
    const open = () => {
      vibrate(12);
      navegar(`#santos/${el.dataset.openSaint}`);
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}

// ---------------- Vista: Conocimiento del Carisma (El Signo Pasionista) ----------------

async function renderSignoView({ skipAutoTour = false } = {}) {
  state.vista = 'signo';
  if (!state.signoData) {
    state.signoData = await fetchJSON('./contenido/signo-pasionista.json');
  }
  const data = state.signoData;
  const elems = data.elementos;
  const activeIdx = Math.max(0, elems.findIndex((e) => e.id === state.signoActivoId));
  const active = elems[activeIdx] || elems[0];
  state.signoActivoId = active.id;
  state.signoVistos.add(active.id);

  setTopbar({
    kicker: 'Conocimiento del Carisma',
    title: data.titulo,
    showBack: true,
  });
  updateBottomNav('');

  const cls = (id) => `signum-part ${active.id === id ? 'is-active' : ''}`;

  $root.innerHTML = `
    <header class="reader-header">
      <h2 class="reader-title">${esc(data.titulo)}</h2>
      <p class="reader-subtitle">${esc(data.subtitulo)}</p>
    </header>

    <div style="display:flex;justify-content:flex-end;margin:-6px 0 10px;">
      <button class="mini-guide-btn" id="signo-guide-btn">✦ Cómo explorar el Signo</button>
    </div>

    <section class="signum-stage" id="signum-stage">
      <div class="signum-stage-hint">Toca directamente cualquier parte del escudo o elige abajo</div>
      <svg class="signum-svg has-selection" viewBox="0 0 260 270" role="img" aria-label="Signo Pasionista interactivo">
        <defs>
          <linearGradient id="sgGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F2CE74"/>
            <stop offset="100%" stop-color="#B98426"/>
          </linearGradient>
        </defs>

        <!-- 1. Rama de Olivo (izquierda) -->
        <g class="${cls('olivo')}" data-signo-part="olivo" role="button" tabindex="0" aria-label="Rama de Olivo">
          <path d="M126 248 C72 238 30 198 26 140 C24 114 34 88 52 70" fill="none" stroke="url(#sgGold)" stroke-width="3.5" stroke-linecap="round"/>
          <!-- Hojas de olivo estilizadas -->
          <ellipse cx="44" cy="84" rx="11" ry="4.5" transform="rotate(-35 44 84)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="32" cy="110" rx="12" ry="4.5" transform="rotate(-15 32 110)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="26" cy="138" rx="12" ry="4.8" transform="rotate(8 26 138)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="34" cy="168" rx="12" ry="4.8" transform="rotate(28 34 168)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="52" cy="198" rx="12" ry="4.8" transform="rotate(42 52 198)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="78" cy="224" rx="12" ry="4.8" transform="rotate(28 78 224)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <ellipse cx="106" cy="240" rx="11" ry="4.5" transform="rotate(14 106 240)" fill="#8FA368" stroke="#E8BE5E" stroke-width="1"/>
          <!-- Área táctil amplia -->
          <path d="M124 252 C60 242 18 198 16 138 C16 108 28 80 48 64 L66 78 C46 98 42 124 44 146 C48 190 80 222 126 236 Z" fill="transparent"/>
        </g>

        <!-- 2. Rama de Palma (derecha) -->
        <g class="${cls('palma')}" data-signo-part="palma" role="button" tabindex="0" aria-label="Rama de Palma">
          <path d="M134 248 C188 238 230 198 234 140 C236 114 226 88 208 70" fill="none" stroke="url(#sgGold)" stroke-width="3.5" stroke-linecap="round"/>
          <!-- Foliolos de palma estilizados -->
          <path d="M214 78 L234 62 M224 96 L246 84 M230 116 L252 108 M233 138 L254 136 M230 162 L250 166 M222 184 L240 194 M208 206 L224 220 M188 224 L200 240 M162 238 L170 252" stroke="#D8B059" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M212 80 L196 68 M222 100 L204 92 M228 122 L210 118 M228 148 L210 148 M220 174 L202 178 M204 198 L188 204" stroke="#B68B3A" stroke-width="2.4" stroke-linecap="round"/>
          <!-- Área táctil amplia -->
          <path d="M136 252 C200 242 242 198 244 138 C244 108 232 80 212 64 L194 78 C214 98 218 124 216 146 C212 190 180 222 134 236 Z" fill="transparent"/>
        </g>

        <!-- 3. Corazón negro del hábito -->
        <g class="${cls('corazon')}" data-signo-part="corazon" role="button" tabindex="0" aria-label="El Corazón negro">
          <path d="M130 236 C130 236 62 192 62 138 C62 107 87 86 114 93 C122 95 127 100 130 105 C133 100 138 95 146 93 C173 86 198 107 198 138 C198 192 130 236 130 236 Z"
                fill="#14100F" stroke="#FAF3E6" stroke-width="5"/>
          <path d="M130 226 C130 226 71 187 71 138 C71 113 91 96 114 102 C122 104 127 108 130 113 C133 108 138 104 146 102 C169 96 189 113 189 138 C189 187 130 226 130 226 Z"
                fill="none" stroke="url(#sgGold)" stroke-width="1.8"/>
        </g>

        <!-- 4. Cruz blanca superior -->
        <g class="${cls('cruz')}" data-signo-part="cruz" role="button" tabindex="0" aria-label="La Cruz blanca">
          <path d="M121 16 H139 V42 H164 V59 H139 V102 H121 V59 H96 V42 H121 Z"
                fill="#FAF3E6" stroke="#171312" stroke-width="2.5" stroke-linejoin="round"/>
          <!-- Área táctil ligeramente ampliada -->
          <rect x="90" y="10" width="80" height="94" fill="transparent"/>
        </g>

        <!-- 5. Inscripción JESU XPI PASSIO -->
        <g class="${cls('inscripcion')}" data-signo-part="inscripcion" role="button" tabindex="0" aria-label="Inscripción Jesu XPI Passio">
          <rect x="78" y="120" width="104" height="54" rx="8" fill="transparent"/>
          <text x="130" y="140" text-anchor="middle" fill="#FAF3E6" font-family="Georgia, serif" font-size="16.5" font-weight="700" letter-spacing="1.2">JESU XPI</text>
          <line x1="90" y1="148" x2="170" y2="148" stroke="url(#sgGold)" stroke-width="1.2"/>
          <text x="130" y="168" text-anchor="middle" fill="#FAF3E6" font-family="Georgia, serif" font-size="18.5" font-weight="700" letter-spacing="1.8">PASSIO</text>
        </g>

        <!-- 6. Los Tres Clavos -->
        <g class="${cls('clavos')}" data-signo-part="clavos" role="button" tabindex="0" aria-label="Los Tres Clavos">
          <rect x="102" y="176" width="56" height="44" rx="8" fill="transparent"/>
          <g stroke="#FAF3E6" stroke-width="3" stroke-linecap="round">
            <line x1="130" y1="181" x2="130" y2="212"/>
            <line x1="113" y1="187" x2="143" y2="208"/>
            <line x1="147" y1="187" x2="117" y2="208"/>
          </g>
          <circle cx="130" cy="181" r="3" fill="#F2CE74"/>
          <circle cx="113" cy="187" r="2.7" fill="#F2CE74"/>
          <circle cx="147" cy="187" r="2.7" fill="#F2CE74"/>
        </g>
      </svg>
      <div class="signum-progress">Explorados: ${state.signoVistos.size} de ${elems.length} elementos</div>
    </section>

    <div class="signum-chips">
      ${elems
        .map(
          (e) => `
        <button
          class="signum-chip ${e.id === active.id ? 'is-active' : ''} ${state.signoVistos.has(e.id) ? 'is-seen' : ''}"
          data-signo-part="${esc(e.id)}"
        >${esc(e.etiqueta)}</button>
      `
        )
        .join('')}
    </div>

    <article class="signum-detail-card" id="signum-detail-card">
      <div class="signum-detail-top">
        <div class="block-kicker" style="margin:0;">Elemento ${activeIdx + 1} de ${elems.length}</div>
        <button class="reset-btn" id="signo-scroll-top">↑ Ver escudo</button>
      </div>
      <h3 class="block-title">${esc(active.nombre)}</h3>
      <p class="signum-detail-lema">${esc(active.lema)}</p>
      <p class="prayer-text">${esc(active.significado)}</p>
      <div class="stanza" style="margin-top:11px;">${esc(active.cita)}</div>
      <div class="signum-detail-nav">
        <button class="tour-btn-sec" id="signo-prev">← Anterior</button>
        <button class="tour-btn-pri" id="signo-next">Siguiente elemento →</button>
      </div>
    </article>

    <article class="prayer-block">
      <div class="block-kicker">Historia</div>
      <h3 class="block-title">${esc(data.historia.titulo)}</h3>
      <p class="prayer-text">${esc(data.historia.texto)}</p>
    </article>
  `;

  $root.querySelectorAll('[data-signo-part]').forEach((el) => {
    const select = () => {
      state.signoActivoId = el.dataset.signoPart;
      vibrate(14);
      renderSignoView().then(() => {
        setTimeout(() => {
          const detail = document.getElementById('signum-detail-card');
          if (detail) detail.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 180);
      });
    };
    el.addEventListener('click', select);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
      }
    });
  });

  document.getElementById('signo-scroll-top')?.addEventListener('click', () => {
    const stage = document.getElementById('signum-stage');
    if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('signo-prev')?.addEventListener('click', () => {
    const prev = (activeIdx - 1 + elems.length) % elems.length;
    state.signoActivoId = elems[prev].id;
    vibrate(12);
    renderSignoView();
  });

  document.getElementById('signo-next')?.addEventListener('click', () => {
    const next = (activeIdx + 1) % elems.length;
    state.signoActivoId = elems[next].id;
    vibrate(12);
    renderSignoView({ skipAutoTour: true });
  });

  document.getElementById('signo-guide-btn')?.addEventListener('click', () => {
    vibrate(12);
    startSectionTour('signo');
  });
}

// ---------------- Vista: Lectura de Devoción ----------------

async function renderDevocion(id, opts = {}) {
  state.vista = 'devocion';
  state.devocionActual = id;
  state.readerIntentionsOpen = false;

  const data = await cargarDevocion(id);
  if (!data) {
    navegar('#inicio');
    return;
  }

  setTopbar({
    kicker: 'Memoria de la Pasión',
    title: data.titulo,
    showBack: !opts.fromTab,
  });
  updateBottomNav(opts.fromTab ? 'reloj' : '');

  if (data.tipo === 'reloj') {
    renderRelojView(data);
  } else if (data.tipo === 'corona') {
    renderCoronaView(data);
  } else if (data.tipo === 'viacrucis') {
    renderViacrucisView(data);
  } else if (data.tipo === 'grados') {
    renderGradosView(data);
  } else if (data.tipo === 'palabras') {
    renderPalabrasView(data);
  } else if (data.tipo === 'letania') {
    renderLetaniaView(data);
  } else if (data.tipo === 'poema') {
    renderPoemaView(data);
  }

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (state.autoPlayDevocion === id) {
    state.autoPlayDevocion = null;
    startDailyAutoplayWithVolumeCheck(id);
  }
}

function renderReaderHeader(data, { varianteId = null } = {}) {
  const isFav = state.favoritos.has(data.id);
  const activeHere = audioCtrl.isActive() && audioCtrl.getDevocionId() === data.id;
  const playingHere = activeHere && audioCtrl.isPlaying();
  const recorded = hasRecordedAudio(data, varianteId);

  return `
    <header class="reader-header">
      <div class="reader-header-top">
        <div>
          <h2 class="reader-title">${esc(data.titulo)}</h2>
          ${data.subtitulo ? `<p class="reader-subtitle">${esc(data.subtitulo)}</p>` : ''}
        </div>
        <button class="fav-btn ${isFav ? 'is-fav' : ''}" id="reader-fav-btn">
          <span>${isFav ? '★' : '☆'}</span>
          <span>${isFav ? 'Guardada' : 'Guardar'}</span>
        </button>
      </div>
      <!-- Reproducción guiada: diálogo en dos voces en letanías/viacrucis/grados/palabras; avanza cuentas, estaciones y texto automáticamente -->
      <div class="reader-action-bar">
        <button class="listen-btn ${recorded ? 'has-recorded' : ''} ${playingHere ? 'is-playing' : ''}" id="reader-listen-btn">
          <span id="reader-listen-icon">${playingHere ? '❚❚' : '▶'}</span>
          <span id="reader-listen-text">${
            playingHere
              ? data.tipo === 'reloj'
                ? 'Pausar'
                : 'Pausar oración'
              : activeHere
              ? data.tipo === 'reloj'
                ? 'Continuar'
                : 'Continuar oración'
              : data.tipo === 'reloj'
              ? 'Escuchar esta hora'
              : 'Escuchar oración'
          }</span>
        </button>
      </div>
      ${renderReaderIntentionsBar()}
    </header>
  `;
}

function getAudioContextFor(data) {
  if (!data) return {};
  if (data.tipo === 'corona') {
    const varianteId = state.showVariants
      ? state.varianteActiva[data.id] || data.variantes[0].id
      : data.variantes[0].id;
    const beadKey = `${data.id}_${varianteId}`;
    return { varianteId, diaActivo: state.diaActivo, beadMap: getBeadMap(beadKey) };
  }
  if (data.tipo === 'grados') {
    const varianteId = state.showVariants
      ? state.varianteActiva[data.id] || data.variantes[0].id
      : data.variantes[0].id;
    return { varianteId };
  }
  if (data.tipo === 'viacrucis') {
    return { vcPaso: state.vcPaso, beadMap: getBeadMap(data.id) };
  }
  if (data.tipo === 'palabras') {
    return { beadMap: getBeadMap(data.id) };
  }
  if (data.tipo === 'reloj') {
    return { relojHour: state.relojPreviewHour !== null ? state.relojPreviewHour : new Date().getHours() };
  }
  return {};
}

function bindReaderFav(id) {
  const btn = document.getElementById('reader-fav-btn');
  if (btn) {
    btn.addEventListener('click', () => {
      toggleFavorito(id);
      const isFav = state.favoritos.has(id);
      btn.classList.toggle('is-fav', isFav);
      btn.innerHTML = `<span>${isFav ? '★' : '☆'}</span><span>${isFav ? 'Guardada' : 'Guardar'}</span>`;
    });
  }

  const listenBtn = document.getElementById('reader-listen-btn');
  if (listenBtn) {
    listenBtn.addEventListener('click', () => {
      vibrate(14);
      const data = state.cacheDevociones.get(id) || (id === 'reloj-pasion' ? state.relojData : null);
      if (!data) return;
      if (audioCtrl.isActive() && audioCtrl.getDevocionId() === id) {
        audioCtrl.togglePlayPause();
      } else {
        audioCtrl.start(data, getAudioContextFor(data));
      }
    });
  }

  bindReaderIntentionsEvents();
}

function bindReaderIntentionsEvents() {
  const bar = document.getElementById('reader-intentions-bar');
  if (!bar) return;

  const rerenderBar = () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = renderReaderIntentionsBar().trim();
    const nextBar = tmp.firstElementChild;
    if (nextBar) {
      bar.replaceWith(nextBar);
      bindReaderIntentionsEvents();
    }
  };

  bar.querySelector('#reader-intentions-toggle')?.addEventListener('click', () => {
    state.readerIntentionsOpen = !state.readerIntentionsOpen;
    rerenderBar();
  });

  bar.querySelector('#reader-offer-all-btn')?.addEventListener('click', () => {
    offerAllActiveIntentionsToday();
    vibrate([16, 60, 22]);
    rerenderBar();
  });

  bar.querySelector('#reader-open-notebook-btn')?.addEventListener('click', () => {
    state.favoritosTab = 'intenciones';
    navegar('#intenciones');
  });
}

// ---------------- Controlador de reproducción sonora dinámica ----------------

function resyncNativeHourly({ requestPermission = false } = {}) {
  if (!isNativeAndroid()) return;
  syncNativeHourlyNotifications({
    enabled: state.hourlyNotify,
    mode: state.hourlyMode,
    untilMs: state.hourlyUntil,
    quiet: state.hourlyQuiet,
    relojData: state.relojData,
    requestPermission,
  });
}

function resyncNativeDaily({ requestPermission = false } = {}) {
  if (!isNativeAndroid()) return;
  syncNativeDailyNotification({
    enabled: state.dailyReminder,
    timeStr: state.dailyReminderTime,
    dailyDevotion: state.dailyDevotion,
    weeklyPlan: WEEKLY_PRAYER_PLAN,
    devociones: state.catalogo?.devociones || [],
    requestPermission,
  });
}

function handleNativeBackButton() {
  const lightbox = document.querySelector('.mosaic-lightbox');
  if (lightbox) {
    lightbox.remove();
    return true;
  }
  const setupLayer = document.getElementById('setup-layer');
  if (setupLayer && !setupLayer.hidden) {
    closeInitialSetup();
    return true;
  }
  if (tourState.active) {
    endTour();
    return true;
  }
  const openSheetEl = document.querySelector('.sheet-overlay:not([hidden])');
  if (openSheetEl?.id) {
    if (openSheetEl.id === 'settings-sheet') {
      const advView = document.getElementById('settings-view-advanced');
      if (advView && !advView.hidden) {
        setSettingsView('basic');
        return true;
      }
    }
    closeSheet(openSheetEl.id);
    return true;
  }
  if (state.vista === 'diario' && state.diarioActivoId) {
    navegar('#diario');
    return true;
  }
  if (state.vista === 'santos' && state.santoActivoId) {
    navegar('#santos');
    return true;
  }
  if (state.vista === 'diario' || state.vista === 'santos' || state.vista === 'signo') {
    state.comunidadTab = 'carisma';
    navegar('#comunidad');
    return true;
  }
  if (state.vista !== 'inicio') {
    navegar('#inicio');
    return true;
  }
  return false;
}

function isViewingActiveAudio() {
  const activeId = audioCtrl.getDevocionId();
  if (!activeId) return false;
  if (state.vista === 'devocion' && state.devocionActual === activeId) return true;
  if (state.vista === 'diario' && state.diarioActivoId && `diario-${state.diarioActivoId}` === activeId) return true;
  return false;
}

function getRouteForAudioId(id) {
  if (!id) return '#inicio';
  if (id.startsWith('diario-')) return `#diario/${id.slice('diario-'.length)}`;
  if (id === 'reloj-pasion') return '#reloj';
  return `#devocion/${id}`;
}

function updateAudioDockUI(st) {
  const dock = document.getElementById('audio-dock');
  if (!dock) return;

  const viewingActive = isViewingActiveAudio();
  dock.classList.toggle('is-visible', Boolean(st.active));
  dock.setAttribute('aria-hidden', String(!st.active));
  document.body.classList.toggle('has-audio-dock', Boolean(st.active));
  document.body.classList.toggle('audio-guided-lock', Boolean(st.active && st.playing && st.locked && viewingActive));

  const returnBtn = document.getElementById('audio-btn-return');
  if (returnBtn) returnBtn.hidden = !(st.active && !viewingActive);
  const infoEl = document.getElementById('audio-dock-info');
  if (infoEl) infoEl.classList.toggle('is-returnable', Boolean(st.active && !viewingActive));

  if (st.active) {
    const ratio = st.totalSteps ? Math.min(1, Math.max(0, (st.stepIdx + 1) / st.totalSteps)) : 0;
    document.getElementById('audio-dock-fill').style.transform = `scaleX(${ratio.toFixed(4)})`;
    document.getElementById('audio-dock-mode').textContent =
      st.devocionTitle || 'Escuchando';
    document.getElementById('audio-dock-count').textContent = `${st.stepIdx + 1} / ${st.totalSteps}`;
    document.getElementById('audio-dock-label').textContent = st.completed
      ? st.devocionTipo === 'diario'
        ? 'Lectura concluida · cerrando en un momento…'
        : 'Oración concluida · Amén'
      : st.pausedByMute
      ? 'En pausa · Volumen en silencio'
      : st.blockedAutoplay
      ? 'Toca ▶ para iniciar el audio'
      : st.currentStep?.label || st.devocionTitle || 'Oración guiada';
    document.getElementById('audio-btn-toggle').textContent = st.playing ? '❚❚' : '▶';
  }

  // Sincronizar opciones de audio dentro del menú de Ajustes (A)
  document.querySelectorAll('[data-set-audio-rate]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.setAudioRate) - st.rate) < 0.05);
  });
  document.querySelectorAll('[data-set-audio-ambient]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setAudioAmbient === st.ambient);
  });
  const chimeSetting = document.getElementById('toggle-audio-chime');
  if (chimeSetting) chimeSetting.checked = Boolean(st.chime);
  const lockSetting = document.getElementById('toggle-audio-lock');
  if (lockSetting) lockSetting.checked = Boolean(st.locked);

  const listenBtn = document.getElementById('reader-listen-btn');
  const currentTargetId =
    state.vista === 'diario' && state.diarioActivoId
      ? `diario-${state.diarioActivoId}`
      : state.devocionActual;
  if (listenBtn && st.devocionId === currentTargetId) {
    const isDiario = state.vista === 'diario';
    const isReloj = state.vista === 'devocion' && state.devocionActual === 'reloj-pasion';
    const icon = document.getElementById('reader-listen-icon');
    const txt = document.getElementById('reader-listen-text');
    listenBtn.classList.toggle('is-playing', Boolean(st.active && st.playing));
    if (icon) icon.textContent = st.active && st.playing ? '❚❚' : '▶';
    if (txt) {
      txt.textContent = st.active
        ? st.playing
          ? isDiario
            ? 'Pausar lectura'
            : isReloj
            ? 'Pausar'
            : 'Pausar oración'
          : isDiario
          ? 'Continuar lectura'
          : isReloj
          ? 'Continuar'
          : 'Continuar oración'
        : isDiario
        ? 'Escuchar jornada'
        : isReloj
        ? 'Escuchar esta hora'
        : 'Escuchar oración';
    }
  }
}

const audioCtrl = createAudioController({
  onStateChange: updateAudioDockUI,
  isCurrentViewVisible: isViewingActiveAudio,
  isHapticsEnabled: () => state.haptics,
  onMutedAutoPause() {
    showVolumeToast({ isMuted: true, paused: true });
  },

  onBeadSet(step, done, { silent = false } = {}) {
    const activeId = audioCtrl.getDevocionId();
    const data = state.cacheDevociones.get(activeId);
    if (!data || data.tipo !== 'corona') return;
    const varId = state.showVariants
      ? state.varianteActiva[data.id] || data.variantes[0].id
      : data.variantes[0].id;
    const variante = data.variantes.find((v) => v.id === varId) || data.variantes[0];
    const beadKey = `${data.id}_${variante.id}`;
    const beadMap = getBeadMap(beadKey);

    if (done) {
      beadMap[step.beadId] = true;
    } else {
      delete beadMap[step.beadId];
    }

    const allBeadIds = [];
    variante.misterios.forEach((_, idx) => {
      buildBeadListForMystery(data.cuentasPorMisterio, idx).forEach((b) => allBeadIds.push(b.id));
    });
    const cierreAm = data.cuentasPorMisterio.cierreAvemarias || 0;
    for (let i = 1; i <= cierreAm; i++) allBeadIds.push(`cierre_am${i}`);

    const coronaComplete = allBeadIds.length > 0 && allBeadIds.every((id) => beadMap[id]);
    saveBeadMap(beadKey, beadMap, { complete: coronaComplete });

    if (done) {
      if (step.revealStanzaAfter) {
        state.stanzaRevealIdx = step.mysteryIdx;
        if (!silent) vibrate([18, 70, 28]);
      } else if (step.isCierreBead && cierreAm > 0) {
        const cierreDone = Array.from({ length: cierreAm }, (_, i) => `cierre_am${i + 1}`).every((k) => beadMap[k]);
        if (cierreDone) {
          state.cierreDoneReveal = true;
          if (!silent) vibrate([20, 70, 32]);
        } else if (!silent) {
          vibrate(14);
        }
      } else if (!silent) {
        vibrate(14);
      }
    } else {
      if (step.revealStanzaAfter && state.stanzaRevealIdx === step.mysteryIdx) {
        state.stanzaRevealIdx = null;
      }
      if (step.isCierreBead) {
        state.cierreDoneReveal = false;
      }
    }
    if (isViewingActiveAudio()) {
      renderCoronaView(data);
      audioCtrl.reapplyHighlight();
    }
  },

  onEnsureViacrucisPaso(paso) {
    const data = state.cacheDevociones.get('viacrucis');
    if (!data) return;
    if (state.vcVistaGrid || state.vcPaso !== paso) {
      state.vcVistaGrid = false;
      state.vcPaso = paso;
      if (isViewingActiveAudio()) {
        renderViacrucisView(data);
      }
    }
  },

  onVcBeadSet(step, done, { silent = false } = {}) {
    const data = state.cacheDevociones.get('viacrucis');
    if (!data) return;
    const beadMap = getBeadMap(data.id);
    if (done) beadMap[step.vcBeadId] = true;
    else delete beadMap[step.vcBeadId];

    const vcComplete = data.estaciones.every((e) =>
      Boolean(beadMap[`e${e.numero}_pn`] && beadMap[`e${e.numero}_am`] && beadMap[`e${e.numero}_gl`])
    );
    saveBeadMap(data.id, beadMap, { complete: vcComplete });
    if (done && !silent) vibrate(14);
    if (isViewingActiveAudio()) {
      renderViacrucisView(data);
      audioCtrl.reapplyHighlight();
    }
  },

  onPalabraSet(idx, done, { silent = false } = {}) {
    const data = state.cacheDevociones.get('siete-palabras');
    if (!data) return;
    const beadMap = getBeadMap(data.id);
    if (done) beadMap[`p${idx}`] = true;
    else delete beadMap[`p${idx}`];

    const wordsComplete = data.palabras.every((_, i) => Boolean(beadMap[`p${i}`]));
    saveBeadMap(data.id, beadMap, { complete: wordsComplete });
    state.stanzaRevealIdx = done ? idx : state.stanzaRevealIdx === idx ? null : state.stanzaRevealIdx;
    if (done && !silent) vibrate([16, 60, 24]);
    if (isViewingActiveAudio()) {
      renderPalabrasView(data);
      audioCtrl.reapplyHighlight();
    }
  },

  onEnsureReveal({ mysteryIdx, palabraIdx, cierre } = {}) {
    const activeId = audioCtrl.getDevocionId();
    const data = state.cacheDevociones.get(activeId);
    if (!data) return;
    if (typeof mysteryIdx === 'number' && data.tipo === 'corona') {
      if (state.stanzaRevealIdx !== mysteryIdx) {
        state.stanzaRevealIdx = mysteryIdx;
        if (isViewingActiveAudio()) renderCoronaView(data);
      }
    } else if (cierre && data.tipo === 'corona') {
      if (!state.cierreDoneReveal) {
        state.cierreDoneReveal = true;
        if (isViewingActiveAudio()) renderCoronaView(data);
      }
    } else if (typeof palabraIdx === 'number' && data.tipo === 'palabras') {
      if (state.stanzaRevealIdx !== palabraIdx) {
        state.stanzaRevealIdx = palabraIdx;
        if (isViewingActiveAudio()) renderPalabrasView(data);
      }
    }
  },

  onClearReveal() {
    state.stanzaRevealIdx = null;
    const activeId = audioCtrl.getDevocionId();
    const data = state.cacheDevociones.get(activeId);
    if (!data || !isViewingActiveAudio()) return;
    if (data.tipo === 'corona') renderCoronaView(data);
    else if (data.tipo === 'palabras') renderPalabrasView(data);
    audioCtrl.reapplyHighlight();
  },

  onDiarioComplete(entryId) {
    if (!entryId) return;
    if (!state.diarioLeidas.has(entryId)) {
      state.diarioLeidas.add(entryId);
      saveDiarioLeidas();
    }
    const btn = document.getElementById('diario-toggle-read');
    if (btn) {
      btn.classList.add('is-read');
      btn.textContent = '✓ Jornada marcada como leída';
    }
  },

  onPlaybackComplete({ devocionId, tipo } = {}) {
    const targetId = devocionId || state.devocionActual;
    const data = targetId ? state.cacheDevociones.get(targetId) : null;
    const viewingThis = state.vista === 'devocion' && state.devocionActual === targetId;
    if (data) {
      if (tipo === 'corona' || data.tipo === 'corona') {
        const varId = state.showVariants
          ? state.varianteActiva[data.id] || data.variantes[0].id
          : data.variantes[0].id;
        const variante = data.variantes.find((v) => v.id === varId) || data.variantes[0];
        const beadKey = `${data.id}_${variante.id}`;
        saveBeadMap(beadKey, {}, { complete: false });
        state.stanzaRevealIdx = null;
        state.cierreDoneReveal = false;
        if (viewingThis) renderCoronaView(data);
      } else if (tipo === 'viacrucis' || data.tipo === 'viacrucis') {
        saveBeadMap(data.id, {}, { complete: false });
        state.vcPaso = 0;
        state.vcVistaGrid = false;
        if (viewingThis) renderViacrucisView(data);
      } else if (tipo === 'palabras' || data.tipo === 'palabras') {
        saveBeadMap(data.id, {}, { complete: false });
        state.stanzaRevealIdx = null;
        if (viewingThis) renderPalabrasView(data);
      } else if (tipo === 'reloj' || data.tipo === 'reloj') {
        state.relojPreviewHour = null;
        if (viewingThis) renderRelojView(data);
      }
    }
    if (state.pendingFirstRunTour && !localStorage.getItem(STORAGE.tourPrefix + 'general')) {
      navegar('#inicio');
      return;
    }
    if (viewingThis) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  },
});

// ---------------- Renderizador: Reloj de la Pasión ----------------

function getRelojBgForHour(hora) {
  if (hora === 19 || hora === 20) return './imagenes/reloj/reloj-cena.webp';
  if (hora >= 21 && hora <= 23) return './imagenes/reloj/reloj-getsemani.webp';
  if (hora >= 0 && hora <= 5) return './imagenes/reloj/reloj-prision.webp';
  if (hora >= 6 && hora <= 10) return './imagenes/reloj/reloj-pretorio.webp';
  if (hora >= 11 && hora <= 16) return './imagenes/reloj/reloj-calvario.webp';
  return './imagenes/reloj/reloj-sepulcro.webp';
}

function renderRelojView(data) {
  checkHourlyExpiration();
  const now = new Date();
  const lit = getLiturgyState();
  const isNona = lit === 'hora-nona';
  const isViernes = lit === 'viernes';
  const h = now.getHours();
  const shownHour = state.relojPreviewHour !== null ? state.relojPreviewHour : h;
  const isPreview = state.relojPreviewHour !== null && state.relojPreviewHour !== h;
  const shown = data.horas.find((x) => x.hora === shownHour) || data.horas[0];
  const relojTexto = isPreview
    ? shown.etiqueta
    : `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const heroBg = getRelojBgForHour(shown.hora);

  const noche = data.horas.filter((x) => x.periodo === 'noche');
  const dia = data.horas.filter((x) => x.periodo === 'dia');

  const renderRows = (list) =>
    list
      .map(
        (x) => `
      <div class="hour-row ${x.hora === h ? 'is-now' : ''} ${isPreview && x.hora === shown.hora ? 'is-previewing' : ''}" data-hour-row="${x.hora}" ${x.hora === h ? 'id="current-hour-row"' : ''} role="button" tabindex="0" title="Toca para contemplar esta hora arriba">
        <span class="hour-time">${esc(x.etiqueta)}</span>
        <p class="hour-desc">
          ${esc(x.texto)}
          ${x.hora === 15 ? '<span class="nona-tag">✝ Hora Nona</span>' : ''}
        </p>
      </div>
    `
      )
      .join('');

  $root.innerHTML = `
    ${renderReaderHeader(data)}

    <section class="clock-hero" id="clock-hero">
      <img class="clock-hero-bg" src="${esc(heroBg)}" alt="" aria-hidden="true" />
      <div class="clock-hero-scrim" aria-hidden="true"></div>
      <div class="clock-hero-content">
        <div class="clock-now-pill">
          <span>${
            isPreview
              ? `Hora ${esc(relojTexto)}`
              : `${isNona ? '✝ Hora Nona · Viernes ' : isViernes ? 'Viernes de la Pasión · ' : 'Hora actual · '}${esc(relojTexto)}`
          }</span>
        </div>
        <p class="clock-now-mystery">${esc(shown.texto)}</p>
        <p class="clock-jaculatoria">${esc(data.jaculatoriaSugerida)}</p>
        ${isPreview ? '<button class="clock-back-now-btn" id="clock-back-now">↺ Volver a la hora actual</button>' : ''}
      </div>
    </section>

    <div style="display:flex;justify-content:flex-end;margin:-6px 0 12px;">
      <button class="mini-guide-btn" id="reloj-guide-btn">✦ Cómo usar el Reloj</button>
    </div>

    <div class="hourly-notify-card">
      <div class="setting-row">
        <div>
          <div class="setting-label">Aviso cada hora del Reloj</div>
          <div class="setting-hint" id="hourly-notify-status">${esc(formatHourlySummary())}</div>
        </div>
        <label class="switch">
          <input type="checkbox" id="toggle-hourly-notify" ${state.hourlyNotify ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>

      ${
        state.hourlyNotify
          ? `
        <div class="hourly-suboptions">
          <div>
            <div class="setting-label" style="font-size:0.78rem;margin-bottom:6px;">Duración del aviso</div>
            <div class="hourly-mode-pills">
              <button class="hourly-mode-btn ${state.hourlyMode === '24h' ? 'active' : ''}" data-hourly-mode="24h">Solo 24 h</button>
              <button class="hourly-mode-btn ${state.hourlyMode === 'viernes' ? 'active' : ''}" data-hourly-mode="viernes">Solo viernes</button>
              <button class="hourly-mode-btn ${state.hourlyMode === 'indefinido' ? 'active' : ''}" data-hourly-mode="indefinido">Indefinido</button>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label" style="font-size:0.8rem;">Respetar descanso nocturno</div>
              <div class="setting-hint">Silencia avisos entre 22:00 y 06:00 (desactívalo para vigilias)</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="toggle-hourly-quiet" ${state.hourlyQuiet ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>

          <div class="nona-notify-box">
            <div class="nona-notify-title">✝ Aviso solemne de la Hora Nona (Viernes 15:00)</div>
            <p class="nona-notify-desc">
              Los viernes a las 15:00 el aviso cambia a <strong>3 toques suaves de vibración</strong> (como tres campanadas) y una invitación al silencio ante Cristo en la Cruz (<em>Lc 23, 46</em>).
            </p>
          </div>
        </div>
      `
          : ''
      }

      <p class="hourly-notify-note">
        Al activarse dura por defecto <strong>24 horas</strong> para evitar molestias si se tocó por error.
      </p>
    </div>

    <div class="note-box">${esc(data.introduccion)}</div>

    <section class="cat-section">
      <h3 class="cat-heading">Horas de la noche (19:00 – 06:00)</h3>
      ${renderRows(noche)}
    </section>

    <section class="cat-section">
      <h3 class="cat-heading">Horas del día (07:00 – 18:00)</h3>
      ${renderRows(dia)}
    </section>

    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(data.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);

  const notifyToggle = document.getElementById('toggle-hourly-notify');
  if (notifyToggle) {
    notifyToggle.addEventListener('change', async (e) => {
      const wantOn = e.target.checked;
      if (!wantOn) {
        state.hourlyNotify = false;
        state.hourlyUntil = 0;
        localStorage.setItem(STORAGE.hourlyNotify, 'false');
        localStorage.removeItem(STORAGE.hourlyUntil);
        resyncNativeHourly();
        renderRelojView(data);
        return;
      }

      // Siempre activar por defecto en modo 24 horas (para no resultar molesto)
      state.hourlyNotify = true;
      state.hourlyMode = '24h';
      state.hourlyUntil = Date.now() + 24 * 60 * 60 * 1000;
      state.lastNotifiedHour = new Date().getHours();
      localStorage.setItem(STORAGE.hourlyNotify, 'true');
      localStorage.setItem(STORAGE.hourlyMode, '24h');
      localStorage.setItem(STORAGE.hourlyUntil, String(state.hourlyUntil));
      vibrate([16, 60, 24]);

      if (isNativeAndroid()) {
        resyncNativeHourly({ requestPermission: true });
      } else if ('Notification' in window && Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // continuar aunque no esté en HTTPS
        }
      }
      renderRelojView(data);
    });
  }

  $root.querySelectorAll('[data-hourly-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.hourlyMode = btn.dataset.hourlyMode;
      localStorage.setItem(STORAGE.hourlyMode, state.hourlyMode);
      if (state.hourlyMode === '24h') {
        state.hourlyUntil = Date.now() + 24 * 60 * 60 * 1000;
        localStorage.setItem(STORAGE.hourlyUntil, String(state.hourlyUntil));
      } else {
        state.hourlyUntil = 0;
        localStorage.removeItem(STORAGE.hourlyUntil);
      }
      vibrate(12);
      resyncNativeHourly();
      renderRelojView(data);
    });
  });

  const quietToggle = document.getElementById('toggle-hourly-quiet');
  if (quietToggle) {
    quietToggle.addEventListener('change', (e) => {
      state.hourlyQuiet = e.target.checked;
      localStorage.setItem(STORAGE.hourlyQuiet, String(state.hourlyQuiet));
      resyncNativeHourly();
      renderRelojView(data);
    });
  }

  document.getElementById('clock-back-now')?.addEventListener('click', () => {
    state.relojPreviewHour = null;
    renderRelojView(data);
  });

  $root.querySelectorAll('[data-hour-row]').forEach((row) => {
    const selectHour = () => {
      const hr = Number(row.dataset.hourRow);
      state.relojPreviewHour = hr === new Date().getHours() ? null : hr;
      renderRelojView(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    row.addEventListener('click', selectHour);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectHour();
      }
    });
  });

  document.getElementById('reloj-guide-btn')?.addEventListener('click', () => startSectionTour('reloj'));
  maybeAutoSectionTour('reloj');
}

// ---------------- Renderizador: Coronas (Cinco Llagas / Siete Dolores) ----------------

function buildBeadListForMystery(cfg, mIdx) {
  const list = [];
  if (cfg.tipo === 'cinco-llagas') {
    for (let i = 1; i <= cfg.glorias; i++) {
      list.push({ id: `m${mIdx}_g${i}`, label: `${i}`, title: `Gloria ${i} de 5`, medal: false });
    }
    list.push({ id: `m${mIdx}_am`, label: 'AM', title: 'Medalla: Avemaría y jaculatoria', medal: true });
  } else if (cfg.tipo === 'siete-dolores') {
    list.push({ id: `m${mIdx}_pn`, label: 'PN', title: 'Medalla del Dolor: Padrenuestro', medal: true });
    for (let i = 1; i <= cfg.avemarias; i++) {
      list.push({ id: `m${mIdx}_am${i}`, label: `${i}`, title: `Avemaría ${i} de 7`, medal: false });
    }
    list.push({ id: `m${mIdx}_gl`, label: 'Gl', title: 'Gloria al Padre', medal: true });
  }
  return list;
}

function renderRosaryStrand(beads, beadMap) {
  return beads
    .map((b, i) => {
      const link = i > 0 ? '<span class="rosary-chain-link" aria-hidden="true"></span>' : '';
      return `${link}<button
        class="bead-btn ${b.medal ? 'medal' : ''} ${beadMap[b.id] ? 'done' : ''}"
        data-bead-id="${esc(b.id)}"
        title="${esc(b.title)}"
        aria-label="${esc(b.title)}"
        aria-pressed="${beadMap[b.id] ? 'true' : 'false'}"
      >${esc(b.label)}</button>`;
    })
    .join('');
}

function renderCoronaView(data) {
  const activeVarId = state.showVariants
    ? state.varianteActiva[data.id] || data.variantes[0].id
    : data.variantes[0].id;
  const variante = data.variantes.find((v) => v.id === activeVarId) || data.variantes[0];
  if (variante.tieneDias && !state.diaActivo) {
    state.diaActivo = getSuggestedDay();
  }

  const beadKey = `${data.id}_${variante.id}`;
  const beadMap = getBeadMap(beadKey);

  // Calcular total de cuentas para barra de progreso
  const allBeadIds = [];
  variante.misterios.forEach((_, idx) => {
    buildBeadListForMystery(data.cuentasPorMisterio, idx).forEach((b) => allBeadIds.push(b.id));
  });
  if (data.cuentasPorMisterio.cierreAvemarias) {
    for (let i = 1; i <= data.cuentasPorMisterio.cierreAvemarias; i++) {
      allBeadIds.push(`cierre_am${i}`);
    }
  }
  const doneCount = allBeadIds.filter((bid) => beadMap[bid]).length;
  const pct = allBeadIds.length ? Math.round((doneCount / allBeadIds.length) * 100) : 0;

  const variantTabs =
    state.showVariants && data.variantes.length > 1
      ? `<div class="segmented">
          ${data.variantes
            .map(
              (v) =>
                `<button class="seg-btn ${v.id === variante.id ? 'active' : ''}" data-select-var="${esc(v.id)}">${esc(v.nombre)}</button>`
            )
            .join('')}
        </div>`
      : '';

  const dayTabs = variante.tieneDias
    ? `<div class="day-pills">
        ${variante.etiquetasDias
          .map(
            (d) =>
              `<button class="day-pill ${d.id === state.diaActivo ? 'active' : ''}" data-select-day="${esc(d.id)}">${esc(d.nombre)}</button>`
          )
          .join('')}
      </div>`
    : '';

  const firstMysteryLabel = variante.misterios[0]?.numero || 'Primer misterio';
  const inicioHtml = `
    <div class="prayer-block" id="corona-inicio">
      <div class="block-kicker">Inicio</div>
      ${variante.inicio
        .map((line) =>
          line.rol === 'Rubrica'
            ? `<p class="rubric-line">${esc(line.texto)}</p>`
            : `<div class="vr-row"><span class="vr-rol">${esc(line.rol)}</span><span>${esc(line.texto)}</span></div>`
        )
        .join('')}
      ${
        variante.estrofa
          ? `<div class="stanza">
              <strong style="font-style:normal;color:var(--rubric);">${esc(variante.estrofa.rol)}:</strong><br/>
              ${variante.estrofa.versos.map((v) => esc(v)).join('<br/>')}
            </div>`
          : ''
      }
      <div class="start-corona-row">
        <span class="crucifix-badge">✝ Rosario del hábito pasionista</span>
        <button class="start-corona-btn" id="btn-start-first-mystery">Ir a ${esc(firstMysteryLabel)} ↓</button>
      </div>
    </div>
  `;

  const misteriosHtml = variante.misterios
    .map((m, idx) => {
      const beads = buildBeadListForMystery(data.cuentasPorMisterio, idx);
      const allDone = beads.every((b) => beadMap[b.id]);

      const textoOracion = m.dias
        ? `<p class="prayer-text">${esc(m.base)} <strong>${esc(m.dias[state.diaActivo])}</strong></p>`
        : m.oracion
        ? `<p class="prayer-text">${esc(m.oracion)}</p>`
        : '';

      const isCompact = beads.length > 6;
      const showRevealHere = Boolean(allDone && state.stanzaRevealIdx === idx);
      const revealKicker = variante.estrofa
        ? 'Estrofa al concluir el Avemaría'
        : 'Jaculatoria al concluir el Dolor';
      const revealLines = variante.estrofa
        ? variante.estrofa.versos
        : ['¡Oh María, Madre de los Dolores,', 'ruega por nosotros!'];
      const nextLabel =
        idx < variante.misterios.length - 1
          ? `Continuar · ${variante.misterios[idx + 1].numero} ↓`
          : 'Ir a la Oración final ↓';

      return `
        <article class="prayer-block ${allDone ? 'is-complete' : ''}" id="mystery-${idx}">
          <div class="block-kicker">${esc(m.numero)}</div>
          <h3 class="block-title">${esc(m.titulo)}</h3>
          ${
            m.lectura
              ? `<div class="scripture-box">${esc(m.lectura)} ${m.cita ? `<span class="scripture-ref">(${esc(m.cita)})</span>` : ''}</div>`
              : ''
          }
          ${m.silencio ? `<span class="silence-tag">Breve silencio contemplativo</span>` : ''}
          ${textoOracion}
          <p class="rubric-line">${esc(variante.rubricaMisterio)}</p>
          <div class="bead-tray" data-tray="${idx}">
            <div class="rosary-strand ${isCompact ? 'compact-strand' : ''}">
              ${renderRosaryStrand(beads, beadMap)}
            </div>
            <div class="bead-controls-row">
              <span class="rosary-legend">
                ${
                  data.cuentasPorMisterio.tipo === 'cinco-llagas'
                    ? '5 Glorias · Medalla (Avemaría)'
                    : 'PN · 7 Avemarías · Gloria'
                }
              </span>
              ${allDone ? '' : `<button class="bead-tap-next" data-next-tray="${idx}">+ Cuenta</button>`}
            </div>
            ${
              showRevealHere
                ? `<div class="stanza-reveal" id="stanza-reveal-${idx}">
                    <div class="stanza-reveal-kicker">${esc(revealKicker)}</div>
                    <p class="stanza-reveal-verses">${revealLines.map((v) => esc(v)).join('<br/>')}</p>
                    <button class="stanza-next-btn" data-advance-from="${idx}">${esc(nextLabel)}</button>
                  </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  const cierreBeadsList = data.cuentasPorMisterio.cierreAvemarias
    ? Array.from({ length: data.cuentasPorMisterio.cierreAvemarias }, (_, i) => ({
        id: `cierre_am${i + 1}`,
        label: `AM${i + 1}`,
        title: `Avemaría final ${i + 1} de ${data.cuentasPorMisterio.cierreAvemarias}`,
        medal: false,
      }))
    : [];

  const cierreAllDone = cierreBeadsList.length > 0 && cierreBeadsList.every((b) => beadMap[b.id]);
  const cierreBeads = cierreBeadsList.length
    ? `<div class="bead-tray" data-cierre-tray="1">
        <div class="rosary-strand">
          ${renderRosaryStrand(cierreBeadsList, beadMap)}
        </div>
        ${
          cierreAllDone && state.cierreDoneReveal
            ? `<div class="stanza-reveal" id="stanza-reveal-cierre">
                <div class="stanza-reveal-kicker">Corona completada</div>
                <p class="stanza-reveal-verses" style="margin-bottom:0;">
                  Que la Pasión de Jesucristo esté siempre grabada en nuestros corazones. Amén.
                </p>
              </div>`
            : ''
        }
      </div>`
    : '';

  const cierreHtml = variante.cierre
    ? `
      <article class="prayer-block" id="corona-cierre">
        <div class="block-kicker">Conclusión</div>
        ${
          variante.cierre.versiculo
            ? variante.cierre.versiculo
                .map((line) => `<div class="vr-row"><span class="vr-rol">${esc(line.rol)}</span><span>${esc(line.texto)}</span></div>`)
                .join('') + '<div style="height:8px;"></div>'
            : ''
        }
        <h3 class="block-title">${esc(variante.cierre.titulo)}</h3>
        <p class="prayer-text">${esc(variante.cierre.texto)}</p>
        ${variante.cierre.rubrica ? `<p class="rubric-line">${esc(variante.cierre.rubrica)}</p>` : ''}
        ${cierreBeads}
      </article>
    `
    : '';

  const relatedHtml = data.enlaceRelacionado
    ? `<button class="related-link" data-go-related="${esc(data.enlaceRelacionado.id)}">
        <span>${esc(data.enlaceRelacionado.texto)}</span>
        <span>→</span>
      </button>`
    : '';

  $root.innerHTML = `
    ${renderReaderHeader(data, { varianteId: variante.id })}
    ${variantTabs}
    ${dayTabs}
    ${variante.nota ? `<div class="note-box">${esc(variante.nota)}</div>` : ''}

    <div class="progress-strip">
      <div class="progress-bar-wrap"><div class="progress-bar-fill" style="transform:scaleX(${(pct / 100).toFixed(4)})"></div></div>
      <span class="progress-label">${doneCount}/${allBeadIds.length}</span>
      <button class="mini-guide-btn" id="corona-guide-btn" title="Ver guía interactiva">? Guía</button>
      <button class="reset-btn" id="reset-beads">Reiniciar</button>
    </div>

    ${inicioHtml}
    ${misteriosHtml}
    ${cierreHtml}
    ${relatedHtml}
    ${
      data.id === 'cinco-llagas' && state.catalogo?.appHermana
        ? `
      <article class="prayer-block" style="margin-top:12px;">
        <div class="block-kicker">${esc(state.catalogo.appHermana.kicker || 'Aplicación hermana')}</div>
        <h3 class="block-title">${esc(state.catalogo.appHermana.titulo)}</h3>
        <p class="prayer-text" style="font-size:0.92rem;">${esc(state.catalogo.appHermana.descripcion)}</p>
        <div class="web-links">
          ${state.catalogo.appHermana.enlaces
            .map((l) => `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`)
            .join('')}
        </div>
      </article>
    `
        : ''
    }

    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(variante.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);

  document.getElementById('btn-start-first-mystery')?.addEventListener('click', () => {
    vibrate(14);
    const firstEl = document.getElementById('mystery-0');
    if (firstEl) {
      firstEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  $root.querySelectorAll('[data-select-var]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audioCtrl.isActive()) audioCtrl.stop();
      state.varianteActiva[data.id] = btn.dataset.selectVar;
      renderCoronaView(data);
    });
  });

  $root.querySelectorAll('[data-select-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audioCtrl.isActive()) audioCtrl.stop();
      state.diaActivo = btn.dataset.selectDay;
      renderCoronaView(data);
    });
  });

  const onMysteryCompleted = (mIdx) => {
    vibrate([18, 70, 28]);
    state.stanzaRevealIdx = mIdx;
    renderCoronaView(data);
    setTimeout(() => {
      const revealEl = document.getElementById(`stanza-reveal-${mIdx}`);
      if (revealEl) revealEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  };

  $root.querySelectorAll('[data-bead-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bid = btn.dataset.beadId;
      const trayEl = btn.closest('[data-tray]');
      const isCierre = Boolean(btn.closest('[data-cierre-tray]'));
      const mIdx = trayEl ? Number(trayEl.dataset.tray) : null;
      const beads = mIdx !== null ? buildBeadListForMystery(data.cuentasPorMisterio, mIdx) : null;
      const wasComplete = beads ? beads.every((b) => beadMap[b.id]) : false;
      const wasCierreDone = isCierre && cierreBeadsList.every((b) => beadMap[b.id]);

      beadMap[bid] = !beadMap[bid];
      const coronaComplete = allBeadIds.length > 0 && allBeadIds.every((id) => beadMap[id]);
      saveBeadMap(beadKey, beadMap, { complete: coronaComplete });

      const isNowComplete = beads ? beads.every((b) => beadMap[b.id]) : false;
      const isNowCierreDone = isCierre && cierreBeadsList.every((b) => beadMap[b.id]);

      if (!wasComplete && isNowComplete) {
        onMysteryCompleted(mIdx);
      } else if (!wasCierreDone && isNowCierreDone) {
        vibrate([20, 70, 32]);
        state.cierreDoneReveal = true;
        renderCoronaView(data);
        setTimeout(() => {
          const el = document.getElementById('stanza-reveal-cierre');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      } else {
        if (!isNowComplete && state.stanzaRevealIdx === mIdx) {
          state.stanzaRevealIdx = null;
        }
        if (isCierre && !isNowCierreDone) {
          state.cierreDoneReveal = false;
        }
        vibrate(beadMap[bid] ? 18 : 8);
        renderCoronaView(data);
      }
    });
  });

  $root.querySelectorAll('[data-next-tray]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mIdx = Number(btn.dataset.nextTray);
      const beads = buildBeadListForMystery(data.cuentasPorMisterio, mIdx);
      const wasComplete = beads.every((b) => beadMap[b.id]);
      const next = beads.find((b) => !beadMap[b.id]);
      if (next) {
        beadMap[next.id] = true;
        const coronaComplete = allBeadIds.length > 0 && allBeadIds.every((id) => beadMap[id]);
        saveBeadMap(beadKey, beadMap, { complete: coronaComplete });
        const isNowComplete = beads.every((b) => beadMap[b.id]);
        if (!wasComplete && isNowComplete) {
          onMysteryCompleted(mIdx);
        } else {
          vibrate(next.medal ? 28 : 16);
          renderCoronaView(data);
        }
      }
    });
  });

  $root.querySelectorAll('[data-advance-from]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mIdx = Number(btn.dataset.advanceFrom);
      vibrate(14);
      state.stanzaRevealIdx = null;
      renderCoronaView(data);
      const nextId = mIdx < variante.misterios.length - 1 ? `mystery-${mIdx + 1}` : 'corona-cierre';
      setTimeout(() => {
        const el = document.getElementById(nextId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
  });

  const resetBtn = document.getElementById('reset-beads');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.stanzaRevealIdx = null;
      state.cierreDoneReveal = false;
      resetBeadMap(beadKey);
      renderCoronaView(data);
    });
  }

  $root.querySelectorAll('[data-go-related]').forEach((btn) => {
    btn.addEventListener('click', () => navegar(`#devocion/${btn.dataset.goRelated}`));
  });

  document.getElementById('corona-guide-btn')?.addEventListener('click', () => startSectionTour('corona'));
  maybeAutoSectionTour('corona');
}

// ---------------- Renderizador: Viacrucis (14 estaciones con mosaicos) ----------------

function openMosaicLightbox(imgSrc, title, credit) {
  const existing = document.getElementById('vc-lightbox');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'vc-lightbox';
  el.className = 'lightbox-overlay';
  el.innerHTML = `
    <img src="${esc(imgSrc)}" alt="${esc(title)}" />
    <div class="lightbox-caption">${esc(title)}</div>
    <div class="lightbox-sub">${esc(credit)} · Toca para cerrar</div>
  `;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}

function renderViacrucisView(data) {
  const beadKey = data.id;
  const beadMap = getBeadMap(beadKey);
  const totalEst = data.estaciones.length;

  const isStationComplete = (num) =>
    Boolean(beadMap[`e${num}_pn`] && beadMap[`e${num}_am`] && beadMap[`e${num}_gl`]);
  const completedStations = data.estaciones.filter((e) => isStationComplete(e.numero)).length;

  const stepperHtml = `
    <div class="vc-stepper" id="vc-stepper" aria-label="Selector de estaciones">
      <button class="vc-step-pill ${!state.vcVistaGrid && state.vcPaso === 0 ? 'is-active' : ''}" data-vc-goto="0">Inicio</button>
      ${data.estaciones
        .map((e) => {
          const isAct = !state.vcVistaGrid && state.vcPaso === e.numero;
          const isDone = isStationComplete(e.numero);
          return `<button class="vc-step-pill ${isAct ? 'is-active' : ''} ${isDone ? 'is-done' : ''}" data-vc-goto="${e.numero}">${esc(e.romano)}</button>`;
        })
        .join('')}
      <button class="vc-step-pill ${!state.vcVistaGrid && state.vcPaso === 15 ? 'is-active' : ''}" data-vc-goto="15">Final</button>
    </div>
  `;

  let bodyHtml = '';

  if (state.vcVistaGrid) {
    bodyHtml = `
      <div class="vc-grid">
        ${data.estaciones
          .map(
            (e) => `
          <button class="vc-thumb-card ${isStationComplete(e.numero) ? 'is-done' : ''}" data-vc-goto="${e.numero}">
            <img src="${esc(e.imagen)}" alt="Estación ${esc(e.romano)}: ${esc(e.titulo)}" loading="lazy" />
            <div class="vc-thumb-title"><span class="vc-thumb-num">${esc(e.romano)}.</span>${esc(e.titulo)}</div>
          </button>
        `
          )
          .join('')}
      </div>
    `;
  } else if (state.vcPaso === 0) {
    bodyHtml = `
      <article class="prayer-block" id="vc-intro-block">
        <div class="block-kicker">Preparación</div>
        <h3 class="block-title">${esc(data.oracionInicial.titulo)}</h3>
        <p class="prayer-text">${esc(data.oracionInicial.texto)}</p>
        <div class="start-corona-row">
          <span class="crucifix-badge">✝ 14 Estaciones</span>
          <button class="start-corona-btn" data-vc-goto="1">Comenzar · I Estación →</button>
        </div>
      </article>
    `;
  } else if (state.vcPaso === 15) {
    bodyHtml = `
      <article class="prayer-block" id="vc-final-block">
        <div class="block-kicker">Conclusión</div>
        <h3 class="block-title">${esc(data.oracionFinal.titulo)}</h3>
        <p class="prayer-text">${esc(data.oracionFinal.texto)}</p>
        <div class="stanza" style="margin-top:12px;">
          Que la Pasión de Jesucristo esté siempre grabada en nuestros corazones. Amén.
        </div>
        <div class="vc-nav-bar">
          <button class="tour-btn-sec" data-vc-goto="14">← XIV Estación</button>
          <span class="vc-nav-counter">Final</span>
          <button class="tour-btn-pri" id="vc-restart">Volver al inicio</button>
        </div>
      </article>
    `;
  } else {
    const est = data.estaciones[state.vcPaso - 1];
    const beads = [
      { id: `e${est.numero}_pn`, label: 'PN', title: 'Padrenuestro', medal: true },
      { id: `e${est.numero}_am`, label: 'AM', title: 'Avemaría', medal: false },
      { id: `e${est.numero}_gl`, label: 'Gl', title: 'Gloria al Padre', medal: true },
    ];
    const allDone = beads.every((b) => beadMap[b.id]);
    const nextPaso = est.numero < totalEst ? est.numero + 1 : 15;
    const nextLabel = est.numero < totalEst ? `Siguiente (${data.estaciones[est.numero].romano}) →` : 'Oración final →';

    bodyHtml = `
      <figure class="vc-mosaic-frame" id="vc-open-lightbox" title="Toca para ampliar el mosaico">
        <img class="vc-mosaic-img" src="${esc(est.imagen)}" alt="Estación ${esc(est.romano)}: ${esc(est.titulo)}" />
        <span class="vc-mosaic-badge">${esc(est.romano)} Estación</span>
        <span class="vc-mosaic-zoom">Ampliar ⤢</span>
      </figure>

      <article class="prayer-block ${allDone ? 'is-complete' : ''}" id="vc-station-block">
        <div class="block-kicker">${esc(est.romano)} Estación</div>
        <h3 class="block-title">${esc(est.titulo)}</h3>

        ${data.aclamacion
          .map((l) => `<div class="vr-row"><span class="vr-rol">${esc(l.rol)}</span><span>${esc(l.texto)}</span></div>`)
          .join('')}

        <div id="vc-med-wrap">
          ${
            est.lectura
              ? `<div class="scripture-box" style="margin-top:11px;">${esc(est.lectura)} ${est.cita ? `<span class="scripture-ref">(${esc(est.cita)})</span>` : ''}</div>`
              : ''
          }

          ${est.silencio ? `<span class="silence-tag">Breve silencio de adoración</span>` : ''}
          ${est.meditacion ? `<p class="prayer-text">${esc(est.meditacion)}</p>` : ''}
          ${est.oracion ? `<p class="prayer-text" style="margin-top:10px;"><em>${esc(est.oracion)}</em></p>` : ''}
        </div>

        <p class="rubric-line">${esc(data.rubricaEstacion)}</p>

        <div class="bead-tray">
          <div class="rosary-strand">
            ${renderRosaryStrand(beads, beadMap)}
          </div>
          <div class="bead-controls-row">
            <span class="rosary-legend">Padrenuestro · Avemaría · Gloria</span>
            ${allDone ? '' : `<button class="bead-tap-next" id="vc-next-bead">+ Cuenta</button>`}
          </div>
          ${
            allDone
              ? `<div class="stanza-reveal" id="vc-jaculatoria-reveal">
                  <div class="stanza-reveal-kicker">Jaculatoria</div>
                  <p class="stanza-reveal-verses">${esc(data.jaculatoria)}</p>
                  <button class="stanza-next-btn" data-vc-goto="${nextPaso}">${esc(nextLabel)}</button>
                </div>`
              : ''
          }
        </div>
      </article>

      <div class="vc-nav-bar">
        <button class="tour-btn-sec" data-vc-goto="${est.numero - 1}">← Anterior</button>
        <span class="vc-nav-counter">${esc(est.romano)} / XIV</span>
        <button class="tour-btn-pri" data-vc-goto="${nextPaso}">${esc(nextLabel)}</button>
      </div>
    `;
  }

  $root.innerHTML = `
    ${renderReaderHeader(data)}

    <div class="vc-top-controls">
      <span class="progress-label">Estaciones rezadas: ${completedStations}/${totalEst}</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
        <button class="mini-guide-btn" id="vc-toggle-grid">${state.vcVistaGrid ? 'Paso a paso' : 'Ver las 14'}</button>
        <button class="mini-guide-btn" id="vc-guide-btn" title="Ver guía interactiva">? Guía</button>
        <button class="reset-btn" id="vc-reset">Reiniciar</button>
      </div>
    </div>

    ${stepperHtml}
    ${bodyHtml}

    <footer class="source-footer">
      <strong>Mosaicos:</strong> ${esc(data.creditosImagenes)}<br/>
      <strong>Fuente de textos:</strong> ${esc(data.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);

  // Centrar horizontalmente el botón activo en la cinta superior SIN mover el scroll vertical de la página
  const stepperEl = document.getElementById('vc-stepper');
  const activePill = stepperEl?.querySelector('.vc-step-pill.is-active');
  if (stepperEl && activePill) {
    const targetLeft = activePill.offsetLeft - stepperEl.clientWidth / 2 + activePill.clientWidth / 2;
    stepperEl.scrollLeft = Math.max(0, targetLeft);
  }

  $root.querySelectorAll('[data-vc-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vcVistaGrid = false;
      state.vcPaso = Number(btn.dataset.vcGoto);
      vibrate(12);
      renderViacrucisView(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.getElementById('vc-toggle-grid')?.addEventListener('click', () => {
    state.vcVistaGrid = !state.vcVistaGrid;
    renderViacrucisView(data);
  });

  document.getElementById('vc-reset')?.addEventListener('click', () => {
    resetBeadMap(beadKey);
    state.vcPaso = 0;
    state.vcVistaGrid = false;
    renderViacrucisView(data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('vc-restart')?.addEventListener('click', () => {
    state.vcPaso = 0;
    vibrate(12);
    renderViacrucisView(data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  if (!state.vcVistaGrid && state.vcPaso >= 1 && state.vcPaso <= totalEst) {
    const est = data.estaciones[state.vcPaso - 1];
    const ids = [`e${est.numero}_pn`, `e${est.numero}_am`, `e${est.numero}_gl`];

    document.getElementById('vc-open-lightbox')?.addEventListener('click', () => {
      openMosaicLightbox(est.imagen, `${est.romano} Estación · ${est.titulo}`, data.creditosImagenes);
    });

    const handleBeadUpdate = (justCompleted) => {
      const vcComplete = data.estaciones.every((e) => isStationComplete(e.numero));
      saveBeadMap(beadKey, beadMap, { complete: vcComplete });
      if (justCompleted) {
        vibrate([18, 70, 28]);
      } else {
        vibrate(16);
      }
      renderViacrucisView(data);
    };

    $root.querySelectorAll('[data-bead-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.dataset.beadId;
        const wasDone = ids.every((k) => beadMap[k]);
        beadMap[bid] = !beadMap[bid];
        const nowDone = ids.every((k) => beadMap[k]);
        handleBeadUpdate(!wasDone && nowDone);
      });
    });

    document.getElementById('vc-next-bead')?.addEventListener('click', () => {
      const wasDone = ids.every((k) => beadMap[k]);
      const nextId = ids.find((k) => !beadMap[k]);
      if (nextId) {
        beadMap[nextId] = true;
        const nowDone = ids.every((k) => beadMap[k]);
        handleBeadUpdate(!wasDone && nowDone);
      }
    });
  }

  document.getElementById('vc-guide-btn')?.addEventListener('click', () => {
    startSectionTour('viacrucis');
  });
  maybeAutoSectionTour('viacrucis');
}

// ---------------- Renderizador: Grados de la Pasión ----------------

function renderGradosView(data) {
  const activeVarId = state.showVariants
    ? state.varianteActiva[data.id] || data.variantes[0].id
    : data.variantes[0].id;
  const variante = data.variantes.find((v) => v.id === activeVarId) || data.variantes[0];

  const variantTabs =
    state.showVariants && data.variantes.length > 1
      ? `<div class="segmented">
          ${data.variantes
            .map(
              (v) =>
                `<button class="seg-btn ${v.id === variante.id ? 'active' : ''}" data-select-var="${esc(v.id)}">${esc(v.nombre)}</button>`
            )
            .join('')}
        </div>`
      : '';

  $root.innerHTML = `
    ${renderReaderHeader(data, { varianteId: variante.id })}
    ${variantTabs}

    ${variante.nota ? `<div class="note-box">${esc(variante.nota)}</div>` : ''}

    ${variante.items
      .map(
        (item, idx) => `
      <article class="grado-item" id="grado-${idx}">
        <div class="grado-num">${esc(item.num)}</div>
        ${
          item.versos
            ? `<p class="grado-verse">${item.versos.map((v) => esc(v)).join('<br/>')}</p>`
            : `<p class="grado-verse">${esc(item.texto)}</p>`
        }
        <p class="grado-response">${esc(variante.respuesta)}</p>
      </article>
    `
      )
      .join('')}

    ${
      variante.oracionFinal
        ? `<article class="prayer-block" id="grados-cierre">
            <div class="block-kicker">Conclusión</div>
            <h3 class="block-title">${esc(variante.oracionFinal.titulo)}</h3>
            <p class="prayer-text">${esc(variante.oracionFinal.texto)}</p>
          </article>`
        : ''
    }

    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(variante.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);

  document.getElementById('btn-start-first-mystery')?.addEventListener('click', () => {
    vibrate(14);
    const firstEl = document.getElementById('mystery-0');
    if (firstEl) {
      firstEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  $root.querySelectorAll('[data-select-var]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audioCtrl.isActive()) audioCtrl.stop();
      state.varianteActiva[data.id] = btn.dataset.selectVar;
      renderGradosView(data);
    });
  });
}

// ---------------- Renderizador: Las Siete Palabras ----------------

function renderPalabrasView(data) {
  const beadKey = data.id;
  const beadMap = getBeadMap(beadKey);

  $root.innerHTML = `
    ${renderReaderHeader(data)}

    <div class="note-box">${esc(data.nota)}</div>

    <div style="display:flex;justify-content:flex-end;margin:-6px 0 12px;">
      <button class="mini-guide-btn" id="palabras-guide-btn">✦ Cómo rezar las 7 Palabras</button>
    </div>

    <article class="prayer-block" id="palabras-inicio">
      <div class="block-kicker">Oración inicial</div>
      <p class="prayer-text">${esc(data.oracionInicial)}</p>
      <div class="stanza">
        <strong style="font-style:normal;color:var(--rubric);">Invocación:</strong>
        ${esc(data.invocacion)}
      </div>
    </article>

    ${data.palabras
      .map((p, idx) => {
        const isDone = Boolean(beadMap[`p${idx}`]);
        const isDemoReveal = idx === 0 && !isDone && state.tourDemoWordReveal;
        const showInvoc = (isDone && state.stanzaRevealIdx === idx) || isDemoReveal;
        const nextLabel =
          idx < data.palabras.length - 1
            ? `Continuar · ${data.palabras[idx + 1].numero} ↓`
            : 'Ir a la Oración conclusiva ↓';
        return `
        <article class="prayer-block ${isDone ? 'is-complete' : ''} ${isDemoReveal ? 'is-sample' : ''}" id="palabra-${idx}">
          <div class="block-kicker">${esc(p.numero)} · ${esc(p.cita)}${isDemoReveal ? ' <span class="intention-sample-badge" style="margin-left:6px;">Ejemplo</span>' : ''}</div>
          <div class="scripture-box">${esc(p.texto)}</div>
          <p class="rubric-line">${esc(data.rubricaPalabra)}</p>
          <div class="bead-tray">
            ${
              showInvoc
                ? `<div class="stanza-reveal" id="stanza-reveal-palabra-${idx}" style="margin-top:0;">
                    <div class="stanza-reveal-kicker">Invocación</div>
                    <p class="stanza-reveal-verses">${esc(data.invocacion)}</p>
                    <button class="stanza-next-btn" data-advance-word="${idx}">${esc(nextLabel)}</button>
                  </div>`
                : `<div class="bead-controls-row">
                    <span class="rosary-legend">${isDone ? '✓ Contemplada' : 'Al terminar las oraciones, revela la invocación'}</span>
                    ${
                      isDone
                        ? `<button class="reset-btn" data-mark-word="${idx}">Desmarcar</button>`
                        : `<button class="bead-tap-next" data-mark-word="${idx}">Rezar invocación</button>`
                    }
                  </div>`
            }
          </div>
        </article>
      `;
      })
      .join('')}

    <article class="prayer-block" id="palabras-cierre">
      <div class="block-kicker">Oración conclusiva</div>
      <p class="prayer-text">${esc(data.oracionFinal)}</p>
    </article>

    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(data.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);

  $root.querySelectorAll('[data-mark-word]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.markWord);
      const key = `p${idx}`;
      beadMap[key] = !beadMap[key];
      const wordsComplete = data.palabras.every((_, i) => Boolean(beadMap[`p${i}`]));
      saveBeadMap(beadKey, beadMap, { complete: wordsComplete });
      if (beadMap[key]) {
        vibrate([16, 60, 24]);
        state.stanzaRevealIdx = idx;
        renderPalabrasView(data);
        setTimeout(() => {
          const el = document.getElementById(`stanza-reveal-palabra-${idx}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      } else {
        state.stanzaRevealIdx = null;
        renderPalabrasView(data);
      }
    });
  });

  $root.querySelectorAll('[data-advance-word]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.advanceWord);
      vibrate(14);
      state.stanzaRevealIdx = null;
      renderPalabrasView(data);
      const nextId = idx < data.palabras.length - 1 ? `palabra-${idx + 1}` : 'palabras-cierre';
      setTimeout(() => {
        const el = document.getElementById(nextId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
  });

  document.getElementById('palabras-guide-btn')?.addEventListener('click', () => startSectionTour('palabras'));
  maybeAutoSectionTour('palabras');
}

// ---------------- Renderizador: Letanías ----------------

function renderLetaniaView(data) {
  const aperturaHtml = data.apertura
    ? `<article class="prayer-block" id="litany-apertura">
        <div class="block-kicker">Invocación inicial</div>
        ${data.apertura.map((l) => `<p class="prayer-text" style="margin:3px 0;">${esc(l)}</p>`).join('')}
      </article>`
    : '';

  const bloquesHtml = data.bloques
    .map(
      (b, bIdx) => `
      <article class="prayer-block">
        <div class="block-kicker">Respuesta: ${esc(b.respuesta)}</div>
        <div class="litany-table">
          ${b.lineas
            .map(
              (linea, lIdx) => `
            <div class="litany-row" id="litany-row-${bIdx}-${lIdx}">
              <span>${esc(linea)},</span>
              <span class="litany-resp">${esc(b.respuesta)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </article>
    `
    )
    .join('');

  const corderoHtml = data.cordero
    ? `<article class="prayer-block" id="litany-cordero">
        <div class="litany-table">
          ${data.cordero
            .map(
              (c) => `
            <div class="litany-row">
              <span>${esc(c.invocacion)}</span>
              <span class="litany-resp">${esc(c.respuesta)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </article>`
    : '';

  const antifonaHtml = data.antifona
    ? `<article class="prayer-block" id="litany-antifona">
        ${data.antifona
          .map((line) => `<div class="vr-row"><span class="vr-rol">${esc(line.rol)}</span><span>${esc(line.texto)}</span></div>`)
          .join('')}
      </article>`
    : '';

  const oracionHtml = data.oracionFinal
    ? `<article class="prayer-block" id="litany-cierre">
        <div class="block-kicker">${esc(data.oracionFinal.titulo)}</div>
        ${data.oracionFinal.parrafos.map((p) => `<p class="prayer-text">${esc(p)}</p>`).join('')}
        ${data.despedida ? `<p class="rubric-line" style="margin-top:12px;"><strong>Despedida:</strong> ${esc(data.despedida)}</p>` : ''}
      </article>`
    : '';

  $root.innerHTML = `
    ${renderReaderHeader(data)}
    ${aperturaHtml}
    ${bloquesHtml}
    ${corderoHtml}
    ${antifonaHtml}
    ${oracionHtml}
    <footer class="source-footer">
      <strong>Fuente:</strong> ${esc(data.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);
}

// ---------------- Renderizador: Poema / Soneto ----------------

function renderPoemaView(data) {
  $root.innerHTML = `
    ${renderReaderHeader(data)}

    <article class="poem-card">
      ${data.estrofas
        .map(
          (est, idx) => `<p class="poem-stanza" id="poem-stanza-${idx}">${est.map((v) => esc(v)).join('<br/>')}</p>`
        )
        .join('')}
    </article>

    <footer class="source-footer">
      <strong>Autor:</strong> ${esc(data.autor)}<br/>
      <strong>Fuente:</strong> ${esc(data.fuente)}
    </footer>
  `;

  bindReaderFav(data.id);
}

// ---------------- Hojas modales ----------------

const sheetControllers = new Map();

function getSheetController(id) {
  if (sheetControllers.has(id)) return sheetControllers.get(id);
  const el = document.getElementById(id);
  if (!el) return null;
  const ctrl = createDraggableSheet(el, {
    onDismiss: () => {
      if (id === 'quote-sheet') stopQuoteAudio();
    },
  });
  if (ctrl) sheetControllers.set(id, ctrl);
  return ctrl;
}

function setSettingsView(level = 'basic') {
  const basic = document.getElementById('settings-view-basic');
  const adv = document.getElementById('settings-view-advanced');
  if (!basic || !adv) return;
  const showAdv = level === 'advanced';
  basic.hidden = showAdv;
  adv.hidden = !showAdv;
  const card = document.querySelector('#settings-sheet .sheet-card');
  if (card) card.scrollTop = 0;
}

function openSheet(id) {
  if (id === 'settings-sheet') setSettingsView('basic');
  const ctrl = getSheetController(id);
  if (ctrl) {
    ctrl.open();
    return;
  }
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  el.setAttribute('aria-hidden', 'false');
}

function closeSheet(id) {
  const ctrl = getSheetController(id);
  if (ctrl) {
    ctrl.close();
    return;
  }
  if (id === 'quote-sheet') stopQuoteAudio();
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
}

// ---------------- Guías interactivas (general y contextuales) ----------------

const TOUR_CATALOG = {
  general: [
    {
      view: 'inicio',
      selector: '#cover-quote-card',
      title: 'El Signo Pasionista y el día de hoy',
      body: 'Toca el Emblema de la izquierda para descubrir el Signo Pasionista, o toca la tarjeta para leer y escuchar la carta de San Pablo de la Cruz. En fiestas de santos o durante el Diario Espiritual la portada cambia automáticamente para celebrar el día.',
    },
    {
      view: 'inicio',
      selector: '#daily-prayer-card',
      title: 'Tu oración de hoy',
      body: 'Cada día de la semana te sugiere una devoción pasionista distinta para empezar a rezar o escuchar al instante. Debajo puedes desplegar «Todas las devociones» cuando gustes.',
    },
    {
      view: 'inicio',
      selector: '#open-live-hour',
      title: 'Reloj de la Pasión en vivo',
      body: 'Detecta automáticamente la hora de tu teléfono y te propone el misterio correspondiente para acompañar a Jesús durante las 24 horas del día y de la noche.',
    },
    {
      view: 'inicio',
      selector: '#btn-prayers',
      title: 'Oraciones comunes siempre a mano',
      body: 'Toca esta cruz desde cualquier devoción para consultar el Padrenuestro, Avemaría, Gloria y la Jaculatoria Pasionista sin perder tu lugar de lectura.',
    },
    {
      view: 'inicio',
      selector: '#btn-settings',
      title: 'Lectura, audio y oración diaria',
      body: 'Elige papel y tamaño de letra, ajusta la velocidad de la voz, el fondo sonoro o la campanilla, fija tu devoción diaria preferida o activa un recordatorio diario.',
    },
    {
      view: 'inicio',
      selector: '.bottom-nav [data-nav="inicio"]',
      title: 'Barra inferior · Inicio',
      body: 'Desde esta barra te mueves por todo el devocionario. «Inicio» te regresa siempre a tu oración de hoy, el acceso a tu cuaderno de intenciones y la lista completa de devociones.',
    },
    {
      view: 'reloj',
      selector: '.bottom-nav [data-nav="reloj"]',
      title: 'Barra inferior · Reloj 24h',
      body: 'Entra directo al Reloj de la Pasión para contemplar las 24 horas de Jesús y activar avisos cada hora si lo deseas.',
    },
    {
      view: 'favoritos',
      selector: '.bottom-nav [data-nav="favoritos"]',
      title: 'Barra inferior · Guardadas e Intenciones',
      body: 'Aquí tienes tus devociones favoritas con estrella ☆ y tu cuaderno privado de intenciones (solo en tu teléfono, nunca se comparte con nadie).',
    },
    {
      view: 'comunidad',
      selector: '.bottom-nav [data-nav="comunidad"]',
      title: 'Barra inferior · Comunidad e Iglesia',
      body: 'Explora nuestro Carisma (Diario Espiritual, Santos Pasionistas y el Signo), la Provincia de Cristo Rey, vocaciones, la comunión con la Santa Sede y las fuentes. Al cerrar, regresarás al Inicio.',
    },
  ],
  corona: [
    {
      selector: '#reader-listen-btn',
      title: 'Reza leyendo o escuchando',
      body: 'Toca «Escuchar oración» si deseas seguir la corona guiada en audio: las cuentas y misterios avanzan solos al ritmo de la oración.',
    },
    {
      selector: '.segmented',
      title: 'Modalidades de rezo activadas',
      body: 'Al haber activado las modalidades alternativas en Ajustes, aquí puedes alternar entre la forma tradicional y la versión ampliada. Cada modalidad guarda su propio avance.',
    },
    {
      selector: '.day-pills',
      title: 'Rotación diaria de intenciones',
      body: 'El devocionario sugiere automáticamente el día correspondiente, pero puedes elegir libremente entre intenciones personales (Día 1.º), sociales/universales (Día 2.º) o morales/religiosas (Día 3.º).',
    },
    {
      selector: '.progress-strip',
      title: 'Tu avance se guarda automáticamente',
      body: 'Tus cuentas se guardan en este teléfono y se reinician automáticamente al empezar un nuevo día. En Ajustes (A) puedes activar el reinicio inteligente si prefieres conservar una oración a medias hasta mañana.',
    },
    {
      selector: '.bead-tray[data-tray="0"]',
      title: 'Cuentas de nuestro rosario pasionista',
      body: 'Así se iluminan las cuentas al avanzar (si llevas cero, te mostramos dos de ejemplo). Toca cada cuenta o pulsa «+ Cuenta» con el pulgar: vibrará suavemente y al terminar un misterio revelará la estrofa final.',
      tryVibration: true,
    },
  ],
  reloj: [
    {
      selector: '#clock-hero',
      title: 'Acompañar a Jesús en esta hora',
      body: 'Esta tarjeta sigue la hora real de tu teléfono con el mosaico y el misterio que Jesús vivía en este mismo momento de su Pasión.',
      onEnter: () => {
        if (!state.relojData) return;
        const orig = tourState.meta?.origRelojPreview ?? null;
        if (state.relojPreviewHour !== orig) {
          state.relojPreviewHour = orig;
          renderRelojView(state.relojData);
        }
      },
    },
    {
      selector: '#clock-hero',
      title: 'Explora cualquier hora (ejemplo)',
      body: 'Al tocar cualquier otra hora de la lista inferior, la tarjeta cambia para contemplarla con su mosaico —como este ejemplo temporal— y aparece «Volver a la hora actual» para regresar en un toque.',
      onEnter: () => {
        if (!state.relojData) return;
        const nowH = new Date().getHours();
        state.relojPreviewHour = nowH === 15 ? 21 : 15;
        renderRelojView(state.relojData);
      },
    },
    {
      selector: '#reader-listen-btn',
      title: 'Escucha el misterio de esta hora',
      body: 'Pulsa «Escuchar esta hora» para oír únicamente el misterio de la hora mostrada junto con la jaculatoria y quedarte un instante en silencio.',
      onEnter: () => {
        if (!state.relojData) return;
        state.relojPreviewHour = tourState.meta?.origRelojPreview ?? null;
        renderRelojView(state.relojData);
      },
    },
    {
      selector: '.hourly-notify-card',
      title: 'Avisos cada hora sin molestias',
      body: 'Viene apagado por defecto. Si lo enciendes, dura solo 24 horas para no incomodar si se tocó por error; al activarlo podrás elegir entre «Solo 24 h», «Solo viernes» o «Indefinido», y mantener silencio en la madrugada (22:00 a 06:00).',
    },
    {
      selector: '#current-hour-row',
      title: 'Las 24 horas de noche y día',
      body: 'Tu hora actual aparece marcada en rojo dentro de las Horas de la noche (19:00–06:00) y del día (07:00–18:00). Los viernes a las 15:00 (Hora Nona) se recuerda de manera especial la muerte del Señor.',
    },
  ],
  viacrucis: [
    {
      selector: '#vc-stepper',
      title: 'Recorre las 14 Estaciones a tu ritmo',
      body: 'Esta cinta superior te permite saltar a cualquier estación (I a XIV) o usar «Ver las 14» para ver el panorama completo. Si estabas en el Inicio, abrimos la I Estación como ejemplo temporal.',
    },
    {
      selector: '#vc-open-lightbox',
      title: 'Contempla y amplía cada mosaico',
      body: 'Toca la imagen de cualquier estación para abrir el mosaico en pantalla grande y meditar con calma.',
    },
    {
      selector: '#reader-listen-btn',
      title: 'Escucha el Viacrucis completo',
      body: 'Toca «Escuchar oración» para rezar el Viacrucis guiado: la aplicación pasa de una estación a otra, enfoca cada mosaico y marca tus cuentas automáticamente.',
    },
    {
      selector: '.bead-tray',
      title: 'Cuentas y jaculatoria en cada estación',
      body: 'Marca el Padrenuestro, Avemaría y Gloria tocando las cuentas o «+ Cuenta» (te mostramos una cuenta iluminada como ejemplo). Al completar las tres, aparecerá la jaculatoria para pasar a la siguiente estación.',
      tryVibration: true,
    },
  ],
  palabras: [
    {
      selector: '#reader-listen-btn',
      title: 'Escucha o lee a tu propio ritmo',
      body: 'Puedes pulsar «Escuchar oración» para meditar las Siete Palabras de Jesús en la Cruz guiado por voz, o avanzar manualmente una por una.',
    },
    {
      selector: '#palabra-0',
      title: 'Revela la invocación tras cada Palabra',
      body: 'Al terminar las oraciones de cada Palabra, toca «Rezar invocación». Así se despliega la invocación y el botón «Continuar ↓» para avanzar suavemente (este ejemplo en la Primera Palabra se quitará al cerrar la guía).',
      tryVibration: true,
    },
    {
      selector: '#palabras-cierre',
      title: 'Oración conclusiva',
      body: 'Al completar las Siete Palabras, concluyes aquí ante Jesús Crucificado. Tu avance queda solo en tu teléfono y se reinicia al nuevo día.',
    },
  ],
  diario: [
    {
      selector: '#diario-progress-card',
      title: 'Tu camino por los 40 días del retiro',
      body: 'Aquí ves cuántas jornadas del Diario Espiritual de San Pablo de la Cruz llevas leídas. Tu avance se guarda automáticamente para que retomes justo donde quedaste.',
    },
    {
      selector: '#diario-filter-row',
      title: 'Filtra por mes o sigue el calendario',
      body: 'Puedes filtrar por Noviembre, Diciembre o 1 de enero. Entre el 23 de noviembre y el 1 de enero, la jornada que coincide con la fecha de hoy se destaca automáticamente.',
    },
    {
      selector: '.diario-row',
      title: 'Lee o escucha cada jornada',
      body: 'Toca cualquier jornada para leer el texto completo o escucharla en audio. Cuando termines, queda marcada con ✓ como en este ejemplo temporal.',
    },
    {
      selector: '#diario-intro-details',
      title: 'Contexto histórico del retiro',
      body: 'Si deseas conocer cómo nació este manuscrito en 1720 en San Carlos de Castellazzo, toca esta tarjeta para desplegar la introducción.',
    },
  ],
  signo: [
    {
      selector: '#signum-stage',
      title: 'Toca directamente cualquier parte del escudo',
      body: 'La Cruz, el Corazón, los Tres Clavos, las Palmas de olivo y laurel y la inscripción son interactivos: toca cualquiera en la imagen o en los botones inferiores.',
    },
    {
      selector: '#signum-detail-card',
      title: 'Descubre el sentido de cada símbolo',
      body: 'Al tocar un elemento, la pantalla baja suavemente hasta aquí para mostrarte su significado espiritual y una cita de San Pablo de la Cruz.',
    },
  ],
  guardadas: [
    {
      selector: '.favoritos-tabs',
      title: 'Tus dos espacios personales',
      body: 'Aquí tienes dos pestañas privadas solo en tu teléfono: «Devociones» para tus oraciones favoritas, e «Intenciones» para tu cuaderno personal.',
    },
    {
      selector: '.devotion-card',
      title: 'Tus devociones favoritas en un toque',
      body: 'Cada vez que tocas la estrella ☆ en Inicio o dentro de una oración, aparece aquí para abrirla al instante. Si aún no guardas ninguna, este es un ejemplo que se quitará al terminar.',
    },
    {
      selector: '.devotion-card [data-toggle-fav]',
      title: 'Guarda o quita cuando gustes',
      body: 'Toca la estrella ★ para quitar una devoción de esta lista, o marca otras desde Inicio. Tu lista se guarda solo en tu teléfono y no se comparte con nadie.',
    },
    {
      selector: '#fav-go-intenciones',
      title: 'Y tu cuaderno de intenciones',
      body: 'Desde aquí o en la pestaña superior «Intenciones» puedes entrar a tu cuaderno privado para anotar por quién ofreces tu oración cada día.',
    },
  ],
  intenciones: [
    {
      selector: '#intentions-intro',
      title: 'Tu cuaderno es 100 % privado',
      body: 'Todo lo que escribas aquí se queda guardado únicamente dentro de tu teléfono. No se sube a internet, no pide cuentas y no se comparte absolutamente con nadie.',
    },
    {
      selector: '#intention-form',
      title: 'Anota por quién ofreces tu oración',
      body: 'Escribe aquí a una persona, familia o necesidad, añade una nota breve si gustas, elige una categoría y pulsa «Guardar en mi cuaderno».',
    },
    {
      selector: '.intention-card',
      title: 'Así se guarda cada intención',
      body: 'Con los botones de cada tarjeta puedes marcarla como «Ofrecida hoy», fijarla arriba con ★, editarla, o pasarla a «Agradecidas» cuando Dios conceda la gracia.',
    },
    {
      selector: '.intention-toolbar',
      title: 'En oración y memoria de gratitud',
      body: 'Alterna entre tus intenciones activas y tu memoria de «Agradecidas». Con «Ofrecer todas hoy» puedes poner todas juntas en el Corazón de Jesús en un solo toque.',
    },
    {
      selector: '.favoritos-tabs',
      title: 'Te acompañan al rezar',
      body: 'Cuando guardes tus propias intenciones, aparecerá una franja discreta «En tu oración hoy» al inicio de cada devoción para tenerlas presentes mientras rezas. Si usamos un ejemplo para esta guía, se quitará automáticamente al cerrar.',
    },
  ],
};

const tourState = {
  active: false,
  key: 'general',
  steps: [],
  step: 0,
  cleanup: null,
  meta: {},
};

function positionTourSpotlight() {
  if (!tourState.active) return;
  const stepCfg = tourState.steps[tourState.step];
  if (!stepCfg) return;
  const target = document.querySelector(stepCfg.selector);
  const spot = document.getElementById('tour-spotlight');
  const card = document.getElementById('tour-card');
  if (!target || !spot || !card) return;

  const rect = target.getBoundingClientRect();
  const pad = 6;
  spot.style.top = `${Math.max(4, rect.top - pad)}px`;
  spot.style.left = `${Math.max(4, rect.left - pad)}px`;
  spot.style.width = `${rect.width + pad * 2}px`;
  spot.style.height = `${rect.height + pad * 2}px`;

  // Si el elemento destacado queda en la mitad inferior, mover la tarjeta arriba
  const inLowerHalf = rect.top + rect.height / 2 > window.innerHeight * 0.56;
  card.classList.toggle('at-top', inLowerHalf);
}

function showTourView(viewName) {
  if (!viewName) return;
  if (viewName === 'inicio') {
    if (state.vista !== 'inicio') {
      state.vista = 'inicio';
      renderInicio();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } else if (viewName === 'reloj' && state.relojData) {
    if (!(state.vista === 'devocion' && state.devocionActual === 'reloj-pasion')) {
      state.vista = 'devocion';
      state.devocionActual = 'reloj-pasion';
      setTopbar({
        kicker: 'Memoria de la Pasión',
        title: state.relojData.titulo,
        showBack: false,
      });
      updateBottomNav('reloj');
      renderRelojView(state.relojData);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } else if (viewName === 'favoritos') {
    if (state.vista !== 'favoritos') {
      state.vista = 'favoritos';
      renderFavoritos({ skipAutoTour: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } else if (viewName === 'comunidad' || viewName === 'fuentes') {
    if (state.vista !== 'comunidad') {
      state.vista = 'comunidad';
      state.comunidadTab = 'carisma';
      renderComunidad();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }
}

function renderTourStep() {
  const stepCfg = tourState.steps[tourState.step];
  if (!stepCfg) {
    endTour();
    return;
  }
  if (stepCfg.view) {
    showTourView(stepCfg.view);
  }
  if (typeof stepCfg.onEnter === 'function') {
    stepCfg.onEnter();
  }
  const target = document.querySelector(stepCfg.selector);

  document.getElementById('tour-step-badge').textContent = `Paso ${tourState.step + 1} de ${tourState.steps.length}`;
  document.getElementById('tour-title').textContent = stepCfg.title;
  document.getElementById('tour-body').textContent = stepCfg.body;

  // Botón interactivo opcional para sentir la vibración suave desde la guía
  let tryBtn = document.getElementById('tour-try-haptic');
  if (stepCfg.tryVibration) {
    if (!tryBtn) {
      tryBtn = document.createElement('button');
      tryBtn.id = 'tour-try-haptic';
      tryBtn.className = 'tour-try-btn';
      tryBtn.textContent = '✦ Sentir cómo vibra';
      tryBtn.addEventListener('click', () => {
        if (state.haptics && typeof navigator.vibrate === 'function') {
          navigator.vibrate([18, 90, 32]);
        }
        tryBtn.textContent = '✓ Así vibrará suavemente al avanzar';
        setTimeout(() => {
          if (tryBtn) tryBtn.textContent = '✦ Sentir la vibración de nuevo';
        }, 1800);
      });
      document.getElementById('tour-dots').before(tryBtn);
    }
    tryBtn.hidden = false;
  } else if (tryBtn) {
    tryBtn.hidden = true;
  }

  const dotsWrap = document.getElementById('tour-dots');
  dotsWrap.innerHTML = tourState.steps
    .map((_, idx) => `<span class="tour-dot ${idx === tourState.step ? 'active' : ''}"></span>`)
    .join('');

  const btnPrev = document.getElementById('tour-prev');
  const btnNext = document.getElementById('tour-next');
  btnPrev.disabled = tourState.step === 0;
  btnNext.textContent =
    tourState.step === tourState.steps.length - 1
      ? tourState.key === 'general'
        ? 'Volver al Inicio'
        : 'Entendido'
      : 'Siguiente';

  if (target && !target.closest('.bottom-nav') && !target.closest('.topbar')) {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(positionTourSpotlight, 240);
  }
  positionTourSpotlight();
}

function launchTourWithSteps(key, rawSteps) {
  // Filtrar solo pasos cuyo elemento exista en la vista actual (o pasos que cambian de vista / ejecutan onEnter)
  const validSteps = rawSteps.filter((s) => (s.view && s.view !== 'inicio') || s.onEnter || document.querySelector(s.selector));
  if (!validSteps.length) return;

  tourState.active = true;
  tourState.key = key;
  tourState.steps = validSteps;
  tourState.step = 0;

  const layer = document.getElementById('tour-layer');
  layer.hidden = false;
  layer.setAttribute('aria-hidden', 'false');
  renderTourStep();
  vibrate(14);
}

async function startTour() {
  closeSheet('settings-sheet');
  closeSheet('prayers-sheet');
  if (audioCtrl.isActive()) audioCtrl.stop();

  state.busqueda = '';
  if (state.vista !== 'inicio') {
    window.location.hash = '#inicio';
    await new Promise((r) => setTimeout(r, 80));
  } else {
    renderInicio();
  }

  launchTourWithSteps('general', TOUR_CATALOG.general);
}

function startSectionTour(sectionKey) {
  const steps = TOUR_CATALOG[sectionKey];
  if (!steps) return;
  tourState.cleanup = null;
  tourState.meta = {};

  if (sectionKey === 'guardadas') {
    state.favoritosTab = 'devociones';
    state.tourSampleFavId = state.favoritos.size === 0 ? 'cinco-llagas' : null;
    renderFavoritos({ skipAutoTour: true });
    tourState.cleanup = (fromRoute) => {
      const hadSample = Boolean(state.tourSampleFavId);
      state.tourSampleFavId = null;
      if (!fromRoute && hadSample && state.vista === 'favoritos') {
        renderFavoritos({ skipAutoTour: true });
      }
    };
  } else if (sectionKey === 'intenciones') {
    state.favoritosTab = 'intenciones';
    state.intencionesFiltro = 'activas';
    state.intencionEditingId = null;
    state.intencionConfirmDeleteId = null;
    ensureTourSampleIntention();
    renderFavoritos({ skipAutoTour: true });
    tourState.cleanup = (fromRoute) => {
      const removed = clearTourSampleIntentions();
      if (!fromRoute && removed && state.vista === 'favoritos') {
        renderFavoritos({ skipAutoTour: true });
      }
    };
  } else if (sectionKey === 'corona') {
    const firstTray = document.querySelector('.bead-tray[data-tray="0"]');
    if (firstTray && firstTray.querySelectorAll('.bead-btn.is-done').length === 0) {
      const demoBeads = [...firstTray.querySelectorAll('.bead-btn')].slice(0, 2);
      demoBeads.forEach((b) => b.classList.add('is-done', 'is-tour-demo'));
      tourState.cleanup = () => {
        document.querySelectorAll('.bead-btn.is-tour-demo').forEach((b) => {
          b.classList.remove('is-done', 'is-tour-demo');
        });
      };
    }
  } else if (sectionKey === 'reloj') {
    const origPreview = state.relojPreviewHour;
    tourState.meta.origRelojPreview = origPreview;
    tourState.cleanup = (fromRoute) => {
      state.relojPreviewHour = origPreview;
      if (!fromRoute && state.vista === 'devocion' && state.devocionActual === 'reloj-pasion' && state.relojData) {
        renderRelojView(state.relojData);
      }
    };
  } else if (sectionKey === 'viacrucis') {
    const vcData = state.cacheDevociones.get('viacrucis');
    const origPaso = state.vcPaso;
    const origGrid = state.vcVistaGrid;
    let changedView = false;
    if (vcData && (state.vcPaso === 0 || state.vcVistaGrid)) {
      state.vcPaso = 1;
      state.vcVistaGrid = false;
      changedView = true;
      renderViacrucisView(vcData);
    }
    const vcTray = document.querySelector('.bead-tray');
    if (vcTray && vcTray.querySelectorAll('.bead-btn.is-done').length === 0) {
      const firstBead = vcTray.querySelector('.bead-btn');
      if (firstBead) firstBead.classList.add('is-done', 'is-tour-demo');
    }
    tourState.cleanup = (fromRoute) => {
      document.querySelectorAll('.bead-btn.is-tour-demo').forEach((b) => {
        b.classList.remove('is-done', 'is-tour-demo');
      });
      if (changedView) {
        state.vcPaso = origPaso;
        state.vcVistaGrid = origGrid;
        if (!fromRoute && state.vista === 'devocion' && state.devocionActual === 'viacrucis' && vcData) {
          renderViacrucisView(vcData);
        }
      }
    };
  } else if (sectionKey === 'palabras') {
    const palData = state.cacheDevociones.get('siete-palabras');
    const origReveal = state.stanzaRevealIdx;
    state.tourDemoWordReveal = true;
    if (palData) renderPalabrasView(palData);
    tourState.cleanup = (fromRoute) => {
      state.tourDemoWordReveal = false;
      state.stanzaRevealIdx = origReveal;
      if (!fromRoute && state.vista === 'devocion' && state.devocionActual === 'siete-palabras' && palData) {
        renderPalabrasView(palData);
      }
    };
  } else if (sectionKey === 'diario') {
    const origFiltro = state.diarioFiltro;
    state.diarioFiltro = 'todos';
    state.tourDemoDiarioId = state.diarioLeidas.size === 0 ? state.diarioData?.entradas?.[0]?.id || null : null;
    renderDiarioView({ skipAutoTour: true });
    tourState.cleanup = (fromRoute) => {
      state.tourDemoDiarioId = null;
      state.diarioFiltro = origFiltro;
      if (!fromRoute && state.vista === 'diario' && !state.diarioActivoId) {
        renderDiarioView({ skipAutoTour: true });
      }
    };
  }

  launchTourWithSteps(sectionKey, steps);
}

function maybeAutoSectionTour() {
  // Las guías interactivas solo se abren manualmente desde Ajustes o el botón «✦ Cómo usar…»
}

function endTour({ fromRoute = false } = {}) {
  const finishedKey = tourState.key || 'general';
  const cleanupFn = tourState.cleanup;
  tourState.active = false;
  tourState.cleanup = null;
  tourState.meta = {};
  localStorage.setItem(STORAGE.tourPrefix + finishedKey, '1');
  const layer = document.getElementById('tour-layer');
  if (layer) {
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
  }

  if (typeof cleanupFn === 'function') {
    cleanupFn(fromRoute);
  }

  // Salvaguarda final: nunca dejar presets temporales en memoria
  clearTourSampleIntentions();
  state.tourSampleFavId = null;
  state.tourDemoWordReveal = false;
  state.tourDemoDiarioId = null;

  if (!fromRoute) {
    if (finishedKey === 'general') {
      state.vista = 'inicio';
      renderInicio();
      if (window.location.hash !== '#inicio') {
        history.replaceState(null, '', '#inicio');
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// ---------------- Registro de Service Worker (Offline) ----------------

async function registerOfflineSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
  } catch {
    // Registro silencioso en segundo plano
  }
}

// ---------------- Guía de configuración inicial (1.ª ejecución) ----------------

const SETUP_STEPS = [
  {
    title: 'Elige la apariencia del papel',
    desc: 'Escoge el fondo más cómodo para tus ojos al rezar.',
  },
  {
    title: 'Ajusta el tamaño de la letra',
    desc: 'Toca cada opción hasta leer con calma y sin forzar la vista.',
  },
  {
    title: 'Mantener pantalla encendida',
    desc: 'Evita que el teléfono se apague o bloquee mientras rezas una corona o el Viacrucis.',
  },
];

const setupState = {
  active: false,
  step: 0,
  onComplete: null,
};

function renderSetupStep() {
  const stepCfg = SETUP_STEPS[setupState.step];
  if (!stepCfg) return;

  document.getElementById('setup-step-badge').textContent = `Configuración · Paso ${setupState.step + 1} de ${SETUP_STEPS.length}`;
  document.getElementById('setup-title').textContent = stepCfg.title;
  document.getElementById('setup-desc').textContent = stepCfg.desc;

  document.querySelectorAll('[data-setup-pane]').forEach((pane) => {
    pane.hidden = Number(pane.dataset.setupPane) !== setupState.step;
  });

  const dots = document.querySelectorAll('#setup-dots .tour-dot');
  dots.forEach((dot, idx) => dot.classList.toggle('active', idx === setupState.step));

  const btnPrev = document.getElementById('setup-prev');
  const btnNext = document.getElementById('setup-next');
  if (btnPrev) btnPrev.disabled = setupState.step === 0;
  if (btnNext) {
    btnNext.textContent = setupState.step === SETUP_STEPS.length - 1 ? 'Listo, comenzar' : 'Siguiente →';
  }
}

function openInitialSetup(onComplete) {
  const layer = document.getElementById('setup-layer');
  if (!layer) {
    onComplete?.();
    return;
  }
  setupState.active = true;
  setupState.step = 0;
  setupState.onComplete = onComplete || null;

  syncWakeLockUI(state.wakeLockEnabled);
  renderSetupStep();

  layer.hidden = false;
  layer.setAttribute('aria-hidden', 'false');
}

function closeInitialSetup() {
  setupState.active = false;
  localStorage.setItem(STORAGE.setupDone, '1');
  const layer = document.getElementById('setup-layer');
  if (layer) {
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
  }
  const cb = setupState.onComplete;
  setupState.onComplete = null;
  cb?.();
}

// ---------------- Pantalla breve de saludo al abrir ----------------

function runWelcomeSplash(onDone) {
  const splash = document.getElementById('splash-screen');
  if (!splash || sessionStorage.getItem('dp_splash_shown')) {
    onDone();
    return;
  }
  sessionStorage.setItem('dp_splash_shown', '1');
  splash.hidden = false;
  splash.setAttribute('aria-hidden', 'false');

  const video = document.getElementById('splash-video');
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const useVideo = Boolean(video && !reducedMotion);
  splash.classList.toggle('is-static', !useVideo);

  let closed = false;
  let safetyTimer = null;

  const dismiss = () => {
    if (closed) return;
    closed = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (video) {
      try {
        video.pause();
        video.onended = null;
        video.onerror = null;
      } catch {
        // ignorar
      }
    }
    splash.classList.add('is-hiding');
    setTimeout(() => {
      splash.hidden = true;
      splash.setAttribute('aria-hidden', 'true');
      splash.classList.remove('is-hiding');
      onDone();
    }, 440);
  };

  splash.addEventListener('click', dismiss, { once: true });

  if (!useVideo) {
    safetyTimer = setTimeout(dismiss, 1600);
    return;
  }

  video.onended = () => dismiss();
  video.onerror = () => {
    if (closed) return;
    splash.classList.add('is-static');
    if (safetyTimer) clearTimeout(safetyTimer);
    safetyTimer = setTimeout(dismiss, 1400);
  };

  safetyTimer = setTimeout(dismiss, 4700);

  const startVideoPlayback = async () => {
    if (closed) return;
    try {
      video.currentTime = 0;
      const vol = await getNativeMediaVolume();
      const shouldMute = Boolean(vol?.isMuted);
      video.muted = shouldMute;
      video.volume = shouldMute ? 0 : 0.85;
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (closed) return;
          // En navegadores web que bloquean autoplay con sonido, reproducir en silencio suavemente
          video.muted = true;
          video.play().catch(() => {
            if (closed) return;
            splash.classList.add('is-static');
            if (safetyTimer) clearTimeout(safetyTimer);
            safetyTimer = setTimeout(dismiss, 1500);
          });
        });
      }
    } catch {
      splash.classList.add('is-static');
      if (safetyTimer) clearTimeout(safetyTimer);
      safetyTimer = setTimeout(dismiss, 1500);
    }
  };

  startVideoPlayback();
}

// ---------------- Inicialización ----------------

async function init() {
  // Limpiar cualquier estado temporal de vistas previas de desarrollo
  localStorage.removeItem('dp_liturgy_preview');
  localStorage.removeItem('dp_friday_preview');

  applyTheme(localStorage.getItem(STORAGE.theme) || 'breviario', { persist: false });
  applyFont(localStorage.getItem(STORAGE.font) || 'md');
  applyLiturgyStyle();
  checkHourlyExpiration();
  state.currentDateKey = getLocalDateKey();

  const hapticsToggle = document.getElementById('toggle-haptics');
  if (hapticsToggle) {
    hapticsToggle.checked = state.haptics;
    hapticsToggle.addEventListener('change', (e) => {
      state.haptics = e.target.checked;
      localStorage.setItem(STORAGE.haptics, String(state.haptics));
      audioCtrl.setHaptics(state.haptics);
    });
  }

  const smartResetToggle = document.getElementById('toggle-smart-reset');
  if (smartResetToggle) {
    smartResetToggle.checked = state.smartReset;
    smartResetToggle.addEventListener('change', (e) => {
      state.smartReset = e.target.checked;
      localStorage.setItem(STORAGE.smartReset, String(state.smartReset));
      vibrate(12);
    });
  }

  const variantsToggle = document.getElementById('toggle-variants');
  if (variantsToggle) {
    variantsToggle.checked = state.showVariants;
    variantsToggle.addEventListener('change', (e) => {
      state.showVariants = e.target.checked;
      localStorage.setItem(STORAGE.showVariants, String(state.showVariants));
      vibrate(14);
      // Si el usuario está viendo una devoción con variantes, actualizarla al instante
      if (state.vista === 'devocion' && state.devocionActual) {
        renderDevocion(state.devocionActual);
      }
    });
  }

  const wakeToggle = document.getElementById('toggle-wakelock');
  if (wakeToggle) {
    wakeToggle.addEventListener('change', (e) => setWakeLock(e.target.checked));
  }

  const setupWakeToggle = document.getElementById('setup-wakelock');
  if (setupWakeToggle) {
    setupWakeToggle.addEventListener('change', (e) => {
      vibrate(12);
      setWakeLock(e.target.checked);
    });
  }

  syncWakeLockUI(state.wakeLockEnabled);
  if (state.wakeLockEnabled) {
    setWakeLock(true, { persist: false });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.wakeLockEnabled && !state.wakeLock) {
      setWakeLock(true, { persist: false });
    }
  });

  // Controles de la guía de configuración inicial
  document.getElementById('setup-skip')?.addEventListener('click', () => {
    closeInitialSetup();
  });
  document.getElementById('setup-prev')?.addEventListener('click', () => {
    if (setupState.step > 0) {
      setupState.step -= 1;
      renderSetupStep();
    }
  });
  document.getElementById('setup-next')?.addEventListener('click', () => {
    if (setupState.step < SETUP_STEPS.length - 1) {
      setupState.step += 1;
      vibrate(12);
      renderSetupStep();
    } else {
      vibrate(20);
      closeInitialSetup();
    }
  });

  // Botones de barra superior
  $btnBack.addEventListener('click', () => {
    if (state.vista === 'diario' && state.diarioActivoId) {
      navegar('#diario');
    } else if (state.vista === 'santos' && state.santoActivoId) {
      navegar('#santos');
    } else if (state.vista === 'diario' || state.vista === 'santos' || state.vista === 'signo') {
      state.comunidadTab = 'carisma';
      navegar('#comunidad');
    } else {
      navegar('#inicio');
    }
  });
  document.getElementById('btn-settings').addEventListener('click', () => openSheet('settings-sheet'));
  document.getElementById('btn-prayers').addEventListener('click', () => openSheet('prayers-sheet'));
  document.getElementById('btn-open-advanced-settings')?.addEventListener('click', () => {
    vibrate(10);
    setSettingsView('advanced');
  });
  document.getElementById('btn-back-basic-settings')?.addEventListener('click', () => {
    vibrate(10);
    setSettingsView('basic');
  });

  document.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', () => closeSheet(el.dataset.closeSheet));
  });

  document.getElementById('quote-prev')?.addEventListener('click', () => {
    state.exploreCitaIdx -= 1;
    renderQuoteSheet({ autoplay: true });
  });
  document.getElementById('quote-next')?.addEventListener('click', () => {
    state.exploreCitaIdx += 1;
    renderQuoteSheet({ autoplay: true });
  });
  document.getElementById('quote-play-btn')?.addEventListener('click', () => {
    if (quoteAudioPlaying) {
      stopQuoteAudio();
    } else {
      const c = state.citasData?.citas?.[state.exploreCitaIdx];
      if (c) playQuoteAudio(c);
    }
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme, { animate: true }));
  });

  document.querySelectorAll('[data-set-font]').forEach((btn) => {
    btn.addEventListener('click', () => applyFont(btn.dataset.setFont));
  });

  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navegar(`#${btn.dataset.nav}`));
  });

  // Controles de la barra flotante de audio dinámico (reproducir, anterior, siguiente, volver y cerrar)
  const returnToActiveAudio = () => {
    if (!audioCtrl.isActive() || isViewingActiveAudio()) return;
    vibrate(12);
    navegar(getRouteForAudioId(audioCtrl.getDevocionId()));
  };
  document.getElementById('audio-btn-return')?.addEventListener('click', returnToActiveAudio);
  document.getElementById('audio-dock-info')?.addEventListener('click', returnToActiveAudio);
  document.getElementById('audio-btn-toggle')?.addEventListener('click', () => {
    vibrate(12);
    audioCtrl.togglePlayPause();
  });
  document.getElementById('audio-btn-prev')?.addEventListener('click', () => {
    audioCtrl.prev();
  });
  document.getElementById('audio-btn-next')?.addEventListener('click', () => {
    audioCtrl.next();
  });
  document.getElementById('audio-btn-close')?.addEventListener('click', () => {
    audioCtrl.stop();
  });

  // Ajustes de audio dentro del menú de configuración (A)
  const audioCfg = audioCtrl.getSettings();
  document.querySelectorAll('[data-set-audio-rate]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.setAudioRate) - audioCfg.rate) < 0.05);
    btn.addEventListener('click', () => {
      audioCtrl.setRate(Number(btn.dataset.setAudioRate));
    });
  });

  document.querySelectorAll('[data-set-audio-ambient]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setAudioAmbient === audioCfg.ambient);
    btn.addEventListener('click', () => {
      audioCtrl.setAmbient(btn.dataset.setAudioAmbient, { preview: true });
    });
  });

  const audioChimeToggle = document.getElementById('toggle-audio-chime');
  if (audioChimeToggle) {
    audioChimeToggle.checked = audioCfg.chime;
    audioChimeToggle.addEventListener('change', (e) => {
      audioCtrl.setChime(e.target.checked);
    });
  }

  const audioLockToggle = document.getElementById('toggle-audio-lock');
  if (audioLockToggle) {
    audioLockToggle.checked = audioCfg.locked;
    audioLockToggle.addEventListener('change', (e) => {
      audioCtrl.setLock(e.target.checked);
    });
  }

  // Ajustes de Oración diaria y recordatorio
  const autoOpenDailyToggle = document.getElementById('toggle-auto-open-daily');
  if (autoOpenDailyToggle) {
    autoOpenDailyToggle.checked = state.autoOpenDaily;
    autoOpenDailyToggle.addEventListener('change', (e) => {
      state.autoOpenDaily = e.target.checked;
      localStorage.setItem(STORAGE.autoOpenDaily, String(state.autoOpenDaily));
      vibrate(12);
    });
  }

  const dailySelect = document.getElementById('select-daily-devotion');
  if (dailySelect) {
    dailySelect.value = state.dailyDevotion;
    dailySelect.addEventListener('change', (e) => {
      state.dailyDevotion = e.target.value;
      localStorage.setItem(STORAGE.dailyDevotion, state.dailyDevotion);
      resyncNativeDaily();
      if (state.vista === 'inicio') renderInicio();
    });
  }

  const dailyRemToggle = document.getElementById('toggle-daily-reminder');
  const dailyRemRow = document.getElementById('daily-reminder-time-row');
  const dailyRemTime = document.getElementById('input-daily-reminder-time');
  const dailyRemHint = document.getElementById('daily-reminder-hint');

  const syncDailyReminderUI = () => {
    if (dailyRemToggle) dailyRemToggle.checked = state.dailyReminder;
    if (dailyRemRow) dailyRemRow.hidden = !state.dailyReminder;
    if (dailyRemTime) dailyRemTime.value = state.dailyReminderTime;
    if (dailyRemHint) {
      dailyRemHint.textContent = state.dailyReminder
        ? `Activo · recordatorio diario a las ${state.dailyReminderTime}`
        : 'Apagado por defecto · te invita a rezar tu oración de hoy';
    }
  };
  syncDailyReminderUI();

  if (dailyRemToggle) {
    dailyRemToggle.addEventListener('change', async (e) => {
      state.dailyReminder = e.target.checked;
      localStorage.setItem(STORAGE.dailyReminder, String(state.dailyReminder));
      vibrate(12);
      if (isNativeAndroid()) {
        resyncNativeDaily({ requestPermission: state.dailyReminder });
      } else if (state.dailyReminder && 'Notification' in window && Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // continuar sin bloquear
        }
      }
      syncDailyReminderUI();
    });
  }

  if (dailyRemTime) {
    dailyRemTime.addEventListener('change', (e) => {
      state.dailyReminderTime = e.target.value || '08:00';
      localStorage.setItem(STORAGE.dailyReminderTime, state.dailyReminderTime);
      localStorage.removeItem(STORAGE.dailyReminderLast);
      resyncNativeDaily();
      syncDailyReminderUI();
    });
  }

  // Bloquear desplazamiento manual por defecto durante la voz guiada (solo mientras miras la oración activa)
  const blockManualScroll = (e) => {
    if (!audioCtrl.isLocked() || !audioCtrl.isPlaying() || !isViewingActiveAudio()) return;
    if (e.target?.closest?.('.sheet-card, #audio-dock')) return;
    e.preventDefault();
  };
  window.addEventListener('wheel', blockManualScroll, { passive: false });
  window.addEventListener('touchmove', blockManualScroll, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!audioCtrl.isLocked() || !audioCtrl.isPlaying() || !isViewingActiveAudio()) return;
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Space', 'Home', 'End'].includes(e.code)) {
      if (e.target?.closest?.('input, textarea')) return;
      e.preventDefault();
    }
  });

  // Controles de la guía interactiva
  document.getElementById('btn-launch-tour')?.addEventListener('click', () => startTour());
  document.getElementById('tour-skip')?.addEventListener('click', () => endTour());
  document.getElementById('tour-prev')?.addEventListener('click', () => {
    if (tourState.step > 0) {
      tourState.step -= 1;
      renderTourStep();
    }
  });
  document.getElementById('tour-next')?.addEventListener('click', () => {
    if (tourState.step < tourState.steps.length - 1) {
      tourState.step += 1;
      vibrate(12);
      renderTourStep();
    } else {
      vibrate(20);
      endTour();
    }
  });
  window.addEventListener('resize', positionTourSpotlight);
  window.addEventListener('scroll', positionTourSpotlight, { passive: true });

  // Cargar catálogo, citas de San Pablo de la Cruz, Reloj de la Pasión, Comunidad, Santos y Diario
  try {
    const [catalogo, reloj, citas, comunidad, santos, diario] = await Promise.all([
      fetchJSON('./contenido/catalogo.json'),
      fetchJSON('./contenido/reloj-pasion.json'),
      fetchJSON('./contenido/citas-san-pablo.json'),
      fetchJSON('./contenido/comunidad.json'),
      fetchJSON('./contenido/santos-pasionistas.json'),
      fetchJSON('./contenido/diario-espiritual.json'),
    ]);
    state.catalogo = catalogo;
    state.relojData = reloj;
    state.citasData = citas;
    state.comunidadData = comunidad;
    state.santosData = santos;
    state.diarioData = diario;
    state.cacheDevociones.set('reloj-pasion', reloj);
  } catch (err) {
    $root.innerHTML = `<div class="empty-state">Error al abrir el devocionario: ${esc(err.message)}</div>`;
    return;
  }

  const handleExternalRoute = (hash) => {
    if (!hash) return;
    if (hash === '#daily-autoplay') {
      if (audioCtrl.isActive()) return;
      if (!shouldAutoOpenDailyToday()) {
        if (state.vista !== 'inicio') navegar('#inicio');
        return;
      }
      const daily = getDailyPrayerInfo();
      if (!daily) return;
      markAutoOpenDailyToday();
      state.autoPlayDevocion = daily.dev.id;
      const targetHash = `#devocion/${daily.dev.id}`;
      if (window.location.hash === targetHash) {
        renderDevocion(daily.dev.id);
      } else {
        navegar(targetHash);
      }
      return;
    }
    if (window.location.hash === hash) {
      handleRoute();
    } else {
      navegar(hash);
    }
  };

  let pendingNativeRoute = '';
  if (!isNativeAndroid()) {
    registerOfflineSW();
  } else {
    const shellRes = await initNativeShell({
      onBackButton: handleNativeBackButton,
      onNotificationRoute: handleExternalRoute,
    });
    pendingNativeRoute = shellRes?.pendingRoute || '';
    resyncNativeHourly();
    resyncNativeDaily();
  }

  window.addEventListener('hashchange', handleRoute);

  let autoPlayAfterSplashId = null;
  const initialHash = (window.location.hash || '').trim();
  const hasExplicitDeepLink =
    Boolean(pendingNativeRoute && pendingNativeRoute !== '#daily-autoplay') ||
    Boolean(initialHash && initialHash !== '#' && initialHash !== '#inicio' && initialHash !== '#daily-autoplay');

  if (pendingNativeRoute && pendingNativeRoute !== '#daily-autoplay') {
    history.replaceState(null, '', pendingNativeRoute);
    await handleRoute();
  } else if (!hasExplicitDeepLink && shouldAutoOpenDailyToday()) {
    const daily = getDailyPrayerInfo();
    if (daily) {
      markAutoOpenDailyToday();
      autoPlayAfterSplashId = daily.dev.id;
      if (!localStorage.getItem(STORAGE.tourPrefix + 'general')) {
        state.pendingFirstRunTour = true;
      }
      history.replaceState(null, '', `#devocion/${daily.dev.id}`);
      await handleRoute();
    } else {
      await handleRoute();
    }
  } else {
    if (!hasExplicitDeepLink && window.location.hash !== '#inicio') {
      history.replaceState(null, '', '#inicio');
    }
    await handleRoute();
  }

  // Cortina breve de saludo (1.6 s, tocable para omitir) al abrir desde el icono y paso directo a la oración del día en autorreproducción (solo la 1.ª vez de cada día; sin tutoriales).
  // Si viene de un acceso directo (widget o notificación), entra de inmediato sin cortina.
  if (!hasExplicitDeepLink) {
    runWelcomeSplash(() => {
      if (
        autoPlayAfterSplashId &&
        state.vista === 'devocion' &&
        state.devocionActual === autoPlayAfterSplashId &&
        !audioCtrl.isActive()
      ) {
        startDailyAutoplayWithVolumeCheck(autoPlayAfterSplashId);
      }
    });
  }

  // Refrescar la tarjeta del Reloj de la Pasión cada minuto y avisar si cambió la hora
  setInterval(() => {
    checkHourlyExpiration();
    applyLiturgyStyle();
    checkDailyReminderNow();
    const todayKey = getLocalDateKey();
    const dayChanged = todayKey !== state.currentDateKey;
    if (dayChanged) {
      state.currentDateKey = todayKey;
    }

    const nowHour = new Date().getHours();
    const allowToday = state.hourlyMode !== 'viernes' || isFridaySpecial();
    const allowThisHour = !state.hourlyQuiet || !isQuietHour(nowHour);

    if (state.hourlyNotify && allowToday && allowThisHour && nowHour !== state.lastNotifiedHour && state.relojData) {
      state.lastNotifiedHour = nowHour;
      const item = state.relojData.horas.find((x) => x.hora === nowHour);
      if (item) {
        triggerHourlyAlert(item);
      }
    }
    if (state.vista === 'inicio') renderInicio();
    else if (state.vista === 'devocion' && state.devocionActual === 'reloj-pasion') {
      renderRelojView(state.relojData);
      if (audioCtrl.isActive()) audioCtrl.reapplyHighlight();
    } else if (dayChanged && state.vista === 'devocion' && state.devocionActual) {
      if (audioCtrl.isActive()) audioCtrl.stop();
      renderDevocion(state.devocionActual);
    }
  }, 60000);
}

init();
