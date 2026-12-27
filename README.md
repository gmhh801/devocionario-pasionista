# Devocionario Pasionista · Memoria de la Pasión

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25699651.svg)](https://doi.org/10.5281/zenodo.25699651)

> *«La Pasión de Jesús es la obra más grande y estupenda del amor de Dios.»* — San Pablo de la Cruz

Aplicación web progresiva (**PWA**) de bolsillo, **100 % offline-first**, sin rastreadores y sin dependencias externas, concebida para la oración personal y comunitaria en la espiritualidad de la **Congregación de la Pasión de Jesucristo (Misioneros Pasionistas)**.

- **Aplicación en línea (instalable en móvil y escritorio):** https://gmhh801.github.io/devocionario-pasionista/
- **Edición digital, recopilación y diseño:** Geovani Misael Hernández ([ORCID `0009-0005-8161-5166`](https://orcid.org/0009-0005-8161-5166) · [Portafolio](https://gmhh801.github.io/))
- **Desarrollo técnico:** asistido por IA (Antigravity)

---

## Contenido incluido (`app/contenido/`)

| Devoción / Módulo | Descripción |
| --- | --- |
| **El Reloj de la Pasión** | Las 24 horas en compañía de Jesús, con acompañamiento automático según la hora actual. |
| **Corona de las Cinco Llagas** | Devoción propia de la Congregación de la Pasión, con contador interactivo de cuentas y modalidades alternativas. |
| **Corona de la Virgen Dolorosa** | Los Siete Dolores de María Santísima con contador de cuentas. |
| **Viacrucis** | Las 14 estaciones ilustradas con mosaicos en formato WebP optimizado. |
| **Grados de la Pasión** | Escala e invocaciones al Señor en su Pasión. |
| **Las Siete Palabras en la Cruz** | Oración y contemplación desde el trono de la Cruz. |
| **Letanías de la Pasión** | Invocaciones, súplicas y oración final. |
| **Letanías de la Virgen Dolorosa** | Alabanzas y súplicas a la Madre al pie de la Cruz. |
| **No me mueve, mi Dios…** | Soneto clásico anónimo a Cristo Crucificado. |
| **Sentencias de San Pablo de la Cruz** | Selección contextualizada de 28 sentencias epistolares. |
| **Signo Pasionista y Oraciones Comunes** | Explicación del emblema (*Jesu XPI Passio*) y acceso rápido a oraciones básicas offline. |

## Características técnicas

- **100 % offline-first (`Service Worker`):** precarga toda la app, textos JSON y las 14 imágenes WebP para rezar sin conexión.
- **Diseño de «librito de bolsillo»:** tres temas tipográficos (*Marfil*, *Breviario* y *Vigilia*), cuatro tamaños de letra, bloqueo de suspensión de pantalla (*Wake Lock*), vibración háptica opcional al pasar cuentas y ambientación litúrgica automática los viernes y a la Hora Nona (15:00).
- **Configuración inicial y cuentas inteligentes:** asistente de 3 pasos en la primera apertura (papel, letra y pantalla activa), guía interactiva por toda la barra inferior y reinicio automático diario de cuentas (con modo opcional de reinicio inteligente).
- **Ligera y sin frameworks:** HTML, CSS y JavaScript modular puro (`~1.9 MB` totales incluyendo mosaicos).

---

## Fuentes devocionales consultadas

1. **Nuevo Devoto de la Pasión** — P. Fernando Piélagos Mediavilla, C.P. · Misioneros Pasionistas, Vicariato «Santa María de Guadalupe», México (hoy integrado en la [Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com)).
2. **«Nuestra» Pasión** — P. Pablo García Macho, C.P. ([Provincia del Sagrado Corazón · SCOR](https://pasionistas-scor.com); ed. original: Ediciones Sígueme, España) · Reedición consultada: Ediciones Misioneros Pasionistas, [Provincia de Cristo Rey](https://www.pasionistasreg.com), México D.F., 2015 (con cesión de derechos).
3. **Preghiere e Canti — Missionari Passionisti** (trad. fiel del italiano) — Commissione Apostolato DOL · Centro Missionario Passionista, Calvi Risorta / Nápoles, 2010 — [Provincia MAPRAES](https://www.mapraes.org).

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

- **Código fuente de la aplicación** (HTML, CSS, JavaScript, Service Worker, manifiesto e íconos SVG propios): distribuido bajo licencia **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)** — ver [LICENSE](LICENSE).
- **Textos devocionales y fuentes tradicionales:** los rezos, letanías y meditaciones pertenecen a la tradición litúrgica y espiritual pasionista y a las ediciones impresas debidamente acreditadas en la sección **Fuentes**; se ofrecen aquí con fines exclusivamente pastorales, devocionales y de preservación sin ánimo de lucro.
