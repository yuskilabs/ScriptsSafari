// ==UserScript==
// @name         Gráfica de Keepa en Amazon (Safari)
// @namespace    keepa-safari-stay
// @version      1.5.1
// @author       yuskilabs
// @description  Muestra el historial de precios de Keepa en las páginas de producto de Amazon. No oficial, sin relación con Keepa.
// @match        *://*.amazon.es/*
// @match        *://*.amazon.com/*
// @match        *://*.amazon.co.uk/*
// @match        *://*.amazon.de/*
// @match        *://*.amazon.fr/*
// @match        *://*.amazon.it/*
// @match        *://*.amazon.nl/*
// @match        *://*.amazon.ca/*
// @match        *://*.amazon.com.mx/*
// @match        *://*.amazon.com.br/*
// @match        *://*.amazon.co.jp/*
// @match        *://*.amazon.in/*
// @updateURL    https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/keepa-safari.user.js
// @downloadURL  https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/keepa-safari.user.js
// @run-at       document-end
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      graph.keepa.com
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  // Si Stay lo ejecuta dos veces, manda la última y la anterior se retira sola.
  const TURNO = String(Date.now()) + Math.random();
  document.documentElement.dataset.kpsActivo = TURNO;
  const vigente = () => document.documentElement.dataset.kpsActivo === TURNO;
  document.querySelectorAll('#kps-panel, #kps-globo, #kps-grande').forEach((n) => n.remove());

  // ---------- Tienda y ajustes ----------

  const TIENDAS = {
    'com': 1, 'co.uk': 2, 'de': 3, 'fr': 4, 'co.jp': 5, 'ca': 6, 'it': 8,
    'es': 9, 'in': 10, 'com.mx': 11, 'com.br': 12, 'nl': 14
  };
  const tld = (location.hostname.match(/(?:^|\.)amazon\.(.+)$/) || [])[1];
  if (!TIENDAS[tld]) return;

  const RANGOS = [[30, '1 mes'], [90, '3 meses'], [180, '6 meses'], [365, '1 año'], [3650, 'Todo']];
  // Clave, nombre del botón y número de la serie en Keepa (con color si hace falta).
  const SERIES = [
    ['amazon', 'Amazon', '0'], ['new', 'Nuevo', '1'], ['comonuevo', 'Como nuevo', '19:1b8a4b'],
    ['bb', 'Buy Box', '18'], ['salesrank', 'Ranking de ventas', '3']
  ];
  const CLAVE = 'kps-ajustes';
  const ajustes = {
    rango: 180, abierto: true, previa: false, cero: false,
    amazon: 1, new: 1, comonuevo: 1, bb: 0, salesrank: 0
  };
  try { Object.assign(ajustes, JSON.parse(localStorage.getItem(CLAVE)) || {}); } catch (e) { /* sin ajustes */ }
  const guardar = () => {
    try { localStorage.setItem(CLAVE, JSON.stringify(ajustes)); } catch (e) { /* modo privado */ }
  };

  // ---------- Utilidades ----------

  const ASIN = /^(?:B[A-Z0-9]{9}|\d{9}[\dX])$/;
  const RUTA = /\/(?:dp|gp\/product|gp\/aw\/d|gp\/offer-listing|exec\/obidos\/ASIN)\/(?:[^/?#]+\/)?(B[A-Z0-9]{9}|\d{9}[\dX])(?=[/?#]|$)/;
  const DIALOGO = '.a-popover, .a-modal-scroller, #a-popover-root, [role="dialog"], [role="alertdialog"]';

  const buscar = (selector) =>
    [...document.querySelectorAll(selector)].find((n) => !n.closest(DIALOGO)) || null;

  const crear = (etiqueta, props, ...hijos) => {
    const n = Object.assign(document.createElement(etiqueta), props || {});
    n.append(...hijos);
    return n;
  };

  // El color o la talla elegidos cambian el producto sin recargar, por eso
  // se miran primero los campos ocultos de la página y después la dirección.
  function asinActual() {
    const enRuta = (location.pathname.match(RUTA) || [])[1];
    if (!enRuta) return null;
    for (const s of ['#twister-plus-asin', 'form#addToCart input[name="items[0.base][asin]"]', 'input#ASIN']) {
      const v = (buscar(s)?.value || '').trim();
      if (ASIN.test(v)) return v;
    }
    return enRuta;
  }

  // ASIN de un enlace. Los patrocinados llevan el producto en el parámetro "url".
  function asinDeEnlace(destino) {
    const directo = (destino.pathname.match(RUTA) || [])[1];
    if (directo) return directo;
    const dentro = destino.searchParams.get('url');
    if (!dentro) return null;
    try { return (new URL(dentro, location.origin).pathname.match(RUTA) || [])[1] || null; } catch (e) { return null; }
  }

  function urlGrafica(asin, tienda, ancho, alto, rango, series) {
    const p = new URLSearchParams({ asin, domain: tienda, width: ancho, height: alto, range: rango });
    p.set('yzoom', ajustes.cero ? 0 : 1);
    p.set('types', SERIES.filter(([id]) => series[id]).map(([, , tipo]) => tipo).join(','));
    return 'https://graph.keepa.com/pricehistory.png?' + p;
  }

  // Si la página bloquea la imagen directa, se pide a través de Stay.
  function pedirConStay(url) {
    const pedir = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
      : typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest.bind(GM) : null;
    if (!pedir) return Promise.reject(new Error('sin GM'));
    return new Promise((ok, mal) => {
      const r = pedir({
        method: 'GET', url, responseType: 'blob', timeout: 15000,
        onload: (x) => {
          if (x.status !== 200 || !(x.response instanceof Blob)) return mal(new Error('estado ' + x.status));
          const lector = new FileReader();
          lector.onload = () => ok(lector.result);
          lector.onerror = mal;
          lector.readAsDataURL(x.response);
        },
        onerror: mal, ontimeout: mal
      });
      if (r && r.catch) r.catch(mal);
    });
  }

  function cargarImagen(url) {
    const probar = (src) => new Promise((ok, mal) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => ok(img);
      img.onerror = () => mal(new Error('imagen'));
      img.src = src;
    });
    return probar(url).catch(() => pedirConStay(url).then(probar));
  }

  // Deslizador de 7 días a 10 años, con más precisión en los periodos cortos.
  const MIN = 7;
  const MAX = 3650;
  const aDias = (v) => Math.round(MIN * Math.pow(MAX / MIN, v / 100));
  const aPosicion = (d) => 100 * Math.log(d / MIN) / Math.log(MAX / MIN);
  const textoDias = (d) => (d >= MAX ? 'Todo el historial' : d < 60 ? 'Últimos ' + d + ' días'
    : d < 730 ? 'Últimos ' + Math.round(d / 30.4) + ' meses' : 'Últimos ' + (d / 365).toFixed(1).replace('.', ',') + ' años');

  // ---------- Panel en la página de producto ----------

  const CSS = `
    :host { all: initial; display: block; clear: both; margin: 12px 0; }
    * { box-sizing: border-box; font-family: -apple-system, system-ui, sans-serif; }
    .caja { border: 1px solid #d5d9d9; border-radius: 8px; background: #fff; color: #0f1111; overflow: hidden; }
    .barra { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 10px; }
    .titulo { font-size: 14px; font-weight: 600; background: none; border: 0; padding: 4px; color: inherit; cursor: pointer; margin-right: auto; }
    .chip { font-size: 13px; line-height: 1; padding: 8px 10px; border: 1px solid #c4c9c9; border-radius: 999px; background: #fff; color: #0f1111; cursor: pointer; }
    .chip[aria-pressed="true"] { background: #256a93; border-color: #256a93; color: #fff; }
    .enlace { font-size: 13px; color: #17607f; padding: 8px 4px; }
    .seguir { font-size: 14px; font-weight: 600; line-height: 1; padding: 10px 14px; border-radius: 999px; background: #256a93; color: #fff; text-decoration: none; }
    .lienzo { padding: 0 10px; min-height: 120px; display: flex; align-items: center; justify-content: center; }
    .lienzo img { display: block; max-width: 100%; height: auto; }
    .zoom { display: flex; align-items: center; gap: 10px; padding: 0 12px 6px; font-size: 13px; }
    .zoom input { flex: 1; min-width: 0; height: 32px; margin: 0; accent-color: #256a93; }
    .zoom span { min-width: 124px; }
    .grande { position: fixed; inset: 0; z-index: 2147483000; background: #fff; display: flex; flex-direction: column;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    .grande .barra { justify-content: space-between; font-size: 13px; color: #565959; }
    .desliza { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; display: flex; -webkit-overflow-scrolling: touch; }
    .desliza img { display: block; margin: auto; flex: none; }
    .aviso { font-size: 13px; color: #565959; padding: 24px 8px; text-align: center; }
    [hidden] { display: none !important; }
  `;

  let panel = null;

  function crearPanel() {
    const host = crear('div', { id: 'kps-panel' });
    const raiz = host.attachShadow({ mode: 'open' });

    const titulo = crear('button', { className: 'titulo', type: 'button' });
    const enlaceKeepa = (className, textContent, href) =>
      crear('a', { className, textContent, href: href || '', target: '_blank', rel: 'noopener noreferrer' });
    // Se abren en keepa.com, que es donde vive la sesión del usuario.
    const seguir = enlaceKeepa('seguir', 'Seguir precio');
    const enlace = enlaceKeepa('enlace', 'Ver en Keepa');
    const seguimientos = enlaceKeepa('enlace', 'Mis seguimientos', 'https://keepa.com/manage');
    const lienzo = crear('div', { className: 'lienzo' });
    const cuerpo = crear('div', {});

    const chip = (texto, activo, alPulsar) => {
      const b = crear('button', { className: 'chip', type: 'button', textContent: texto });
      const pintar = () => b.setAttribute('aria-pressed', String(!!activo()));
      b.addEventListener('click', () => { alPulsar(); guardar(); chips.forEach((c) => c.pintar()); });
      b.pintar = pintar;
      pintar();
      chips.push(b);
      return b;
    };
    const chips = [];

    const ampliar = crear('button', { className: 'chip', type: 'button', textContent: 'Ampliar' });
    ampliar.addEventListener('click', abrirGrande);
    const mando = crear('input', { type: 'range', min: 0, max: 100, step: 0.5 });
    mando.setAttribute('aria-label', 'Periodo de la gráfica');
    const periodo = crear('span');
    const pintarZoom = () => { mando.value = aPosicion(ajustes.rango); periodo.textContent = textoDias(ajustes.rango); };
    mando.addEventListener('input', () => { periodo.textContent = textoDias(aDias(+mando.value)); });
    mando.addEventListener('change', () => {
      ajustes.rango = aDias(+mando.value);
      guardar();
      chips.forEach((c) => c.pintar());
      dibujar();
    });
    pintarZoom();

    const rangos = crear('div', { className: 'barra' },
      ...RANGOS.map(([dias, t]) => chip(t, () => ajustes.rango === dias, () => { ajustes.rango = dias; pintarZoom(); dibujar(); })),
      crear('span', { style: 'margin-left:auto' }), ampliar);
    const series = crear('div', { className: 'barra' },
      chip('Escala desde 0', () => ajustes.cero, () => { ajustes.cero = !ajustes.cero; dibujar(); }),
      ...SERIES.map(([id, t]) => chip(t, () => ajustes[id], () => {
        // Siempre queda al menos una línea: sin ninguna, Keepa dibuja las suyas.
        if (ajustes[id] && SERIES.filter(([x]) => ajustes[x]).length === 1) return;
        ajustes[id] = ajustes[id] ? 0 : 1;
        dibujar();
      })));
    if (matchMedia('(hover: hover)').matches) {
      series.append(chip('Vista previa al pasar el ratón', () => ajustes.previa, () => { ajustes.previa = !ajustes.previa; }));
    }

    cuerpo.append(rangos, crear('div', { className: 'zoom' }, mando, periodo), lienzo, series);
    raiz.append(crear('style', { textContent: CSS }),
      crear('div', { className: 'caja' }, crear('div', { className: 'barra' }, titulo, seguir, enlace, seguimientos), cuerpo));

    const plegar = () => {
      cuerpo.hidden = !ajustes.abierto;
      titulo.textContent = (ajustes.abierto ? '▾ ' : '▸ ') + 'Historial de precios (Keepa)';
      titulo.setAttribute('aria-expanded', String(ajustes.abierto));
    };
    titulo.addEventListener('click', () => {
      ajustes.abierto = !ajustes.abierto;
      guardar();
      plegar();
      dibujar();
    });
    plegar();

    // Vista a pantalla completa: en vertical se desliza de lado, en horizontal cabe entera.
    function abrirGrande() {
      if (!asin) return;
      const zona = crear('div', { className: 'desliza' }, crear('div', { className: 'aviso', style: 'margin:auto', textContent: 'Cargando gráfica…' }));
      const cerrar = crear('button', { className: 'chip', type: 'button', textContent: 'Cerrar' });
      const capa = crear('div', { className: 'grande' },
        crear('div', { className: 'barra' }, crear('span', { textContent: textoDias(ajustes.rango) }), cerrar), zona);
      capa.setAttribute('role', 'dialog');
      capa.setAttribute('aria-label', 'Gráfica ampliada');
      // Va aparte, colgada del final de la página, para que Amazon no la recorte.
      const soporte = crear('div', { id: 'kps-grande' });
      const sombra = soporte.attachShadow({ mode: 'open' });
      sombra.append(crear('style', { textContent: CSS }), capa);
      const previo = document.documentElement.style.overflow;
      const tecla = (ev) => { if (ev.key === 'Escape') salir(); };
      const salir = () => {
        document.documentElement.style.overflow = previo;
        removeEventListener('keydown', tecla);
        soporte.remove();
        ampliar.focus({ preventScroll: true });
      };
      cerrar.addEventListener('click', salir);
      addEventListener('keydown', tecla);
      document.documentElement.style.overflow = 'hidden';
      document.body.append(soporte);
      cerrar.focus({ preventScroll: true });
      const apaisado = zona.clientWidth > zona.clientHeight;
      const alto = apaisado ? Math.max(500, Math.min(1000, Math.floor(1600 * zona.clientHeight / zona.clientWidth))) : 800;
      cargarImagen(urlGrafica(asin, tld, 1600, alto, ajustes.rango, ajustes)).then((img) => {
        img.alt = 'Historial de precios de Keepa ampliado';
        const ancho = apaisado ? Math.min(zona.clientWidth, Math.floor(zona.clientHeight * 1600 / alto)) : Math.max(zona.clientWidth, 1000);
        const real = Math.min(ancho, img.naturalWidth);
        img.style.cssText = 'max-width:none;width:' + real + 'px;height:auto';
        zona.replaceChildren(img);
        zona.scrollLeft = zona.scrollWidth;
      }, () => {
        zona.replaceChildren(crear('div', { className: 'aviso', style: 'margin:auto', textContent: 'No se ha podido cargar la gráfica.' }));
      });
    }

    let turno = 0;
    let asin = null;

    function dibujar() {
      if (!asin) return;
      enlace.href = 'https://keepa.com/product/' + TIENDAS[tld] + '-' + asin;
      seguir.href = enlace.href + '/track';
      if (!ajustes.abierto) return;
      const mio = ++turno;
      const hueco = Math.max(300, Math.min(1000, Math.round(host.clientWidth || innerWidth) - 22));
      const movil = hueco < 600;
      const ancho = movil ? 600 : hueco;
      const url = urlGrafica(asin, tld, ancho, movil ? 400 : 320, ajustes.rango, ajustes);
      if (!lienzo.firstChild) lienzo.append(crear('div', { className: 'aviso', textContent: 'Cargando gráfica…' }));
      lienzo.style.opacity = '.5';
      cargarImagen(url).then((img) => {
        if (mio !== turno) return;
        img.alt = 'Historial de precios de Keepa';
        lienzo.replaceChildren(img);
      }, () => {
        if (mio !== turno) return;
        lienzo.replaceChildren(crear('div', { className: 'aviso', textContent: 'No se ha podido cargar la gráfica. Espera un minuto o ábrela en Keepa.' }));
      }).finally(() => { if (mio === turno) lienzo.style.opacity = ''; });
    }

    return { host, mostrar(nuevo) { if (nuevo !== asin) { asin = nuevo; dibujar(); } } };
  }

  const visible = (host) => {
    const c = host.getBoundingClientRect();
    return host.isConnected && c.width >= 250 && c.height > 20;
  };

  // Prueba los sitios por orden y descarta los que estén ocultos. Los de reserva
  // solo se usan con la página ya cargada, para no quedarse arriba antes de tiempo.
  function colocar(host) {
    const movil = innerWidth < 768;
    const sitios = movil
      ? [['#ATFCriticalFeaturesDataContainer', 'after'], ['#productTitleGroupAnchor', 'after'], ['#title_feature_div', 'after'],
        ['#title', 'after'], ['#ppd', 'after']]
      : [['#bottomRow', 'before'], ['#ATFCriticalFeaturesDataContainer', 'before'], ['#hover-zoom-end', 'before'],
        ['#ppd', 'after'], ['#title_feature_div', 'after'], ['#title', 'after']];
    if (document.readyState === 'complete') sitios.push(['#dp', 'prepend'], ['#dp-container', 'prepend'], ['body', 'prepend']);
    for (const [selector, modo] of sitios) {
      const n = buscar(selector);
      if (!n) continue;
      n[modo](host);
      if (visible(host)) return true;
      host.remove();
    }
    return false;
  }

  function revisar() {
    const asin = asinActual();
    if (!asin) { if (panel) panel.host.remove(); return; }
    if (!panel) panel = crearPanel();
    if (!visible(panel.host) && !colocar(panel.host)) return;
    panel.mostrar(asin);
  }

  // Si algo falla se enseña en la página, en vez de quedarse sin panel y sin explicación.
  let avisado = false;
  function revisarSeguro() {
    if (!vigente()) { clearInterval(reloj); return; }
    try { revisar(); } catch (e) {
      if (avisado || !document.body) return;
      avisado = true;
      const n = crear('div', { textContent: 'Script de Keepa, error: ' + ((e && e.message) || e) });
      n.style.cssText = 'position:fixed;left:12px;right:12px;bottom:90px;z-index:2147483000;padding:12px;border-radius:10px;' +
        'background:#8a1f2b;color:#fff;font:15px/1.4 -apple-system,sans-serif;text-align:center';
      document.body.append(n);
      setTimeout(() => n.remove(), 15000);
    }
  }

  // Repaso lento de fondo y repaso rápido justo después de tocar algo.
  const reloj = setInterval(() => { if (!document.hidden) revisarSeguro(); }, 2500);
  revisarSeguro();
  addEventListener('load', revisarSeguro);
  addEventListener('pageshow', revisarSeguro);
  let repaso = 0;
  const repasar = () => { clearTimeout(repaso); repaso = setTimeout(revisarSeguro, 600); };
  document.addEventListener('click', repasar, { passive: true, capture: true });
  addEventListener('popstate', repasar);

  // ---------- Vista previa al pasar el ratón por un producto ----------

  if (matchMedia('(hover: hover)').matches) {
    let globo = null;
    let espera = 0;
    let enlaceActual = null;

    const ocultar = () => {
      clearTimeout(espera);
      enlaceActual = null;
      if (globo) { globo.remove(); globo = null; }
    };

    document.addEventListener('mouseover', (ev) => {
      if (!ajustes.previa || !vigente()) return;
      const a = ev.target.closest && ev.target.closest('a[href]');
      if (a === enlaceActual) return;
      ocultar();
      if (!a) return;
      let destino;
      try { destino = new URL(a.href); } catch (e) { return; }
      const asin = asinDeEnlace(destino);
      if (!asin || !destino.hostname.endsWith('amazon.' + tld) || asin === asinActual()) return;
      enlaceActual = a;
      const izquierda = ev.clientX > innerWidth / 2;
      espera = setTimeout(() => {
        cargarImagen(urlGrafica(asin, tld, 500, 250, ajustes.rango, ajustes)).then((img) => {
          if (enlaceActual !== a) return;
          globo = crear('div', { id: 'kps-globo' }, img);
          globo.style.cssText = 'position:fixed;bottom:12px;' + (izquierda ? 'left' : 'right') +
            ':12px;z-index:2147483000;background:#fff;padding:6px;border-radius:8px;box-shadow:0 2px 14px rgba(0,0,0,.35);pointer-events:none';
          document.body.append(globo);
        }, () => { /* sin gráfica */ });
      }, 350);
    });
    addEventListener('scroll', ocultar, { passive: true, capture: true });
    document.addEventListener('mouseleave', ocultar);
  }
})();
