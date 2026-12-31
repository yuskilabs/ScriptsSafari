// ==UserScript==
// @name         Descargar de YouTube
// @namespace    yuskilabs-descargar-youtube
// @version      1.0.0
// @author       yuskilabs
// @description  Añade un botón en YouTube para guardar el vídeo o solo el audio, eligiendo formato y calidad. Necesita el ayudante gratuito que se explica en la ayuda.
// @license      MIT
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @updateURL    https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/descargar-youtube.user.js
// @downloadURL  https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/descargar-youtube.user.js
// @run-at       document-end
// @noframes
// @grant        none
// ==/UserScript==

/*
 * El script solo enseña el botón y pasa la elección al ayudante, que es quien descarga con yt-dlp:
 *   - Mac: la app «Descargar YouTube» que crea descargar-youtube-mac.sh.
 *   - iPhone y iPad: la app a-Shell.
 */
(function () {
  'use strict';

  const AYUDA = 'https://github.com/yuskilabs/ScriptsSafari#descargar-de-youtube';
  const CLAVE = 'yks-descargar';
  const FORMATOS = [['mp4', 'Vídeo MP4'], ['mkv', 'Vídeo MKV'], ['m4a', 'Audio M4A'], ['mp3', 'Audio MP3']];
  const CALIDADES = [['max', 'Máxima'], ['2160', '4K'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']];
  // Lleva la resolución para poder guardar el mismo vídeo en varias calidades.
  const NOMBRE = '%(title).150B [%(id)s] %(resolution)s.%(ext)s';
  const NOTAS = {
    mp4: 'Hasta 1080p se abre en cualquier Apple. Por encima puede hacer falta VLC.',
    mkv: 'Guarda la mejor imagen sin convertir. Se abre con VLC.',
    m4a: 'Audio con la calidad original.',
    mp3: 'Audio compatible con todo.'
  };

  // El iPad se presenta como un Mac, pero tiene pantalla táctil.
  const movil = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  const elegido = { formato: 'mp4', calidad: '1080' };
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE)) || {};
    if (FORMATOS.some(([id]) => id === g.formato)) elegido.formato = g.formato;
    if (CALIDADES.some(([id]) => id === g.calidad)) elegido.calidad = g.calidad;
  } catch (e) { /* sin datos guardados */ }
  const guardar = () => {
    try { localStorage.setItem(CLAVE, JSON.stringify(elegido)); } catch (e) { /* modo privado */ }
  };

  const esAudio = () => elegido.formato === 'm4a' || elegido.formato === 'mp3';

  // Solo se acepta un identificador de vídeo bien formado: acaba dentro de una orden.
  function idVideo() {
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v')
      : (location.pathname.match(/^\/(?:shorts|live)\/([^/]+)/) || [])[1];
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  }

  // Debe coincidir con las opciones de descargar-youtube-mac.sh.
  function opciones() {
    const { formato, calidad } = elegido;
    if (formato === 'mp3') return '-x --audio-format mp3 --audio-quality 0';
    if (formato === 'm4a') return '-S lang,acodec:aac -x --audio-format m4a';
    const res = calidad === 'max' ? 'res' : 'res:' + calidad;
    return formato === 'mkv' ? `-f bv+ba/b -S lang,${res} --merge-output-format mkv --remux-video mkv`
      : `-f bv+ba/b -S lang,${res},vcodec:h264,acodec:aac --merge-output-format mp4 --remux-video mp4`;
  }

  function enlaceDescarga(id) {
    if (!movil) {
      return 'yuskilabs-yt://descargar?' + new URLSearchParams({ v: id, f: elegido.formato, q: elegido.calidad });
    }
    return 'ashell:' + encodeURIComponent(
      `yt-dlp --no-playlist ${opciones()} -P ~/Documents/YouTube -o "${NOMBRE}" https://www.youtube.com/watch?v=${id}`);
  }

  const crear = (etiqueta, props, ...hijos) => {
    const n = Object.assign(document.createElement(etiqueta), props || {});
    n.append(...hijos);
    return n;
  };

  const CSS = `
    :host { all: initial; position: fixed; z-index: 2000; right: calc(16px + env(safe-area-inset-right));
      bottom: calc(${movil ? 72 : 20}px + env(safe-area-inset-bottom)); }
    * { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
    .abrir, .bajar { font-size: 15px; font-weight: 600; border: 0; border-radius: 999px; background: #c00; color: #fff; cursor: pointer; }
    .abrir { display: block; margin-left: auto; padding: 12px 18px; box-shadow: 0 2px 10px #0006; }
    .panel { width: min(330px, calc(100vw - 32px)); margin-bottom: 10px; padding: 14px; border-radius: 14px; background: #fff; color: #111; box-shadow: 0 4px 24px #0006; }
    .fila { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .chip { font-size: 14px; line-height: 1; padding: 10px 12px; border: 1px solid #bbb; border-radius: 999px; background: #fff; color: #111; cursor: pointer; }
    .chip[aria-pressed="true"] { background: #111; border-color: #111; color: #fff; }
    .nota { font-size: 13px; line-height: 1.4; color: #555; margin: 0 0 12px; }
    .bajar { display: block; padding: 13px; text-align: center; text-decoration: none; }
    .ayuda { display: block; margin-top: 12px; font-size: 13px; text-align: center; color: #06c; }
    [hidden] { display: none !important; }
    @media (prefers-color-scheme: dark) {
      .panel { background: #212121; color: #f1f1f1; }
      .chip { background: #212121; color: #f1f1f1; border-color: #666; }
      .chip[aria-pressed="true"] { background: #f1f1f1; border-color: #f1f1f1; color: #111; }
      .nota { color: #bbb; }
      .ayuda { color: #6af; }
    }
  `;

  const host = crear('div', { id: 'yks-descargar' });
  const raiz = host.attachShadow({ mode: 'open' });
  const chips = [];
  const fila = (nombre, lista, campo) => {
    const f = crear('div', { className: 'fila' }, ...lista.map(([id, texto]) => {
      const b = crear('button', { className: 'chip', type: 'button', textContent: texto });
      b.addEventListener('click', () => { elegido[campo] = id; guardar(); pintar(); });
      chips.push(() => b.setAttribute('aria-pressed', String(elegido[campo] === id)));
      return b;
    }));
    f.setAttribute('role', 'group');
    f.setAttribute('aria-label', nombre);
    return f;
  };

  const calidades = fila('Calidad', CALIDADES, 'calidad');
  const nota = crear('p', { className: 'nota' });
  const bajar = crear('a', { className: 'bajar', textContent: 'Descargar' });
  const ayuda = crear('a', { className: 'ayuda', textContent: '¿Primera vez o no pasa nada?', href: AYUDA, target: '_blank', rel: 'noopener noreferrer' });
  const panel = crear('div', { className: 'panel', hidden: true }, fila('Formato', FORMATOS, 'formato'), calidades, nota, bajar, ayuda);
  const abrir = crear('button', { className: 'abrir', type: 'button' });
  raiz.append(crear('style', { textContent: CSS }), panel, abrir);

  function pintar() {
    chips.forEach((f) => f());
    calidades.hidden = esAudio();
    nota.textContent = NOTAS[elegido.formato];
    abrir.textContent = panel.hidden ? 'Descargar' : 'Cerrar';
    abrir.setAttribute('aria-expanded', String(!panel.hidden));
    const id = idVideo();
    if (id) bajar.href = enlaceDescarga(id);
  }

  abrir.addEventListener('click', () => { panel.hidden = !panel.hidden; pintar(); });
  bajar.addEventListener('click', () => setTimeout(() => { panel.hidden = true; pintar(); }, 300));
  // YouTube tiene atajos de teclado y gestos propios: lo que pasa aquí no le llega.
  for (const tipo of ['click', 'keydown', 'touchstart', 'touchend']) {
    host.addEventListener(tipo, (ev) => ev.stopPropagation(), { passive: true });
  }

  // YouTube cambia de vídeo sin recargar la página.
  let ultimo;
  function revisar() {
    const id = idVideo();
    if (id && !host.isConnected) document.body.append(host);
    if (!id && host.isConnected) host.remove();
    if (id !== ultimo) { ultimo = id; panel.hidden = true; pintar(); }
  }
  revisar();
  setInterval(revisar, 1000);
})();
