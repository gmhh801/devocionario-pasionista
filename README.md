# Devocionario Pasionista · Memoria de la Pasión

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25699651.svg)](https://doi.org/10.5281/zenodo.25699651)

> *«La Pasión de Jesús es la obra más grande y estupenda del amor de Dios.»* — San Pablo de la Cruz

Aplicación web progresiva (**PWA**) y aplicación nativa para **Android (APK)** de bolsillo, **100 % offline-first**, con **audio neuronal Opus offline**, sin rastreadores y sin dependencias externas, concebida para la oración personal y comunitaria en la espiritualidad de la **Congregación de la Pasión de Jesucristo (Misioneros Pasionistas)**.

- **Aplicación web (instalable en móvil y escritorio):** https://gmhh801.github.io/devocionario-pasionista/
- **Aplicación Android (APK firmada, `15.7 MB`, Android 6.0+):** [Descargar `Devocionario-Pasionista-v0.3.2.apk`](https://github.com/gmhh801/devocionario-pasionista/releases/download/v0.3.2/Devocionario-Pasionista-v0.3.2.apk) · [Ver todos los lanzamientos](https://github.com/gmhh801/devocionario-pasionista/releases)
- **Versión actual:** `v0.3.2`
- **Edición digital, recopilación y diseño:** Geovani Misael Hernández ([ORCID `0009-0005-8161-5166`](https://orcid.org/0009-0005-8161-5166) · [Portafolio](https://gmhh801.github.io/))
- **Desarrollo técnico:** asistido por IA (Antigravity)

---

## Descarga e instalación en Android (APK)

1. Descarga el archivo firmado **[`Devocionario-Pasionista-v0.3.2.apk`](https://github.com/gmhh801/devocionario-pasionista/releases/download/v0.3.2/Devocionario-Pasionista-v0.3.2.apk)** desde la sección de [Releases de GitHub](https://github.com/gmhh801/devocionario-pasionista/releases/tag/v0.3.2).
2. Ábrelo desde tu gestor de descargas en Android (si es la primera vez, autoriza *Instalar aplicaciones desconocidas* para tu navegador o gestor de archivos).
3. Una vez instalada (`com.pasionistasreg.devocionario`, `minSdk 23`, `targetSdk 35`), la app funciona **100 % sin conexión** e incluye:
   - **Audio continuo con pantalla bloqueada (`MediaPlayer` + `MediaSession`):** servicio nativo en primer plano con controles en la pantalla de bloqueo (*Anterior*, *Pausar/Continuar*, *Siguiente*, *Detener*) y sincronización automática de cuentas y estaciones al volver a la app.
   - **Notificaciones locales nativas en segundo plano:** Reloj de la Pasión 24h (*Solo 24 h*, *Solo viernes*, *Indefinido*, descanso nocturno 22:00–06:00 y canal especial *Hora Nona · Viernes 15:00*) y *Recordatorio diario de oración*.
   - **Integración nativa moderna:** soporte Android 15 *Edge-to-Edge*, botón/gesto Atrás, iconos vectoriales adaptativos del Signo Pasionista y pantalla de arranque XML.

---

## Contenido incluido (`app/contenido/`)

| Devoción / Módulo | Descripción |
| --- | --- |
| **El Reloj de la Pasión** | Las 24 horas en compañía de Jesús, ilustrado con 6 mosaicos bizantinos (`app/imagenes/reloj/`), acompañamiento automático por hora y reproducción serena en audio. |
| **Corona de las Cinco Llagas** | Devoción propia de la Congregación de la Pasión, con contador interactivo de cuentas, modalidades alternativas y audio sincronizado. |
| **Corona de la Virgen Dolorosa** | Los Siete Dolores de María Santísima con contador de cuentas y audio sincronizado. |
| **Viacrucis** | Las 14 estaciones ilustradas con mosaicos en WebP y recitación neuronal a dos voces. |
| **Grados de la Pasión** | Escala e invocaciones al Señor en su Pasión con audio offline. |
| **Las Siete Palabras en la Cruz** | Oración y contemplación desde el trono de la Cruz con audio offline. |
| **Letanías de la Pasión y de la Virgen Dolorosa** | Invocaciones, súplicas y oraciones finales con recitación a dos voces. |
| **No me mueve, mi Dios…** | Soneto clásico anónimo a Cristo Crucificado con audio offline. |
| **Diario Espiritual de San Pablo de la Cruz (1720–1721)** | Traducción íntegra al español de dominio público de los 40 días de retiro en San Carlos de Castellazzo (34 entradas, 79 párrafos), lector por meses, progreso guardado y escucha sincronizada párrafo a párrafo. |
| **15 Santos y Beatos Pasionistas** | Semblanzas, frases, oraciones y retratos normalizados (6 mosaicos bizantinos + 9 retratos históricos verificados de Wikimedia Commons). |
| **Sentencias de San Pablo de la Cruz** | Selección contextualizada de 28 sentencias epistolares con audio offline. |
| **Comunidad (4 secciones)** | *Carisma* (Diario Espiritual, Santos y Beatos, Signo Pasionista interactivo), *Provincia* (Provincia de Cristo Rey, Pastoral Vocacional `@pvpasionistareg`, Familia Pasionista), *Iglesia* (Santa Sede, encíclicas del Papa León XIV offline y enlaces a diócesis de México y RD) y *Fuentes*. |
| **Cuaderno personal de intenciones** | Espacio 100 % privado en el dispositivo (nunca se comparte) para añadir, categorizar, fijar, ofrecer diariamente («En tu oración hoy») y pasar a «Agradecidas». |

## Características técnicas y optimización

- **100 % offline-first (`Service Worker` + Opus):** los 285 audios neuronales fueron transcodificados a **Opus 20 kbps mono (`voip`)** y 4 clips nativos a Opus 40 kbps (`-45.9 %` en peso de audio, ahorrando `~9.2 MB` en la PWA web; `~16 MB` totales y 345 activos precacheados).
- **Optimización Android validada en dispositivo físico (Samsung Galaxy A36):** activación de **R8** (`minifyEnabled` + `shrinkResources`) y splash XML vectorial: DEX reducido `-81.2 %` (`2.35 MB → 0.44 MB`), APK reducida `-43.5 %` (`27.80 MB → 15.71 MB`) y arranque en frío acelerado `-12 %` (`990 ms → 871 ms`).
- **Puente nativo transparente (`app/js/native-bridge.js`):** habilita audio en primer plano y notificaciones locales en Android mientras actúa como *no-op* silencioso en navegadores web, manteniendo intacta la PWA en GitHub Pages.
- **Motor de audio neuronal offline (`app/js/audio-engine.js`):** seguimiento dinámico de texto/cuentas/estaciones, bloqueo opcional de pantalla al escuchar, campanilla, 3 fondos sonoros generados localmente (*Capilla*, *Lluvia*, *Vigilia*) y cierre sereno automático a los 5 segundos de concluir.
- **Portada dinámica de calendario:** muestra la fiesta de cada santo/beato pasionista en su día, la jornada del *Diario Espiritual* entre el 23 de noviembre y el 1 de enero (alternando ambos el 9 de diciembre) y las *Cartas* el resto del año, junto con devoción sugerida por día de la semana y catálogo plegable en 2 niveles.
- **Diseño de «librito de bolsillo» y 9 tutoriales interactivos:** tres temas tipográficos (*Marfil*, *Breviario* y *Vigilia*), cuatro tamaños de letra, asistente inicial de 3 pasos, reinicio automático diario e inteligente de cuentas, *Wake Lock*, vibración háptica opcional, ambientación litúrgica automática los viernes y a la Hora Nona (15:00), y 9 guías contextuales auditadas.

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
./benchmark-android.sh    # Mide arranque en frío y peso en dispositivo vía ADB
```

---

## Licencia y aclaración de derechos

- **Código fuente de la aplicación** (HTML, CSS, JavaScript, motor de audio, capa nativa Android/Java, Service Worker, manifiesto e íconos SVG propios): distribuido bajo licencia **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)** — ver [LICENSE](LICENSE).
- **Textos devocionales, fuentes tradicionales y retratos:** los rezos, letanías y meditaciones pertenecen a la tradición litúrgica y espiritual pasionista y a las ediciones impresas debidamente acreditadas en la sección **Fuentes**; los retratos históricos de los Santos y Beatos provienen de Wikimedia Commons bajo licencias de dominio público o `CC BY-SA 4.0`, y todo se ofrece con fines exclusivamente pastorales, devocionales y de preservación sin ánimo de lucro.
