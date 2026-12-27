// ==========================================================================
// Devocionario Pasionista — Aplicación de bolsillo 100% offline
// ==========================================================================

const STORAGE = {
  theme: 'dp_theme',
  font: 'dp_font',
  wakeLock: 'dp_wakelock',
  haptics: 'dp_haptics',
  smartReset: 'dp_smart_reset',
  showVariants: 'dp_show_variants',
  hourlyNotify: 'dp_hourly_notify',
  hourlyMode: 'dp_hourly_mode',       // '24h' | 'viernes' | 'indefinido'
  hourlyUntil: 'dp_hourly_until',     // timestamp ms para modo 24h
  hourlyQuiet: 'dp_hourly_quiet',     // descanso nocturno 22:00-06:00
  favorites: 'dp_favorites',
  beadsPrefix: 'dp_beads_',
  beadsMetaPrefix: 'dp_beads_meta_',
  tourPrefix: 'dp_tour_seen_v1_',
  setupDone: 'dp_initial_setup_v1',
};

const state = {
  catalogo: null,
  citasData: null,
  signoData: null,
  cacheDevociones: new Map(),
  relojData: null,
  vista: 'inicio',         // 'inicio' | 'reloj' | 'favoritos' | 'fuentes' | 'devocion' | 'signo'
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
  hourlyNotify: localStorage.getItem(STORAGE.hourlyNotify) === 'true',
  hourlyMode: localStorage.getItem(STORAGE.hourlyMode) || '24h',
  hourlyUntil: Number(localStorage.getItem(STORAGE.hourlyUntil) || '0'),
  hourlyQuiet: localStorage.getItem(STORAGE.hourlyQuiet) !== 'false',
  lastNotifiedHour: new Date().getHours(),
  currentDateKey: '',
  wakeLockEnabled: localStorage.getItem(STORAGE.wakeLock) === 'true',
  wakeLock: null,
};

const $root = document.getElementById('app-root');
const $btnBack = document.getElementById('btn-back');
const $topbarKicker = document.getElementById('topbar-kicker');
const $topbarTitle = document.getElementById('topbar-title');
const $offlineStatus = document.getElementById('offline-status');

// ---------------- Utilidades ----------------

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function vibrate(pattern = 16) {
  if (state.haptics && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
  }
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

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE.theme, theme);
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
  state.stanzaRevealIdx = null;
  state.cierreDoneReveal = false;
  const raw = (window.location.hash || '#inicio').slice(1);
  if (raw.startsWith('devocion/')) {
    const id = raw.slice('devocion/'.length);
    await renderDevocion(id);
    return;
  }
  if (raw === 'reloj') {
    await renderDevocion('reloj-pasion', { fromTab: true });
    return;
  }
  if (raw === 'signo') {
    await renderSignoView();
    return;
  }
  if (raw === 'favoritos') {
    state.vista = 'favoritos';
    renderFavoritos();
    return;
  }
  if (raw === 'fuentes') {
    state.vista = 'fuentes';
    renderFuentes();
    return;
  }
  state.vista = 'inicio';
  renderInicio();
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

function renderQuoteSheet() {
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
}

function openQuoteSheetById(citaId) {
  const todas = state.citasData?.citas || [];
  const foundIdx = todas.findIndex((c) => c.id === citaId);
  state.exploreCitaIdx = foundIdx >= 0 ? foundIdx : 0;
  renderQuoteSheet();
  openSheet('quote-sheet');
}

// ---------------- Vista: Inicio ----------------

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
  const q = state.busqueda.trim().toLowerCase();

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

  $root.innerHTML = `
    <section class="pocket-cover" id="cover-quote-card" role="button" tabindex="0" title="Toca para leer el contexto de esta carta">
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
  `;

  bindListEvents();

  const coverCard = document.getElementById('cover-quote-card');
  const nextBtn = document.getElementById('cover-next-quote');
  const signumBtn = document.getElementById('open-signum-btn');
  const portadaCitas = getCitasPortada();

  if (signumBtn) {
    signumBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      vibrate(14);
      navegar('#signo');
    });
  }

  if (nextBtn && portadaCitas.length > 1) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.fraseIdx = (state.fraseIdx + 1) % portadaCitas.length;
      vibrate(10);
      renderInicio();
    });
  }

  if (coverCard && state.citasData?.citas?.length) {
    const openContext = () => {
      vibrate(10);
      openQuoteSheetById(frase.id);
    };
    coverCard.addEventListener('click', (e) => {
      if (e.target.closest('#cover-next-quote') || e.target.closest('#open-signum-btn')) return;
      openContext();
    });
    coverCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openContext();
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
}

function renderDevotionCard(d) {
  const isFav = state.favoritos.has(d.id);
  return `
    <div class="devotion-card" data-open-devocion="${esc(d.id)}" role="button" tabindex="0">
      <div class="devotion-mark" aria-hidden="true">${marcaTipo(d.tipo)}</div>
      <div class="devotion-info">
        <h3>${esc(d.titulo)}</h3>
        <p>${esc(d.subtitulo)}</p>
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

// ---------------- Vista: Guardadas ----------------

function renderFavoritos() {
  setTopbar({
    kicker: 'Acceso rápido',
    title: 'Devociones guardadas',
    showBack: false,
  });
  updateBottomNav('favoritos');

  const items = state.catalogo.devociones.filter((d) => state.favoritos.has(d.id));
  $root.innerHTML = items.length
    ? `<div class="devotion-list">${items.map((d) => renderDevotionCard(d)).join('')}</div>`
    : `<div class="empty-state">
        <p>Todavía no has guardado ninguna devoción.</p>
        <p style="font-size:0.86rem;">Toca la estrella <strong>☆</strong> en cualquier devoción para tenerla siempre a mano.</p>
      </div>`;

  bindListEvents();
}

// ---------------- Vista: Fuentes y Créditos ----------------

function renderFuentes() {
  setTopbar({
    kicker: 'Patrimonio Pasionista',
    title: 'Fuentes y créditos',
    showBack: false,
  });
  updateBottomNav('fuentes');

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
                  .map(
                    (l) =>
                      `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`
                  )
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
                  .map(
                    (l) =>
                      `<a class="web-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nombre)} ↗</a>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `
    )
    .join('');

  $root.innerHTML = `
    ${creditosHtml}
    <div style="display:flex;flex-direction:column;gap:9px;margin-bottom:14px;">
      <button class="tour-launch-btn" id="fuentes-open-signo">
        <span>✝ Conocimiento del Carisma · El Signo Pasionista</span>
        <span>→</span>
      </button>
      <button class="tour-launch-btn" id="fuentes-launch-tour">
        <span>✦ Recorrer guía interactiva del devocionario</span>
        <span>→</span>
      </button>
    </div>
    <div class="note-box">
      Este devocionario de bolsillo reúne prácticas tradicionales de la espiritualidad pasionista para facilitar la oración personal y comunitaria sin necesidad de conexión a internet.
    </div>
    ${fuentesHtml}
    <div class="prayer-block">
      <div class="block-kicker">Uso sin conexión (PWA)</div>
      <h3 class="block-title">Cómo llevarlo en tu teléfono</h3>
      <p class="prayer-text" style="font-size:0.94rem;">
        Una vez abierto, todos los textos quedan guardados en tu dispositivo. En Android puedes tocar <strong>«Instalar aplicación»</strong> en el menú del navegador; en iPhone toca <strong>Compartir → Añadir a pantalla de inicio</strong>.
      </p>
    </div>
  `;

  document.getElementById('fuentes-open-signo')?.addEventListener('click', () => {
    vibrate(12);
    navegar('#signo');
  });

  const tourBtn = document.getElementById('fuentes-launch-tour');
  if (tourBtn) {
    tourBtn.addEventListener('click', () => startTour());
  }
}

// ---------------- Vista: Conocimiento del Carisma (El Signo Pasionista) ----------------

async function renderSignoView() {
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
    vibrate(10);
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
    renderSignoView();
  });
}

// ---------------- Vista: Lectura de Devoción ----------------

async function renderDevocion(id, opts = {}) {
  state.vista = 'devocion';
  state.devocionActual = id;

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
}

function renderReaderHeader(data) {
  const isFav = state.favoritos.has(data.id);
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
    </header>
  `;
}

function bindReaderFav(id) {
  const btn = document.getElementById('reader-fav-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    toggleFavorito(id);
    const isFav = state.favoritos.has(id);
    btn.classList.toggle('is-fav', isFav);
    btn.innerHTML = `<span>${isFav ? '★' : '☆'}</span><span>${isFav ? 'Guardada' : 'Guardar'}</span>`;
  });
}

// ---------------- Renderizador: Reloj de la Pasión ----------------

function renderRelojView(data) {
  checkHourlyExpiration();
  const now = new Date();
  const lit = getLiturgyState();
  const isNona = lit === 'hora-nona';
  const isViernes = lit === 'viernes';
  const h = now.getHours();
  const current = data.horas.find((x) => x.hora === h) || data.horas[0];
  const relojTexto = `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const noche = data.horas.filter((x) => x.periodo === 'noche');
  const dia = data.horas.filter((x) => x.periodo === 'dia');

  const renderRows = (list) =>
    list
      .map(
        (x) => `
      <div class="hour-row ${x.hora === h ? 'is-now' : ''}" ${x.hora === h ? 'id="current-hour-row"' : ''}>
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

    <section class="clock-hero">
      <div class="clock-now-pill">
        <span class="live-dot"></span>
        <span>${isNona ? '✝ Hora Nona · Viernes ' : isViernes ? 'Viernes de la Pasión · ' : 'Hora actual · '}${esc(relojTexto)}</span>
      </div>
      <p class="clock-now-mystery">${esc(current.texto)}</p>
      <p class="clock-jaculatoria">${esc(data.jaculatoriaSugerida)}</p>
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
        <strong>Nota:</strong> al activarse dura por defecto <strong>24 horas</strong> para evitar molestias si se toca por error. En navegador avisa mientras la app esté abierta; con la pantalla apagada funcionará al empaquetar la versión Android (APK).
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

      if ('Notification' in window && Notification.permission === 'default') {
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
      renderRelojView(data);
    });
  });

  const quietToggle = document.getElementById('toggle-hourly-quiet');
  if (quietToggle) {
    quietToggle.addEventListener('change', (e) => {
      state.hourlyQuiet = e.target.checked;
      localStorage.setItem(STORAGE.hourlyQuiet, String(state.hourlyQuiet));
      vibrate(10);
      renderRelojView(data);
    });
  }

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
    ${renderReaderHeader(data)}
    ${variantTabs}
    ${dayTabs}
    ${variante.nota ? `<div class="note-box">${esc(variante.nota)}</div>` : ''}

    <div class="progress-strip">
      <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
      <span class="progress-label">${doneCount}/${allBeadIds.length}</span>
      <button class="mini-guide-btn" id="corona-guide-btn" title="Ver guía interactiva">? Guía</button>
      <button class="reset-btn" id="reset-beads">Reiniciar</button>
    </div>

    ${inicioHtml}
    ${misteriosHtml}
    ${cierreHtml}
    ${relatedHtml}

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
      state.varianteActiva[data.id] = btn.dataset.selectVar;
      renderCoronaView(data);
    });
  });

  $root.querySelectorAll('[data-select-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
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
      vibrate(10);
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
      <article class="prayer-block">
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
      <article class="prayer-block">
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

      <article class="prayer-block ${allDone ? 'is-complete' : ''}">
        <div class="block-kicker">${esc(est.romano)} Estación</div>
        <h3 class="block-title">${esc(est.titulo)}</h3>

        ${data.aclamacion
          .map((l) => `<div class="vr-row"><span class="vr-rol">${esc(l.rol)}</span><span>${esc(l.texto)}</span></div>`)
          .join('')}

        ${
          est.lectura
            ? `<div class="scripture-box" style="margin-top:11px;">${esc(est.lectura)} ${est.cita ? `<span class="scripture-ref">(${esc(est.cita)})</span>` : ''}</div>`
            : ''
        }

        ${est.silencio ? `<span class="silence-tag">Breve silencio de adoración</span>` : ''}
        ${est.meditacion ? `<p class="prayer-text">${esc(est.meditacion)}</p>` : ''}
        ${est.oracion ? `<p class="prayer-text" style="margin-top:10px;"><em>${esc(est.oracion)}</em></p>` : ''}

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
      <div style="display:flex;gap:6px;">
        <button class="mini-guide-btn" id="vc-toggle-grid">${state.vcVistaGrid ? 'Paso a paso' : 'Ver las 14'}</button>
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
    vibrate(10);
    renderViacrucisView(data);
  });

  document.getElementById('vc-reset')?.addEventListener('click', () => {
    resetBeadMap(beadKey);
    state.vcPaso = 0;
    state.vcVistaGrid = false;
    vibrate(10);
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
    ${renderReaderHeader(data)}
    ${variantTabs}

    ${variante.nota ? `<div class="note-box">${esc(variante.nota)}</div>` : ''}

    ${variante.items
      .map(
        (item) => `
      <article class="grado-item">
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
        ? `<article class="prayer-block">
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

    <article class="prayer-block">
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
        const showInvoc = isDone && state.stanzaRevealIdx === idx;
        const nextLabel =
          idx < data.palabras.length - 1
            ? `Continuar · ${data.palabras[idx + 1].numero} ↓`
            : 'Ir a la Oración conclusiva ↓';
        return `
        <article class="prayer-block ${isDone ? 'is-complete' : ''}" id="palabra-${idx}">
          <div class="block-kicker">${esc(p.numero)} · ${esc(p.cita)}</div>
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
        vibrate(10);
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
    ? `<article class="prayer-block">
        <div class="block-kicker">Invocación inicial</div>
        ${data.apertura.map((l) => `<p class="prayer-text" style="margin:3px 0;">${esc(l)}</p>`).join('')}
      </article>`
    : '';

  const bloquesHtml = data.bloques
    .map(
      (b) => `
      <article class="prayer-block">
        <div class="block-kicker">Respuesta: ${esc(b.respuesta)}</div>
        <div class="litany-table">
          ${b.lineas
            .map(
              (linea) => `
            <div class="litany-row">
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
    ? `<article class="prayer-block">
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
    ? `<article class="prayer-block">
        ${data.antifona
          .map((line) => `<div class="vr-row"><span class="vr-rol">${esc(line.rol)}</span><span>${esc(line.texto)}</span></div>`)
          .join('')}
      </article>`
    : '';

  const oracionHtml = data.oracionFinal
    ? `<article class="prayer-block">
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
          (est) => `<p class="poem-stanza">${est.map((v) => esc(v)).join('<br/>')}</p>`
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

function openSheet(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  el.setAttribute('aria-hidden', 'false');
}

function closeSheet(id) {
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
      title: 'El Signo Pasionista y San Pablo de la Cruz',
      body: 'Toca el Emblema Pasionista de la izquierda para descubrir el significado de cada parte de nuestro escudo, toca la frase para leer el contexto de la carta, o pulsa ↻ para cambiar rápido.',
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
      title: 'Papel, letra y ajustes de rezo',
      body: 'Elige entre Marfil, Breviario (sepia) o Vigilia (oscuro), ajusta el tamaño de letra, mantén la pantalla encendida o activa otras modalidades de rezo además de las tradicionales.',
    },
    {
      view: 'inicio',
      selector: '[data-open-devocion="cinco-llagas"]',
      title: 'Coronas con cuentas del rosario pasionista',
      body: 'Dentro de las Cinco Llagas y los Siete Dolores encontrarás las cuentas de madera negra y medallas de nuestro hábito, con vibración suave y paso automático al siguiente misterio.',
    },
    {
      view: 'inicio',
      selector: '.bottom-nav [data-nav="inicio"]',
      title: 'Barra inferior · Inicio',
      body: 'Desde esta barra te mueves por todo el devocionario. «Inicio» te regresa siempre a la portada con el buscador y la lista completa de devociones.',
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
      title: 'Barra inferior · Guardadas',
      body: 'Toca la estrella ☆ en tus devociones favoritas para tenerlas reunidas aquí y abrirlas en un toque.',
    },
    {
      view: 'fuentes',
      selector: '.bottom-nav [data-nav="fuentes"]',
      title: 'Barra inferior · Fuentes y créditos',
      body: 'Consulta las fuentes impresas, nuestra comunidad, el Signo Pasionista y vuelve a ver esta guía cuando gustes. Al cerrar, regresarás al Inicio.',
    },
  ],
  corona: [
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
      title: 'Avance guardado sin conexión',
      body: 'Tus cuentas quedan guardadas en tu dispositivo aunque cierres la app. Toca «Reiniciar» para volver a empezar o «? Guía» para ver estos consejos cuando gustes.',
    },
    {
      selector: '.bead-tray[data-tray="0"]',
      title: 'Cuentas de nuestro rosario pasionista',
      body: 'Las cuentas de madera negra y las medallas ovaladas evocan el rosario de nuestro hábito. Toca cada cuenta o pulsa «+ Cuenta» con el pulgar: vibrará suavemente en cada cuenta —y un poco más en las medallas— y al terminar un misterio avanzará solo al siguiente.',
      tryVibration: true,
    },
  ],
  reloj: [
    {
      selector: '.clock-hero',
      title: 'Acompañar a Jesús en esta hora',
      body: 'Esta tarjeta sigue la hora real de tu teléfono para recordarte qué vivía Jesús en este mismo momento de su Pasión.',
    },
    {
      selector: '.hourly-notify-card',
      title: 'Avisos cada hora sin molestias',
      body: 'Viene apagado por defecto. Si lo enciendes, dura solo 24 horas para no incomodar si se tocó por error; al activarlo podrás elegir entre «Solo 24 h», «Solo viernes» o «Indefinido», y mantener silencio en la madrugada (22:00 a 06:00).',
    },
    {
      selector: '#current-hour-row',
      title: 'Las 24 horas de noche y día',
      body: 'Tu hora actual aparece marcada en rojo pasionista dentro de las Horas de la noche (19:00–06:00) y del día (07:00–18:00). Los viernes a las 15:00 (Hora Nona) se recuerda de manera especial la muerte del Señor.',
    },
  ],
  palabras: [
    {
      selector: '[data-mark-word="0"]',
      title: 'Avanza a tu ritmo en cada Palabra',
      body: 'Al terminar de meditar cada Palabra de Jesús en la Cruz, toca este botón para marcarla: sentirás una vibración suave y la pantalla avanzará automáticamente a la siguiente.',
      tryVibration: true,
    },
  ],
};

const tourState = {
  active: false,
  key: 'general',
  steps: [],
  step: 0,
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
      renderFavoritos();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } else if (viewName === 'fuentes') {
    if (state.vista !== 'fuentes') {
      state.vista = 'fuentes';
      renderFuentes();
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
  // Filtrar solo pasos cuyo elemento exista en la vista actual (o pasos que cambian a otra pestaña)
  const validSteps = rawSteps.filter((s) => (s.view && s.view !== 'inicio') || document.querySelector(s.selector));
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
  launchTourWithSteps(sectionKey, steps);
}

function maybeAutoSectionTour(sectionKey) {
  if (tourState.active) return;
  if (localStorage.getItem(STORAGE.tourPrefix + sectionKey)) return;
  const expectedDevocion = state.devocionActual;
  setTimeout(() => {
    if (
      !tourState.active &&
      state.vista === 'devocion' &&
      state.devocionActual === expectedDevocion &&
      !localStorage.getItem(STORAGE.tourPrefix + sectionKey)
    ) {
      startSectionTour(sectionKey);
    }
  }, 420);
}

function endTour({ fromRoute = false } = {}) {
  const finishedKey = tourState.key || 'general';
  tourState.active = false;
  localStorage.setItem(STORAGE.tourPrefix + finishedKey, '1');
  const layer = document.getElementById('tour-layer');
  if (layer) {
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
  }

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
  if (!('serviceWorker' in navigator)) {
    if ($offlineStatus) {
      $offlineStatus.innerHTML = '<span class="status-dot" style="background:#B88322;"></span><span>Modo local activo</span>';
    }
    return;
  }
  try {
    await navigator.serviceWorker.register('./sw.js');
    if ($offlineStatus) {
      $offlineStatus.innerHTML = '<span class="status-dot"></span><span>Listo para usarse 100% sin conexión</span>';
    }
  } catch {
    if ($offlineStatus) {
      $offlineStatus.innerHTML = '<span class="status-dot" style="background:#B88322;"></span><span>Caché offline disponible al servir por HTTP/HTTPS</span>';
    }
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

  let closed = false;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    splash.classList.add('is-hiding');
    setTimeout(() => {
      splash.hidden = true;
      splash.setAttribute('aria-hidden', 'true');
      splash.classList.remove('is-hiding');
      onDone();
    }, 440);
  };

  splash.addEventListener('click', dismiss, { once: true });
  setTimeout(dismiss, 1600);
}

// ---------------- Inicialización ----------------

async function init() {
  // Limpiar cualquier estado temporal de vistas previas de desarrollo
  localStorage.removeItem('dp_liturgy_preview');
  localStorage.removeItem('dp_friday_preview');

  applyTheme(localStorage.getItem(STORAGE.theme) || 'marfil');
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
    vibrate(10);
    closeInitialSetup();
  });
  document.getElementById('setup-prev')?.addEventListener('click', () => {
    if (setupState.step > 0) {
      setupState.step -= 1;
      vibrate(10);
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
  $btnBack.addEventListener('click', () => navegar('#inicio'));
  document.getElementById('btn-settings').addEventListener('click', () => openSheet('settings-sheet'));
  document.getElementById('btn-prayers').addEventListener('click', () => openSheet('prayers-sheet'));

  document.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', () => closeSheet(el.dataset.closeSheet));
  });

  document.getElementById('quote-prev')?.addEventListener('click', () => {
    state.exploreCitaIdx -= 1;
    vibrate(10);
    renderQuoteSheet();
  });
  document.getElementById('quote-next')?.addEventListener('click', () => {
    state.exploreCitaIdx += 1;
    vibrate(10);
    renderQuoteSheet();
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme));
  });

  document.querySelectorAll('[data-set-font]').forEach((btn) => {
    btn.addEventListener('click', () => applyFont(btn.dataset.setFont));
  });

  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navegar(`#${btn.dataset.nav}`));
  });

  // Controles de la guía interactiva
  document.getElementById('btn-launch-tour')?.addEventListener('click', () => startTour());
  document.getElementById('tour-skip')?.addEventListener('click', () => endTour());
  document.getElementById('tour-prev')?.addEventListener('click', () => {
    if (tourState.step > 0) {
      tourState.step -= 1;
      vibrate(10);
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

  // Cargar catálogo, citas de San Pablo de la Cruz y Reloj de la Pasión de inicio
  try {
    const [catalogo, reloj, citas] = await Promise.all([
      fetchJSON('./contenido/catalogo.json'),
      fetchJSON('./contenido/reloj-pasion.json'),
      fetchJSON('./contenido/citas-san-pablo.json'),
    ]);
    state.catalogo = catalogo;
    state.relojData = reloj;
    state.citasData = citas;
    state.cacheDevociones.set('reloj-pasion', reloj);
  } catch (err) {
    $root.innerHTML = `<div class="empty-state">Error al abrir el devocionario: ${esc(err.message)}</div>`;
    return;
  }

  window.addEventListener('hashchange', handleRoute);
  await handleRoute();
  registerOfflineSW();

  // Mostrar saludo pasionista breve (1 vez por sesión) y en la 1.ª ejecución abrir la configuración inicial
  runWelcomeSplash(() => {
    const maybeStartGeneralTour = () => {
      if (!localStorage.getItem(STORAGE.tourPrefix + 'general') && state.vista === 'inicio') {
        setTimeout(() => startTour(), 320);
      }
    };

    if (!localStorage.getItem(STORAGE.setupDone)) {
      setTimeout(() => openInitialSetup(maybeStartGeneralTour), 220);
    } else {
      maybeStartGeneralTour();
    }
  });

  // Refrescar la tarjeta del Reloj de la Pasión cada minuto y avisar si cambió la hora
  setInterval(() => {
    checkHourlyExpiration();
    applyLiturgyStyle();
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
    } else if (dayChanged && state.vista === 'devocion' && state.devocionActual) {
      renderDevocion(state.devocionActual);
    }
  }, 60000);
}

init();
