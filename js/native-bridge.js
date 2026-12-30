// ==========================================================================
// Puente nativo Android (Capacitor) — No-op silencioso en navegador web
// Conecta: reproductor nativo en primer plano (MediaPlayer + MediaSession),
// notificaciones locales del Reloj 24h y recordatorio diario, y botón Atrás.
// ==========================================================================

function getCap() {
  return typeof window !== 'undefined' ? window.Capacitor || null : null;
}

export function isNativeAndroid() {
  const cap = getCap();
  if (!cap) return false;
  try {
    if (typeof cap.isNativePlatform === 'function') return Boolean(cap.isNativePlatform());
    return cap.platform === 'android';
  } catch {
    return false;
  }
}

function getPlugin(name) {
  const cap = getCap();
  return cap?.Plugins?.[name] || null;
}

let channelsReady = false;
let audioStateListenerBound = false;
const audioStateSubscribers = new Set();

export async function initNativeShell({ onBackButton, onNotificationRoute } = {}) {
  if (!isNativeAndroid()) return { pendingRoute: '' };

  let pendingRoute = '';

  // 1. Botón físico / gesto Atrás de Android
  const App = getPlugin('App');
  if (App && typeof onBackButton === 'function') {
    try {
      App.addListener('backButton', () => {
        const handled = onBackButton();
        if (!handled && typeof App.minimizeApp === 'function') {
          App.minimizeApp();
        }
      });
    } catch {
      // ignorar
    }
  }

  // 2. Canales y pulsación de notificaciones locales
  const LocalNotifications = getPlugin('LocalNotifications');
  if (LocalNotifications) {
    await ensureNotificationChannels(LocalNotifications);
    if (typeof onNotificationRoute === 'function') {
      try {
        LocalNotifications.addListener('localNotificationActionPerformed', (ev) => {
          const hash = ev?.notification?.extra?.route;
          if (hash) onNotificationRoute(hash);
        });
      } catch {
        // ignorar
      }
    }
  }

  // 3. Rutas abiertas desde widgets de pantalla de inicio o reapertura de la app
  const PrayerAudio = getPlugin('PrayerAudio');
  if (PrayerAudio && typeof onNotificationRoute === 'function') {
    try {
      PrayerAudio.addListener('routeRequested', (ev) => {
        if (ev?.route) onNotificationRoute(ev.route);
      });
      const pending = await PrayerAudio.consumePendingRoute?.();
      if (pending?.route) {
        pendingRoute = pending.route;
      }
    } catch {
      // ignorar
    }
  }

  return { pendingRoute };
}

async function ensureNotificationChannels(LocalNotifications) {
  if (channelsReady || !LocalNotifications?.createChannel) return;
  channelsReady = true;
  try {
    await LocalNotifications.createChannel({
      id: 'reloj-pasion',
      name: 'Reloj de la Pasión',
      description: 'Avisos cada hora con el misterio de la Pasión de Jesús',
      importance: 3,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: 'hora-nona',
      name: 'Hora Nona · Viernes 15:00',
      description: 'Recordatorio especial de la muerte del Señor los viernes a las 15:00',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: 'oracion-diaria',
      name: 'Oración diaria',
      description: 'Invitación diaria a tu devoción pasionista sugerida',
      importance: 3,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // ignorar en Android < 8
  }
}

export async function ensureNativeNotificationPermission() {
  if (!isNativeAndroid()) return false;
  const LocalNotifications = getPlugin('LocalNotifications');
  if (!LocalNotifications) return false;
  try {
    const cur = await LocalNotifications.checkPermissions();
    if (cur?.display === 'granted') return true;
    const req = await LocalNotifications.requestPermissions();
    return req?.display === 'granted';
  } catch {
    return false;
  }
}

// ---------------- Reproductor nativo en segundo plano (MediaPlayer + MediaSession) ----------------

export function hasNativeAudioPlayer() {
  return isNativeAndroid() && Boolean(getPlugin('PrayerAudio')?.playQueue);
}

export function onNativeAudioState(cb) {
  if (!hasNativeAudioPlayer() || typeof cb !== 'function') return () => {};
  audioStateSubscribers.add(cb);
  if (!audioStateListenerBound) {
    audioStateListenerBound = true;
    const PrayerAudio = getPlugin('PrayerAudio');
    try {
      PrayerAudio.addListener('stateChanged', (snap) => {
        audioStateSubscribers.forEach((fn) => {
          try {
            fn(snap);
          } catch {
            // ignorar
          }
        });
      });
    } catch {
      // ignorar
    }
  }
  return () => audioStateSubscribers.delete(cb);
}

export async function nativeAudioPlayQueue(payload) {
  const PrayerAudio = getPlugin('PrayerAudio');
  if (!PrayerAudio?.playQueue) return false;
  // Pedir permiso de notificación suavemente (Android 13+) para mostrar controles en pantalla de bloqueo
  ensureNativeNotificationPermission().catch(() => {});
  try {
    await PrayerAudio.playQueue(payload);
    return true;
  } catch {
    return false;
  }
}

export function nativeAudioToggle() {
  getPlugin('PrayerAudio')?.togglePlayPause?.().catch?.(() => {});
}

export function nativeAudioNext() {
  getPlugin('PrayerAudio')?.next?.().catch?.(() => {});
}

export function nativeAudioPrev() {
  getPlugin('PrayerAudio')?.prev?.().catch?.(() => {});
}

export function nativeAudioStop() {
  getPlugin('PrayerAudio')?.stop?.().catch?.(() => {});
}

export function nativeAudioSetOptions(opts) {
  getPlugin('PrayerAudio')?.setOptions?.(opts).catch?.(() => {});
}

export async function nativeAudioGetState() {
  const PrayerAudio = getPlugin('PrayerAudio');
  if (!PrayerAudio?.getState) return null;
  try {
    return await PrayerAudio.getState();
  } catch {
    return null;
  }
}

export async function getNativeMediaVolume() {
  if (!isNativeAndroid()) return null;
  const PrayerAudio = getPlugin('PrayerAudio');
  if (!PrayerAudio?.getMediaVolume) return null;
  try {
    return await PrayerAudio.getMediaVolume();
  } catch {
    return null;
  }
}

export function openNativeVolumePanel() {
  if (!isNativeAndroid()) return;
  getPlugin('PrayerAudio')?.openVolumePanel?.().catch?.(() => {});
}

export function nativeHaptic(kind = 'bead') {
  if (!isNativeAndroid()) return;
  getPlugin('PrayerAudio')?.haptic?.({ kind }).catch?.(() => {});
}

// ---------------- Notificaciones nativas del Reloj de la Pasión (IDs 1000..1099) ----------------

export async function syncNativeHourlyNotifications({
  enabled,
  mode,
  untilMs,
  quiet,
  relojData,
  requestPermission = false,
}) {
  if (!isNativeAndroid()) return;
  const LocalNotifications = getPlugin('LocalNotifications');
  if (!LocalNotifications) return;

  await ensureNotificationChannels(LocalNotifications);

  try {
    const pending = await LocalNotifications.getPending();
    const toCancel = (pending?.notifications || [])
      .filter((n) => n.id >= 1000 && n.id < 1100)
      .map((n) => ({ id: n.id }));
    if (toCancel.length) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }
  } catch {
    // continuar
  }

  if (!enabled || !relojData?.horas?.length) return;

  if (requestPermission) {
    const granted = await ensureNativeNotificationPermission();
    if (!granted) return;
  } else {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm?.display !== 'granted') return;
    } catch {
      return;
    }
  }

  const isQuiet = (h) => Boolean(quiet) && (h >= 22 || h <= 6);
  const notifications = [];
  const now = new Date();

  if (mode === '24h') {
    const limitMs = untilMs && untilMs > Date.now() ? untilMs : Date.now() + 24 * 60 * 60 * 1000;
    const cursor = new Date(now.getTime());
    cursor.setMinutes(0, 0, 0);
    cursor.setHours(cursor.getHours() + 1);

    let idx = 0;
    while (cursor.getTime() <= limitMs && idx < 24) {
      const h = cursor.getHours();
      if (!isQuiet(h)) {
        const item = relojData.horas.find((x) => x.hora === h);
        if (item) {
          const isFridayNona = cursor.getDay() === 5 && h === 15;
          notifications.push({
            id: 1000 + idx,
            title: isFridayNona
              ? '✝ Hora Nona · Viernes 15:00'
              : `${cursor.getDay() === 5 ? 'Viernes de la Pasión' : 'Reloj de la Pasión'} · ${item.etiqueta}`,
            body: isFridayNona
              ? 'Jesús muere en la Cruz. «Padre, a tus manos encomiendo mi espíritu» (Lc 23, 46).'
              : item.texto,
            channelId: isFridayNona ? 'hora-nona' : 'reloj-pasion',
            schedule: { at: new Date(cursor.getTime()), allowWhileIdle: true },
            extra: { route: '#reloj' },
          });
        }
      }
      cursor.setHours(cursor.getHours() + 1);
      idx += 1;
    }
  } else if (mode === 'viernes') {
    relojData.horas.forEach((item) => {
      if (isQuiet(item.hora)) return;
      const isNona = item.hora === 15;
      notifications.push({
        id: 1000 + item.hora,
        title: isNona ? '✝ Hora Nona · Viernes 15:00' : `Viernes de la Pasión · ${item.etiqueta}`,
        body: isNona
          ? 'Jesús muere en la Cruz. «Padre, a tus manos encomiendo mi espíritu» (Lc 23, 46).'
          : item.texto,
        channelId: isNona ? 'hora-nona' : 'reloj-pasion',
        schedule: { on: { weekday: 6, hour: item.hora, minute: 0 }, repeats: true, allowWhileIdle: true },
        extra: { route: '#reloj' },
      });
    });
  } else {
    relojData.horas.forEach((item) => {
      if (isQuiet(item.hora)) return;
      notifications.push({
        id: 1000 + item.hora,
        title: `Reloj de la Pasión · ${item.etiqueta}`,
        body: item.texto,
        channelId: 'reloj-pasion',
        schedule: { on: { hour: item.hora, minute: 0 }, repeats: true, allowWhileIdle: true },
        extra: { route: '#reloj' },
      });
    });
  }

  if (notifications.length) {
    try {
      await LocalNotifications.schedule({ notifications });
    } catch {
      // ignorar
    }
  }
}

// ---------------- Recordatorio diario de oración (IDs 2001..2007) ----------------

export async function syncNativeDailyNotification({
  enabled,
  timeStr,
  dailyDevotion,
  weeklyPlan,
  devociones,
  requestPermission = false,
}) {
  if (!isNativeAndroid()) return;
  const LocalNotifications = getPlugin('LocalNotifications');
  if (!LocalNotifications) return;

  await ensureNotificationChannels(LocalNotifications);

  try {
    const pending = await LocalNotifications.getPending();
    const toCancel = (pending?.notifications || [])
      .filter((n) => n.id >= 2000 && n.id < 2010)
      .map((n) => ({ id: n.id }));
    if (toCancel.length) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }
  } catch {
    // continuar
  }

  if (!enabled || !Array.isArray(devociones) || !devociones.length) return;

  if (requestPermission) {
    const granted = await ensureNativeNotificationPermission();
    if (!granted) return;
  } else {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm?.display !== 'granted') return;
    } catch {
      return;
    }
  }

  const [hh, mm] = String(timeStr || '08:00').split(':').map(Number);
  const hour = Number.isFinite(hh) ? hh : 8;
  const minute = Number.isFinite(mm) ? mm : 0;

  const notifications = [];
  if (dailyDevotion && dailyDevotion !== 'auto') {
    const dev = devociones.find((d) => d.id === dailyDevotion);
    if (dev) {
      notifications.push({
        id: 2001,
        title: `✝ Oración diaria · ${dev.titulo}`,
        body: 'Un momento para contemplar la Pasión del Señor.',
        channelId: 'oracion-diaria',
        schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { route: `#devocion/${dev.id}` },
      });
    }
  } else if (Array.isArray(weeklyPlan)) {
    weeklyPlan.forEach((plan, dayIdx) => {
      const dev = devociones.find((d) => d.id === plan.id);
      if (!dev) return;
      notifications.push({
        id: 2001 + dayIdx,
        title: `✝ ${plan.dia} · ${dev.titulo}`,
        body: plan.motivo,
        channelId: 'oracion-diaria',
        schedule: { on: { weekday: dayIdx + 1, hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { route: `#devocion/${dev.id}` },
      });
    });
  }

  if (notifications.length) {
    try {
      await LocalNotifications.schedule({ notifications });
    } catch {
      // ignorar
    }
  }
}
