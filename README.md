# Devocionario Pasionista · Memoria de la Pasión

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25699651.svg)](https://doi.org/10.5281/zenodo.25699651)

> *«La Pasión de Jesús es la obra más grande y estupenda del amor de Dios.»* — San Pablo de la Cruz

Aplicación web progresiva (**PWA**) y aplicación nativa para **Android (APK)** de bolsillo, **100 % offline-first**, con **audio neuronal Opus offline** y **widgets nativos del Reloj de la Pasión**, sin rastreadores y sin dependencias externas, concebida para la oración personal y comunitaria en la espiritualidad de la **Congregación de la Pasión de Jesucristo (Misioneros Pasionistas)**.

- **Aplicación web (instalable en móvil y escritorio):** https://gmhh801.github.io/devocionario-pasionista/
- **Aplicación Android (APK firmada, `~17 MB`, Android 6.0+):** [Descargar `Devocionario-Pasionista-v0.5.0.apk`](https://github.com/gmhh801/devocionario-pasionista/releases/download/v0.5.0/Devocionario-Pasionista-v0.5.0.apk) · [Ver todos los lanzamientos](https://github.com/gmhh801/devocionario-pasionista/releases)
- **Versión actual:** `v0.5.0`
- **Aplicación hermana:** [Cinco Llagas · Contemplación 3D](https://gmhh801.github.io/cinco-llagas/) ([Android](https://github.com/gmhh801/cinco-llagas/releases/latest))
- **Edición digital, recopilación y diseño:** Geovani Misael Hernández ([ORCID `0009-0005-8161-5166`](https://orcid.org/0009-0005-8161-5166) · [Portafolio](https://gmhh801.github.io/))
- **Desarrollo técnico:** asistido por IA (Antigravity)

---

## Descarga e instalación en Android (APK)

1. Descarga el archivo firmado **[`Devocionario-Pasionista-v0.5.0.apk`](https://github.com/gmhh801/devocionario-pasionista/releases/download/v0.5.0/Devocionario-Pasionista-v0.5.0.apk)** desde la sección de [Releases de GitHub](https://github.com/gmhh801/devocionario-pasionista/releases/tag/v0.5.0).
2. Ábrelo desde tu gestor de descargas en Android (si es la primera vez, autoriza *Instalar aplicaciones desconocidas* para tu navegador o gestor de archivos).
3. Una vez instalada (`com.pasionistasreg.devocionario`, `minSdk 23`, `targetSdk 35`), la app funciona **100 % sin conexión** e incluye:
   - **Dos widgets nativos de pantalla de inicio (sin WebView):**
     - **Reloj de la Pasión (Esfera circular monoaguja, 2×2):** `RelojAnalogWidgetProvider` con esfera circular transparente (sin caja rectangular), fondo con el **mosaico bizantino de la hora actual**, aguja dorada única monástica en tiempo real, cruz carmesí a las 3:00 (Hora Nona), píldora horaria superior y cápsula con el misterio sobre la aguja; abre directamente en `#reloj`.
     - **Portada del día · Devocionario (adaptativo 4×1 por defecto, hasta 4×2):** `RelojWidgetProvider` sincronizado con la tarjeta dinámica del encabezado (*Fiesta pasionista del día* con retrato → *Diario Espiritual* del 23 nov al 1 ene → *Carta de San Pablo de la Cruz* el resto del año), con botón `↻` y apertura directa en `#santos/<id>`, `#diario/<id>` o `#cita/<id>`.
   - **Cortina inicial en video offline y entrada directa a la oración del día:** video ligero del Signo Pasionista bordado (`332 KB`, `prefers-reduced-motion`, tocable para omitir) que abre directamente en la oración recomendada del día la primera vez de cada jornada (y en *Inicio* en aperturas posteriores del mismo día), sin tutoriales intrusivos en el arranque (en la 1.ª ejecución lanza la guía general al concluir o salir de la primera oración).
   - **Audio continuo persistente con pausa automática en silencio (`MediaPlayer` + `MediaSession`):** servicio nativo en primer plano con controles en la pantalla de bloqueo, reproductor persistente al navegar entre vistas con botón **`↗ Volver`**, pausa automática al detectar volumen multimedia `0` con aviso y acceso al panel de volumen, **háptica nativa Android (`VibrationEffect`)** tanto al tocar cuentas como durante la autorreproducción (incluso con la pantalla apagada), desplazamiento progresivo (*teleprompter*) y sincronización en vivo de segunda voz, cuentas y estaciones.
   - **Notificaciones locales nativas en segundo plano:** Reloj de la Pasión 24h (*Solo 24 h*, *Solo viernes*, *Indefinido*, descanso nocturno 22:00–06:00 y canal especial *Hora Nona · Viernes 15:00*) y *Recordatorio diario de oración*.
   - **Configuración modular e integración nativa moderna:** menú de *Ajustes* en 2 niveles (*Esenciales* + *Avanzados*), papel *Breviario* por defecto, soporte Android 15 *Edge-to-Edge*, botón/gesto Atrás, iconos vectoriales adaptativos del Signo Pasionista y pantalla de arranque XML.

---

## Contenido incluido (`app/contenido/`)

| Devoción / Módulo | Descripción |
| --- | --- |
| **El Reloj de la Pasión** | Las 24 horas en compañía de Jesús, ilustrado con 6 mosaicos bizantinos (`app/imagenes/reloj/`), acompañamiento automático por hora y reproducción serena en audio. |
| **Corona de las Cinco Llagas** | Devoción propia de la Congregación de la Pasión, con contador interactivo de cuentas, modalidades alternativas, audio sincronizado y enlace a la app hermana *Cinco Llagas · Contemplación 3D*. |
| **Corona de la Virgen Dolorosa** | Los Siete Dolores de María Santísima con contador de cuentas y audio sincronizado. |
| **Viacrucis** | Las 14 estaciones ilustradas con mosaicos en WebP y recitación neuronal a dos voces. |
| **Grados de la Pasión** | Escala e invocaciones al Señor en su Pasión con audio offline. |
| **Las Siete Palabras en la Cruz** | Oración y contemplación desde el trono de la Cruz con audio offline. |
| **Letanías de la Pasión y de la Virgen Dolorosa** | Invocaciones, súplicas y oraciones finales con recitación a dos voces. |
| **No me mueve, mi Dios…** | Soneto clásico anónimo a Cristo Crucificado con audio offline. |
| **Diario Espiritual de San Pablo de la Cruz (1720–1721)** | Traducción íntegra al español de dominio público de los 40 días de retiro en San Carlos de Castellazzo (34 entradas, 79 párrafos), lector por meses, progreso guardado y escucha sincronizada párrafo a párrafo. |
| **15 Santos y Beatos Pasionistas** | Semblanzas, frases, oraciones y retratos normalizados (6 mosaicos bizantinos + 9 retratos históricos verificados de Wikimedia Commons). |
| **Sentencias de San Pablo de la Cruz** | Selección contextualizada de 28 sentencias epistolares con audio offline. |
| **Comunidad (4 secciones)** | *Carisma* (Diario Espiritual, Santos y Beatos, Signo Pasionista interactivo), *Provincia* (Provincia de Cristo Rey, Pastoral Vocacional `@pvpasionistareg`, Familia Pasionista), *Iglesia* (Santa Sede, encíclicas del Papa León XIV offline y enlaces a diócesis de México y RD) y *Fuentes* (incluyendo enlace recíproco a *Cinco Llagas · Contemplación 3D*). |
| **Cuaderno personal de intenciones** | Espacio 100 % privado en el dispositivo (nunca se comparte) para añadir, categorizar, fijar, ofrecer diariamente («En tu oración hoy») y pasar a «Agradecidas». |

## Características técnicas, diseño fluido y benchmarks

- **100 % offline-first (`Service Worker` + Opus):** los 285 audios neuronales en **Opus 20 kbps mono (`voip`)**, 4 clips nativos a Opus 40 kbps y cortina inicial en video (`332 KB`, precacheados en `devocionario-pasionista-v1.8.0`).
- **Diseño fluido y accesibilidad (`app/js/fluid-motion.js`):**
  - Motor ligero de física de resortes sin dependencias: hojas modales arrastrables 1:1 con tirador (*grabber*), proyección de velocidad, *rubber-banding* e interrumpibilidad en vuelo (*Ajustes*, *Oraciones comunes* y *Cartas de San Pablo*).
  - Respuesta táctil inmediata en *pointer-down*, reproductor `#audio-dock` simétrico con progreso en GPU (`scaleX`), transición serena entre temas (*Marfil*, *Breviario*, *Vigilia*) y háptica curada para momentos significativos.
  - Accesibilidad completa del sistema: `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast: more`, contraste **WCAG AA** verificado en el acento dorado, `text-wrap: balance/pretty`, `hyphens: auto`, `tabular-nums` en relojes/contadores e interlineado óptico unificado.
- **Benchmarks verificados en dispositivo físico (Samsung Galaxy A36):**
  - Arranque en frío promedio: **`812 ms`** · RAM total PSS: **`120.7 MB`** · Fluidez: **`19 ms` p50** (`2.04 %` *janky frames*) · APK firmada con R8: **`~16 MB`**.
- **Puente nativo transparente (`app/js/native-bridge.js`):** habilita audio en primer plano, widgets y notificaciones locales en Android mientras actúa como *no-op* silencioso en navegadores web, manteniendo intacta la PWA en GitHub Pages.
- **Portada dinámica de calendario y 9 tutoriales interactivos:** portada automática por fecha (fiestas pasionistas, *Diario Espiritual* del 23 de noviembre al 1 de enero, *Cartas* el resto del año), devoción sugerida por día de la semana, catálogo plegable en 2 niveles y 9 guías contextuales auditadas.

---

## Fuentes devocionales consultadas

1. **Nuevo Devoto de la Pasión** — P. Fernando Piélagos Mediavilla, C.P. · Misioneros Pasionistas, Vicariato «Santa María de Guadalupe», México (hoy integrado en la [Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com)).
2. **«Nuestra» Pasión** — P. Pablo García Macho, C.P. ([Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com); ed. original: Ediciones Sígueme, España) · Reedición consultada: Ediciones Misioneros Pasionistas, [Provincia de Cristo Rey](https://www.pasionistasreg.com), México D.F., 2015 (con cesión de derechos).
3. **Preghiere e Canti — Missionari Passionisti** (trad. fiel del italiano) — Commissione Apostolato DOL · Centro Missionario Passionista, Calvi Risorta / Nápoles, 2010 — [Provincia MAPRAES](https://www.mapraes.org).
4. **Diario Espiritual de San Pablo de la Cruz (1720–1721)** — Traducción íntegra al español de dominio público del retiro de cuarenta días en San Carlos de Castellazzo.

---

## Uso local y compilación Android

### Versión web (PWA)
```bash
cd app
python3 -m http.server 8080
```
Abre `http://localhost:8080` en el navegador.

### Compilación de APK Android (Capacitor 7)
Requiere Node.js, JDK 17+ y Android SDK. Las llaves de firma permanecen siempre fuera de Git (`~/.android-keys/` y `android/keystore.properties`, bloqueados en `.gitignore`):

```bash
npm install
./build-apk.sh            # Sincroniza app/, compila y firma en dist/
./benchmark-android.sh    # Mide arranque en frío, RAM y fluidez en dispositivo vía ADB
```

---

## Licencia y aclaración de derechos

- **Código fuente de la aplicación** (HTML, CSS, JavaScript, motor de audio, física de gestos, capa nativa Android/Java, widgets, Service Worker, manifiesto e íconos SVG propios): distribuido bajo licencia **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)** — ver [LICENSE](LICENSE).
- **Textos devocionales, fuentes tradicionales y retratos:** los rezos, letanías y meditaciones pertenecen a la tradición litúrgica y espiritual pasionista y a las ediciones impresas debidamente acreditadas en la sección **Fuentes**; los retratos históricos de los Santos y Beatos provienen de Wikimedia Commons bajo licencias de dominio público o `CC BY-SA 4.0`, y todo se ofrece con fines exclusivamente pastorales, devocionales y de preservación sin ánimo de lucro.
