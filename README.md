# Devocionario Pasionista · Memoria de la Pasión

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25699651.svg)](https://doi.org/10.5281/zenodo.25699651)

> *«La Pasión de Jesús es la obra más grande y estupenda del amor de Dios.»* — San Pablo de la Cruz

Aplicación web progresiva (**PWA**) de bolsillo, **100 % offline-first**, con **audio neuronal offline**, sin rastreadores y sin dependencias externas, concebida para la oración personal y comunitaria en la espiritualidad de la **Congregación de la Pasión de Jesucristo (Misioneros Pasionistas)**.

- **Aplicación en línea (instalable en móvil y escritorio):** https://gmhh801.github.io/devocionario-pasionista/
- **Versión actual:** `v0.3.0`
- **Edición digital, recopilación y diseño:** Geovani Misael Hernández ([ORCID `0009-0005-8161-5166`](https://orcid.org/0009-0005-8161-5166) · [Portafolio](https://gmhh801.github.io/))
- **Desarrollo técnico:** asistido por IA (Antigravity)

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

## Características técnicas

- **100 % offline-first (`Service Worker`):** precarga los 344 archivos de la app (`~24 MB` totales: HTML/CSS/JS, 15 JSON, audio neuronal, mosaicos y retratos) para rezar y escuchar sin conexión.
- **Motor de audio neuronal offline (`app/js/audio-engine.js`):** seguimiento dinámico de texto/cuentas/estaciones, bloqueo opcional de pantalla al escuchar, campanilla, 3 fondos sonoros generados localmente (*Capilla*, *Lluvia*, *Vigilia*) y cierre sereno automático a los 5 segundos de concluir.
- **Portada dinámica de calendario:** muestra la fiesta de cada santo/beato pasionista en su día, la jornada del *Diario Espiritual* entre el 23 de noviembre y el 1 de enero (alternando ambos el 9 de diciembre) y las *Cartas* el resto del año, junto con devoción sugerida por día de la semana y catálogo plegable en 2 niveles.
- **Diseño de «librito de bolsillo» y 9 tutoriales interactivos:** tres temas tipográficos (*Marfil*, *Breviario* y *Vigilia*), cuatro tamaños de letra, asistente inicial de 3 pasos, reinicio automático diario e inteligente de cuentas, *Wake Lock*, vibración háptica opcional, ambientación litúrgica automática los viernes y a la Hora Nona (15:00), y 9 guías contextuales auditadas con ejemplos temporales en vivo.
- **Sin frameworks ni rastreadores:** HTML, CSS y JavaScript modular puro.

---

## Fuentes devocionales consultadas

1. **Nuevo Devoto de la Pasión** — P. Fernando Piélagos Mediavilla, C.P. · Misioneros Pasionistas, Vicariato «Santa María de Guadalupe», México (hoy integrado en la [Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com)).
2. **«Nuestra» Pasión** — P. Pablo García Macho, C.P. ([Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com); ed. original: Ediciones Sígueme, España) · Reedición consultada: Ediciones Misioneros Pasionistas, [Provincia de Cristo Rey](https://www.pasionistasreg.com), México D.F., 2015 (con cesión de derechos).
3. **Preghiere e Canti — Missionari Passionisti** (trad. fiel del italiano) — Commissione Apostolato DOL · Centro Missionario Passionista, Calvi Risorta / Nápoles, 2010 — [Provincia MAPRAES](https://www.mapraes.org).
4. **Diario Espiritual de San Pablo de la Cruz (1720–1721)** — Traducción íntegra al español de dominio público del retiro de cuarenta días en San Carlos de Castellazzo.

---

## Uso local

Basta servir la carpeta `app/` con cualquier servidor HTTP estático:

```bash
cd app
python3 -m http.server 8080
```

Y abrir `http://localhost:8080` en el navegador.

---

## Licencia y aclaración de derechos

- **Código fuente de la aplicación** (HTML, CSS, JavaScript, motor de audio, Service Worker, manifiesto e íconos SVG propios): distribuido bajo licencia **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)** — ver [LICENSE](LICENSE).
- **Textos devocionales, fuentes tradicionales y retratos:** los rezos, letanías y meditaciones pertenecen a la tradición litúrgica y espiritual pasionista y a las ediciones impresas debidamente acreditadas en la sección **Fuentes**; los retratos históricos de los Santos y Beatos provienen de Wikimedia Commons bajo licencias de dominio público o `CC BY-SA 4.0`, y todo se ofrece con fines exclusivamente pastorales, devocionales y de preservación sin ánimo de lucro.
