// ==UserScript==
// @name         DMM en un clic
// @namespace    yuskilabs-dmm-en-un-clic
// @version      1.0.0
// @author       yuskilabs
// @description  Añade un botón que abre la película, serie o anime en Debrid Media Manager desde IMDb, Google, FilmAffinity y muchas más webs.
// @license      MIT
// @match        *://*/*
// @updateURL    https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/dmm-en-un-clic.user.js
// @downloadURL  https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/dmm-en-un-clic.user.js
// @run-at       document-end
// @noframes
// @grant        none
// ==/UserScript==

/*
 * DMM en un clic, de yuskilabs.
 *
 * Incluye partes de "Debrid Media Manager" 1.8.23
 * (https://greasyfork.org/scripts/463268), Copyright (c) Ben Adrian Sarmiento.
 * Su licencia MIT obliga a conservar este aviso:
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright
 * notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

(function () {
  'use strict';

  if (window.top !== window.self) return;

  const DMM = 'https://debridmediamanager.com';
  const X_DMM = 'https://x.debridmediamanager.com';
  const host = location.hostname;
  if (/(^|\.)debridmediamanager\.com$/.test(host)) return;

  // ---------- Direcciones de DMM ----------

  // Una página sobre una temporada concreta abre esa temporada en DMM.
  const imdbUrl = (id, season) => {
    if (!/^tt\d+$/.test(id ?? '')) return null;
    return /^[1-9]\d*$/.test(season ?? '') ? `${DMM}/show/${id}/${season}` : `${X_DMM}/${id}`;
  };
  const animeUrl = (anidb, mal) =>
    anidb ? `${DMM}/anime/${anidb}` : mal ? `${DMM}/anime/mal-${mal}` : null;
  const ttOf = (text) => text?.match(/tt\d{5,}/)?.[0];

  // ---------- Consultas para averiguar el título ----------

  const getJson = (url, init) =>
    fetch(url, init).then((res) => {
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      throw new Error(`${res.status} ${url}`);
    });

  // Clave pública de DMM, la misma que usa el script original.
  const TRAKT = {
    headers: {
      'trakt-api-version': '2',
      'trakt-api-key': '8a7455d06804b07fa25e27454706c6f2107b6fe5ed2ad805eff3b456a17e79f0',
    },
  };
  const trakt = (path) => getJson(`https://api.trakt.tv/${path}`, TRAKT);

  const byTmdb = (id, type, season) =>
    trakt(`search/tmdb/${id}?type=${type}`).then((r) => imdbUrl(r?.[0]?.[type]?.ids?.imdb, season));

  const plain = (text) =>
    (text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Busca por nombre y año. Sin año solo vale un título idéntico: mejor sin
  // botón que con uno que lleve a otra película.
  function byTitle(title, year, types = 'movie,show', sameName = false) {
    if (!title) return Promise.resolve(null);
    const y = Number(year) || 0;
    const years = y ? `&years=${y - 1}-${y + 1}` : '';
    return trakt(`search/${types}?query=${encodeURIComponent(title)}${years}&limit=10`).then((found) => {
      const list = (found ?? []).map((r) => r[r.type]).filter((t) => t?.ids?.imdb);
      const same = list.filter((t) => plain(t.title) === plain(title));
      const best =
        same.find((t) => t.year === y) ??
        same[0] ??
        // Título traducido («Cadena perpetua»): decide el año.
        (y && !sameName ? list.find((t) => t.year === y) : null);
      return imdbUrl(best?.ids.imdb);
    });
  }

  const wikidata = (query) =>
    getJson(`https://www.wikidata.org/w/api.php?format=json&origin=*&${new URLSearchParams(query)}`);

  // P345 es el código de IMDb de una ficha de Wikidata.
  const byWikidataItem = (item) =>
    wikidata({ action: 'wbgetclaims', property: 'P345', entity: item }).then((data) => {
      const ids = (data?.claims?.P345 ?? [])
        .map((claim) => claim.mainsnak?.datavalue?.value)
        .filter((id) => /^tt\d+$/.test(id));
      return ids.length === 1 ? imdbUrl(ids[0]) : null;
    });

  // Wikidata sabe qué película es cada código de FilmAffinity, SensaCine, etc.
  const byWikidata = (property, value) =>
    wikidata({ action: 'query', list: 'search', srsearch: `haswbstatement:"${property}=${value}"` }).then((data) => {
      const hits = data?.query?.search ?? [];
      return hits.length === 1 ? byWikidataItem(hits[0].title) : null;
    });

  const imdbLinkIn = (doc) => ttOf(doc.querySelector('a[href*="imdb.com/title/tt"]')?.getAttribute('href'));

  // Las páginas de temporada o episodio enlazan el episodio, no la serie.
  const imdbIdFromPage = (path) =>
    fetch(path)
      .then((res) => (res.ok ? res.text() : ''))
      .then((html) => imdbLinkIn(new DOMParser().parseFromString(html, 'text/html')));

  // El título de la página, si enlaza exactamente uno en IMDb.
  function pageImdbId() {
    const ids = new Set(Array.from(document.querySelectorAll('a[href*="imdb.com/title/tt"]'), (a) => ttOf(a.href)));
    return ids.size === 1 ? [...ids][0] : null;
  }

  // Ficha que muchas webs publican para los buscadores.
  function pageMetadata() {
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try {
        data = JSON.parse(script.textContent);
      } catch {
        continue;
      }
      const items = [data].flat().flatMap((d) => (d?.['@graph'] ? d['@graph'] : [d]));
      const item = items.find((d) => [d?.['@type']].flat().some((t) => /^(Movie|TVSeries)$/.test(t)));
      if (!item?.name) continue;
      const date = [item.datePublished, item.dateCreated, item.startDate].find(Boolean);
      return {
        title: item.name,
        year: String(date ?? '').match(/\b(?:19|20)\d\d\b/)?.[0],
        types: [item['@type']].flat().includes('Movie') ? 'movie' : 'show',
      };
    }
    return null;
  }

  const byMetadata = () => {
    const meta = pageMetadata();
    if (!meta) return null;
    // El año de estas fichas a veces es el de estreno en esa web.
    return byTitle(meta.title, meta.year, meta.types, true);
  };

  // ---------- El botón ----------

  const BUTTON_CSS = {
    all: 'initial',
    display: 'inline-block',
    'box-sizing': 'border-box',
    width: 'fit-content',
    height: 'fit-content',
    'align-self': 'center',
    margin: '0 0 0 8px',
    padding: '4px 7px',
    'border-radius': '5px',
    background: '#00808d',
    color: '#fff',
    font: '600 13px/1.2 -apple-system, system-ui, sans-serif',
    'white-space': 'nowrap',
    'vertical-align': 'middle',
    cursor: 'pointer',
    'pointer-events': 'auto',
  };

  // `url` es la dirección, o una función que la averigua al pulsar.
  function createButton(url, label = 'DMM🔎', css = {}) {
    const link = document.createElement('a');
    for (const [name, value] of Object.entries({ ...BUTTON_CSS, ...css })) {
      link.style.setProperty(name, value, 'important');
    }
    link.textContent = label;
    link.title = 'Abrir en Debrid Media Manager';
    link.target = '_blank';
    link.rel = 'noopener';
    link.dataset.dmmBoton = '';
    const lookup = typeof url === 'function';
    link.href = lookup ? DMM : url;
    link.addEventListener('click', (event) => {
      event.stopPropagation(); // a menudo está dentro de otro enlace
      if (!lookup) return;
      event.preventDefault();
      // La pestaña se abre ya, para que Safari no la bloquee.
      const tab = window.open('', '_blank');
      if (!tab) return;
      url()
        .then((found) => {
          if (found) tab.location.href = found;
          else {
            tab.close();
            link.textContent = 'No está en DMM';
          }
        })
        .catch(() => tab.close());
    });
    return link;
  }

  // Cada botón puesto. Si la web lo borra al redibujarse, se vuelve a poner.
  const placed = new Map(); // elemento → { key, button, times, title }

  function insert(el, button, after) {
    if (after) el.insertAdjacentElement('afterend', button);
    else el.appendChild(button);
  }

  function place(el, key, url, { after, css, title, label } = {}) {
    const old = placed.get(el);
    if (old?.key === key) {
      if (old.button && !old.button.isConnected && old.times < 30) {
        old.times++;
        insert(el, old.button, after);
      }
      return old.button;
    }
    old?.button?.remove();
    const entry = { key, button: null, times: 0, title };
    placed.set(el, entry);
    const show = (found) => {
      if (!found || placed.get(el) !== entry || !el.isConnected) return;
      entry.button = createButton(found, label, css);
      insert(el, entry.button, after);
    };
    if (typeof url?.then === 'function') url.then(show);
    else show(url);
    return entry.button;
  }

  // Quita los botones de títulos que ya no están en pantalla.
  function sweep(titleEl, titleKey) {
    for (const [el, entry] of placed) {
      if (el.isConnected && (!entry.title || (el === titleEl && entry.key === titleKey))) continue;
      entry.button?.remove();
      placed.delete(el);
    }
  }

  const lookups = new Map();
  // Cada consulta se hace una vez por página; si falla la red, hasta tres.
  function once(key, run) {
    const known = lookups.get(key);
    if (known && !(known.failed && known.tries < 3)) return known.promise;
    const entry = { tries: (known?.tries ?? 0) + 1, failed: false };
    entry.promise = Promise.resolve()
      .then(run)
      .catch(() => {
        entry.failed = true;
        if (entry.tries < 3) {
          setTimeout(() => {
            for (const [el, spot] of placed) if (spot.key === key && !spot.button) placed.delete(el);
            schedule();
          }, 2000);
        }
        return null;
      });
    lookups.set(key, entry);
    return entry.promise;
  }

  const visible = (el) => el.getClientRects().length > 0;
  function firstVisible(selectors) {
    for (const selector of [selectors].flat()) {
      // Los avisos de cookies también llevan título: no cuentan.
      const el = Array.from(document.querySelectorAll(selector)).find(
        (found) => visible(found) && !found.closest('[role="dialog"], [aria-modal="true"], .fc-dialog')
      );
      if (el) return el;
    }
    return null;
  }

  // ---------- Webs con una ficha por título ----------
  // url() devuelve la dirección, una promesa, o null si la página aún no lo dice.

  function wikipediaUrl() {
    if (!document.querySelector('a[href*="imdb.com/title/tt"]')) return null;
    const item =
      document.querySelector('#t-wikibase a')?.href?.match(/Q\d+/)?.[0] ??
      window.mw?.config?.get('wgWikibaseItemId');
    return item ? byWikidataItem(item) : null;
  }

  function tvmazeUrl([, kind, id]) {
    const api = (path) => getJson(`https://api.tvmaze.com/${path}`);
    const show = (showId, season) => api(`shows/${showId}`).then((d) => imdbUrl(d?.externals?.imdb, season));
    if (kind === 'shows') return show(id);
    if (kind === 'episodes') {
      return api(`episodes/${id}?embed=show`).then((ep) => imdbUrl(ep?._embedded?.show?.externals?.imdb, ep?.season));
    }
    return api(`seasons/${id}/episodes`).then((episodes) => {
      const showId = episodes?.[0]?._links?.show?.href?.match(/\/shows\/(\d+)$/)?.[1];
      return showId ? show(showId, episodes[0].season) : null;
    });
  }

  const anilistUrl = ([, id]) =>
    getJson('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{Media(id:${id},type:ANIME){idMal}}` }),
    }).then((data) => animeUrl(null, data?.data?.Media?.idMal));

  function kitsuUrl([, slug]) {
    const query = /^\d+$/.test(slug)
      ? `anime/${slug}?include=mappings`
      : `anime?filter[slug]=${encodeURIComponent(slug)}&include=mappings`;
    return getJson(`https://kitsu.app/api/edge/${query}`).then((data) => {
      const mapped = (site) =>
        data?.included?.find((m) => m.attributes?.externalSite === site)?.attributes?.externalId;
      return animeUrl(mapped('anidb'), mapped('myanimelist/anime'));
    });
  }

  function livechartUrl() {
    const href = (selector) => document.querySelector(selector)?.href ?? '';
    return animeUrl(
      href('a[href*="anidb.net/a"]').match(/anidb\.net\/(?:anime\/|a)(\d+)/)?.[1],
      href('a[href*="myanimelist.net/anime/"]').match(/anime\/(\d+)/)?.[1]
    );
  }

  // JustWatch guarda los datos de la ficha en la página que se cargó. Al pasar
  // a otra ficha sin recargar hay que volver a pedirla.
  const firstPath = location.pathname;
  function justwatchId(doc) {
    try {
      const data = JSON.parse(doc.getElementById('__NUXT_DATA__')?.textContent || '[]');
      const ids = new Set(
        data
          .filter((v) => v && typeof v === 'object' && 'imdbId' in v)
          .map((v) => data[v.imdbId])
          .filter((id) => /^tt\d+$/.test(id))
      );
      return ids.size === 1 ? [...ids][0] : null;
    } catch {
      return null;
    }
  }
  function justwatchUrl() {
    const season = location.pathname.match(/^(?:\/[^/]+){3}\/[^/]*-(\d+)\/?$/)?.[1];
    if (location.pathname === firstPath) return imdbUrl(justwatchId(document), season);
    return fetch(location.pathname)
      .then((res) => res.text())
      .then((html) => imdbUrl(justwatchId(new DOMParser().parseFromString(html, 'text/html')), season));
  }

  const metacriticId = () =>
    Array.from(document.querySelectorAll('script:not([src])'), (s) => ttOf(s.textContent)).find(Boolean);

  function imdbTitleUrl([, id, episodes]) {
    if (episodes) return imdbUrl(id, new URLSearchParams(location.search).get('season') ?? undefined);
    // Un episodio nombra su serie y su temporada: abre esa temporada.
    const series = ttOf(document.querySelector('[data-testid="hero-title-block__series-link"]')?.href);
    const season = document
      .querySelector('[data-testid="hero-subnav-bar-season-episode-numbers-section"]')
      ?.textContent?.match(/[ST](\d+)/)?.[1];
    return series ? imdbUrl(series, season) : imdbUrl(id);
  }

  function filmaffinityUrl([, id]) {
    return byWikidata('P480', id).then((url) => {
      if (url) return url;
      const facts = {};
      document.querySelectorAll('.movie-info dt').forEach((dt) => {
        facts[plain(dt.textContent)] = dt.nextElementSibling?.textContent.trim();
      });
      const original = facts['titulo original'] ?? facts['original title'];
      const clean = original?.replace(/\s*\((?:TV|Serie|Miniserie|C|S)[^)]*\)/gi, '').replace(/\s+aka\s*$/i, '').trim();
      return byTitle(clean, (facts.ano ?? facts.year)?.match(/\d{4}/)?.[0]);
    });
  }

  const TITLE_SITES = [
    {
      host: /^(www|m)\.imdb\.com$/,
      path: /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/title\/(tt\d+)(\/episodes)?/,
      title: ['[data-testid="hero__pageTitle"]', 'section.ipc-page-background h1', 'h1'],
      url: imdbTitleUrl,
    },
    {
      host: /(^|\.)filmaffinity\.com$/,
      path: /^\/[a-z]{2}\/film(\d+)\.html/,
      title: ['h1#main-title', 'h1'],
      url: filmaffinityUrl,
    },
    {
      host: /^www\.rottentomatoes\.com$/,
      path: /^\/((?:m|tv)\/[^/]+)(?:\/s(\d+))?/,
      title: ['media-hero [slot="title"]', 'h1'],
      url: ([, id, season]) =>
        byWikidata('P1258', id).then((url) =>
          url ? imdbUrl(ttOf(url), season && String(Number(season))) : season ? null : byMetadata()
        ),
    },
    {
      host: /^www\.(sensacine\.com|allocine\.fr)$/,
      path: /^\/(?:peliculas\/pelicula-|series\/serie-|film\/fichefilm[-_]gen_cfilm=|series\/ficheserie[-_]gen_cserie=)(\d+)/,
      title: ['.titlebar-page .titlebar-title', '.titlebar-title-xl', 'h1'],
      url: ([, id]) =>
        byWikidata(/serie/.test(location.pathname) ? 'P1267' : 'P1265', id).then((url) => url ?? byMetadata()),
    },
    {
      host: /^letterboxd\.com$/,
      path: /^\/film\//,
      title: 'h1.headline-1',
      url: () => imdbUrl(ttOf(document.querySelector('a[data-track-action="IMDb"]')?.href) ?? pageImdbId()),
    },
    {
      host: /^www\.themoviedb\.org$/,
      path: /^\/(movie|tv)\/(\d+)(?:[^/]*\/season\/(\d+)(?:\/episode\/\d+)?\/?$)?/,
      title: ['section.header .title h2', 'h3:has(> a.no_click.open)'],
      url: ([, kind, id, season]) => byTmdb(id, kind === 'tv' ? 'show' : 'movie', season),
    },
    {
      host: /^(app\.)?trakt\.tv$/,
      path: /^\/(movies|shows)\/([^/]+)(?:\/seasons\/(\d+))?/,
      title: ['h1.trakt-responsive-title', '#summary-wrapper div > h1'],
      url: ([, kind, slug, season]) =>
        trakt(`${kind}/${slug}`).then((d) =>
          imdbUrl(d?.ids?.imdb, new URLSearchParams(location.search).get('season') ?? season)
        ),
    },
    {
      host: /^www\.justwatch\.com$/,
      path: /^\/[a-z]{2}\/[^/]+\/[^/]+/,
      title: 'h1',
      url: justwatchUrl,
    },
    {
      host: /^simkl\.com$/,
      path: /^\/(movies|tv|anime)\/(\d+)(?:\/([^/]+)\/season-(\d+)\/episode-\d+)?/,
      title: ['h1.headDetail', 'h1'],
      // Debajo del título: al lado se montaba sobre «Share».
      near: (el) => el.closest('.bigtext') ?? el,
      after: true,
      css: { margin: '6px 0 2px', 'align-self': 'flex-start' },
      url: ([, kind, id, slug, season]) =>
        season
          ? imdbIdFromPage(`/${kind}/${id}/${slug}`).then((imdb) => imdbUrl(imdb, season))
          : imdbUrl(pageImdbId()),
    },
    {
      host: /^mdblist\.com$/,
      path: /^\/(movie|show)\/([^/]+)(?:\/season\/(\d+)(\/episode\/\d+)?)?/,
      title: 'h1.movie-hero__title',
      url: ([, kind, slug, season, episode]) =>
        episode
          ? imdbIdFromPage(`/${kind}/${slug}`).then((id) => imdbUrl(id, season))
          : imdbUrl(ttOf(slug) ?? imdbLinkIn(document), season),
    },
    {
      // Solo el orden oficial numera las temporadas como DMM.
      host: /^(www\.)?thetvdb\.com$/,
      path: /^\/(movies|series)\/([^/]+)(?:\/(seasons\/official\/(\d+)|episodes\/\d+))?\/?$/,
      title: ['h1#series_title', 'h1'],
      url: ([, , slug, inner, number]) => {
        if (!inner) return imdbUrl(imdbLinkIn(document));
        const season =
          number ??
          document.querySelector('a[href*="/seasons/official/"]')?.getAttribute('href')?.match(/\/official\/(\d+)/)?.[1];
        return season ? imdbIdFromPage(`/series/${slug}`).then((id) => imdbUrl(id, season)) : null;
      },
    },
    {
      host: /^www\.metacritic\.com$/,
      path: /^\/(?:movie|tv)\/[^/]+(?:\/season-(\d+))?/,
      title: ['h1[data-testid="hero-title"] > span:last-child', 'div.hero-season-title__season, div.hero-episode-title', 'h1'],
      url: ([, season]) => imdbUrl(metacriticId(), season),
    },
    {
      host: /^www\.criticker\.com$/,
      path: /^\/(film|tv)\//,
      title: 'h1',
      url: () => imdbUrl(imdbLinkIn(document)),
    },
    {
      host: /^www\.icheckmovies\.com$/,
      path: /^\/movies\/[^/]+/,
      title: ['#movie > h1', 'h1'],
      url: () => imdbUrl(ttOf(document.querySelector('a.optionIMDB')?.href) ?? pageImdbId()),
    },
    {
      host: /^www\.serializd\.com$/,
      path: /^\/show\/[^/]*-(\d+)(?:\/season\/\d+\/(\d+)(?:\/episode\/\d+)?\/?$|\/|$)/,
      title: 'h1.big-heading, div.big-heading',
      url: ([, id, season]) => byTmdb(id, 'show', season),
    },
    { host: /^www\.tvmaze\.com$/, path: /^\/(shows|seasons|episodes)\/(\d+)/, title: 'h1', url: tvmazeUrl },
    {
      host: /^web\.stremio\.com$/,
      hash: true,
      path: /^#\/detail\/(?:movie|series)\/(tt\d+)/,
      title: ["div[class*='facts-']", "div[class*='runtime-release-info-container']"],
      url: ([, id]) => imdbUrl(id),
    },
    { host: /\.wikipedia\.org$/, path: /^\/wiki\//, title: '#firstHeading', url: wikipediaUrl },
    {
      host: /^www\.blu-ray\.com$/,
      path: /^\/(?:movies|dvd)\/[^/]+\/\d+\/?$/,
      title: 'h1',
      url: () => imdbUrl(pageImdbId()),
    },
    {
      host: /^www\.netflix\.com$/,
      path: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(\d+)/,
      title: ['h2', 'h1'],
      url: ([, id]) => byWikidata('P1874', id),
    },
    {
      host: /^www\.filmin\.es$/,
      path: /^\/(pelicula|serie|corto)\/[^/]+/,
      title: 'h1',
      url: ([, kind]) => {
        const h1 = document.querySelector('h1');
        const facts = h1?.parentElement?.parentElement?.parentElement?.innerText ?? '';
        const year = facts.match(/^\s*((?:19|20)\d\d)\b/m)?.[1];
        return year ? byTitle(h1.textContent.trim(), year, kind === 'serie' ? 'show' : 'movie') : null;
      },
    },
    { host: /^anidb\.net$/, path: /^\/anime\/(\d+)/, title: 'h1.anime', url: ([, id]) => animeUrl(id) },
    { host: /^myanimelist\.net$/, path: /^\/anime\/(\d+)/, title: 'h1.title-name', url: ([, id]) => animeUrl(null, id) },
    { host: /^anilist\.co$/, path: /^\/anime\/(\d+)/, title: 'h1', url: anilistUrl },
    { host: /^kitsu\.app$/, path: /^\/anime\/([^/]+)/, title: 'section.media--title h3', url: kitsuUrl },
    {
      host: /^www\.livechart\.me$/,
      path: /^\/anime\/\d+/,
      title: '.lc-anime-details-layout__title-bar .lcm3-app-bar__trailing-actions',
      url: livechartUrl,
    },
  ];

  // Cualquier otra web: solo si la página trata de un único título.
  const NOT_GENERIC =
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|youtube\.com|reddit\.com|x\.com|twitter\.com|facebook\.com|github\.com|claude\.ai|chatgpt\.com|outlook\.\w+|icloud\.com)$/;
  const GENERIC = {
    path: /^/,
    title: 'h1',
    url: () => imdbUrl(pageImdbId()) ?? byMetadata(),
  };

  // ---------- Radarr y Sonarr propios ----------

  function arrApp() {
    const name = document.querySelector('meta[name="description"]')?.content?.trim().match(/^(Radarr|Sonarr)$/)?.[1];
    if (!name) return null;
    const base =
      Array.from(document.querySelectorAll('script:not([src])'), (s) =>
        s.textContent.match(/window\.(?:Radarr|Sonarr)\s*=\s*\{\s*urlBase:\s*['"]([^'"]*)['"]/)
      ).find(Boolean)?.[1] ??
      new URL(document.querySelector('script[src*="initialize.js"]')?.src ?? location.href).pathname
        .replace(/\/initialize\.js$/, '')
        .replace(/\/$/, '');
    return { kind: name === 'Radarr' ? 'movie' : 'series', base };
  }

  let arrConfig;
  // Lee la biblioteca con la misma clave que usa la propia página. La clave
  // no sale de ese servidor.
  function arrApi(app, path) {
    const read = (re, js) => js.match(re)?.[1];
    arrConfig ??= fetch(`${app.base}/initialize.json`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(
        (json) =>
          json ??
          fetch(`${app.base}/initialize.js`)
            .then((res) => {
              if (!res.ok) throw new Error(`initialize: ${res.status}`);
              return res.text();
            })
            .then((js) => ({
              apiKey: read(/apiKey:\s*['"]([^'"]*)['"]/, js),
              apiRoot: read(/apiRoot:\s*['"]([^'"]*)['"]/, js),
            }))
      )
      .then(({ apiKey, apiRoot }) => ({ apiKey, apiRoot: apiRoot ?? `${app.base}/api/v3` }))
      .catch((error) => {
        arrConfig = undefined;
        throw error;
      });
    return arrConfig.then(({ apiKey, apiRoot }) =>
      getJson(apiRoot + path, apiKey ? { headers: { 'X-Api-Key': apiKey } } : undefined)
    );
  }

  function arrItem(app, slug) {
    if (app.kind === 'series') {
      return arrApi(app, '/series').then((list) => list?.find((s) => s.titleSlug === slug));
    }
    const tmdb = slug.match(/(\d+)$/)?.[1];
    return tmdb ? arrApi(app, `/movie?tmdbId=${tmdb}`).then((movies) => movies?.[0]) : Promise.resolve(null);
  }

  // Los nombres de clase cambian en cada versión: la cabecera es el elemento
  // visible cuyo texto es el título.
  function arrSite(app) {
    const titles = new Map();
    return {
      path: new RegExp(`/${app.kind}/([^/]+)/?$`),
      title: ([, slug]) => {
        const wanted = titles.get(slug);
        if (wanted === undefined) {
          titles.set(slug, null);
          arrItem(app, decodeURIComponent(slug))
            .then((item) => {
              titles.set(slug, item?.title ?? null);
              schedule();
            })
            .catch(() => {});
        }
        if (!wanted) return null;
        const ownText = (el) =>
          Array.from(el.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent)
            .join('')
            .trim();
        return Array.from(document.querySelectorAll('div, span, h1, h2')).find(
          (el) => ownText(el) === wanted && visible(el)
        );
      },
      url: ([, slug]) => arrItem(app, decodeURIComponent(slug)).then((item) => imdbUrl(item?.imdbId)),
    };
  }

  // ---------- Listas ----------
  // direct: la dirección se sabe sin consultar nada. En las demás se averigua
  // al pulsar, para no hacer una consulta por cada título de la lista.

  const LISTS = [
    {
      host: /^(www|m)\.imdb\.com$/,
      page: /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:search|find|list|chart|calendar|name|user)\b/,
      items: '.ipc-metadata-list-summary-item, .find-title-result',
      spot: (item) =>
        item.querySelector('.ipc-title') ??
        Array.from(item.querySelectorAll('a[href*="/title/tt"]')).find((a) => a.textContent.trim()),
      url: (item) => imdbUrl(ttOf(item.querySelector('a[href*="/title/tt"]')?.href)),
    },
    {
      host: /^mdblist\.com$/,
      page: /^\/(?!movie\/|show\/)/,
      items: 'div.ui.centered.cards > div',
      spot: (item) => item.querySelector('div.header'),
      after: true,
      css: { margin: '4px 0 0' },
      url: (item) => imdbUrl(imdbLinkIn(item)),
    },
    {
      host: /^www\.icheckmovies\.com$/,
      page: /^\/lists\//,
      items: 'ol#itemListMovies > li',
      spot: (item) => item.querySelector('h2 a'),
      url: (item) => imdbUrl(ttOf(item.querySelector('a.optionIMDB')?.href)),
    },
    {
      host: /(^|\.)filmaffinity\.com$/,
      page: /^\/[a-z]{2}\/(?!film\d)[^/]*(?:search|top|ranking|cat|list|rdcat)/,
      link: /^\/[a-z]{2}\/film(\d+)\.html$/,
      url: ([, id]) => () => byWikidata('P480', id),
    },
    {
      host: /^www\.themoviedb\.org$/,
      page: /^\/(?!(?:movie|tv)\/\d)/,
      link: /^\/(movie|tv)\/(\d+)[^/]*$/,
      url: ([, kind, id]) => () => byTmdb(id, kind === 'tv' ? 'show' : 'movie'),
    },
    {
      host: /^www\.tvmaze\.com$/,
      page: /^\/(?!(?:shows|seasons|episodes)\/\d)/,
      link: /^\/shows\/(\d+)\/[^/]+$/,
      url: ([, id]) => () => tvmazeUrl([null, 'shows', id]),
    },
    {
      host: /^anilist\.co$/,
      page: /^\/(?!anime\/\d)/,
      link: /^\/anime\/(\d+)\//,
      url: (match) => () => anilistUrl(match),
    },
    {
      host: /^myanimelist\.net$/,
      page: /^\/(?!anime\/\d)/,
      link: /^\/anime\/(\d+)\/[^/]+$/,
      url: ([, id]) => animeUrl(null, id),
    },
  ];

  // ¿Se corta el botón por no caber en su caja?
  function isClipped(element) {
    const box = element.getBoundingClientRect();
    let parent = element.parentElement;
    for (let depth = 0; depth < 3 && parent; depth++, parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const edge = parent.getBoundingClientRect();
      if (style.overflowX !== 'visible' && box.right > edge.right + 1) return true;
      if (style.overflowY !== 'visible' && box.bottom > edge.bottom + 1) return true;
    }
    return false;
  }

  const seen = new WeakSet();
  function runList(list) {
    if (!list.page.test(location.pathname)) return;
    if (list.items) {
      document.querySelectorAll(list.items).forEach((item) => {
        const spot = list.spot(item);
        const url = list.url(item);
        if (spot && url) place(spot, url, url, { after: list.after, css: list.css });
      });
      return;
    }
    // Las tarjetas suelen enlazar el título dos veces: un botón por título.
    const used = new Set(Array.from(placed.values(), (entry) => entry.key));
    document.querySelectorAll('a[href]').forEach((link) => {
      if (link.host !== location.host || link.dataset.dmmBoton !== undefined) return;
      const match = link.pathname.match(list.link);
      if (!match) return;
      if (placed.has(link)) return place(link, match[0], null, { after: true });
      if (seen.has(link) || used.has(match[0])) return;
      if (!link.textContent.trim() || link.querySelector('img, [style*="background-image"]')) return;
      if (link.style.backgroundImage || link.hasAttribute('lazy') || !visible(link)) return;
      used.add(match[0]);
      const button = place(link, match[0], list.url(match), { after: true });
      if (button && isClipped(button)) {
        button.remove();
        placed.delete(link);
        seen.add(link);
      }
    });
  }

  // ---------- Búsqueda de Google ----------

  // Resultados que son la ficha de un título, según la dirección que se lee
  // sobre cada uno (el enlace real a veces va oculto).
  const FILM_RESULT =
    /(?:^|\.)(?:imdb\.com\/(?:[a-z-]+\/)?title|filmaffinity\.com|rottentomatoes\.com\/(?:m|tv)|letterboxd\.com\/film|themoviedb\.org\/(?:movie|tv)|sensacine\.com\/(?:peliculas|series)|justwatch\.com)(?:\/|$)/;

  function runGoogle() {
    // La ficha grande de la película o serie.
    const panel = Array.from(document.querySelectorAll('[data-attrid="title"]')).find(visible);
    const kind = document.querySelector('[data-attrid^="kc:/film/film:"]')
      ? 'movie'
      : document.querySelector('[data-attrid^="kc:/tv/tv_program:"]')
        ? 'show'
        : null;
    if (panel && kind) {
      const name = Array.from(panel.childNodes)
        .filter((node) => node.dataset?.dmmBoton === undefined)
        .map((node) => node.textContent)
        .join('')
        .trim();
      const year = document.querySelector('[data-attrid="subtitle"]')?.textContent.match(/(?:19|20)\d\d/)?.[0];
      const key = `google:${kind}:${name}:${year}`;
      place(panel, key, once(key, () => byTitle(name, year, kind)));
    }

    // Los resultados de webs de cine, un botón por título.
    const used = new Set();
    let count = 0;
    document.querySelectorAll('#search a h3, #rso a h3').forEach((h3) => {
      if (count >= 6) return;
      const link = h3.closest('a');
      const cite = link.querySelector('cite')?.textContent ?? '';
      const address = cite.replace(/^https?:\/\//, '').replace(/\s*›\s*/g, '/').trim();
      const direct = /(^|\.)imdb\.com$/.test(link.hostname) ? ttOf(link.pathname) : null;
      if (!direct && !FILM_RESULT.test(address)) return;
      const text = h3.firstChild?.textContent ?? '';
      if (/episod/i.test(text)) return;
      const [, name, year] = text.match(/^["“]?(.+?)["”]?\s*\([^()]*?((?:19|20)\d\d)/) ?? [];
      const clean = name?.replace(/\s*\((?:TV|Serie|Miniserie)[^)]*\)/gi, '');
      if (!direct && !clean) return;
      const key = direct ?? `${plain(clean)}:${year}`;
      if (used.has(key)) return;
      used.add(key);
      count++;
      place(h3, key, direct ? imdbUrl(direct) : once(`google:${key}`, () => byTitle(clean, year)));
    });
  }

  // ---------- Enlaces de torrents ----------

  function runMagnets() {
    const hashes = new Set();
    const add = (link, hash) => {
      if (!hash) return;
      hashes.add(hash.toLowerCase());
      place(link, hash, `${DMM}/library?addMagnet=${hash}`, { after: true, label: 'DMM🧲' });
    };
    document.querySelectorAll('a[href^="magnet:?"]').forEach((link) => {
      const xt = new URLSearchParams(link.href.slice(link.href.indexOf('?'))).get('xt');
      if (xt?.startsWith('urn:btih:')) add(link, xt.slice(9));
    });
    document.querySelectorAll('a[href*=".torrent"]').forEach((link) => {
      const hash = link.href.match(/\/([a-fA-F0-9]{40})\.torrent\b/)?.[1];
      if (hash && (placed.has(link) || !hashes.has(hash.toLowerCase()))) add(link, hash);
    });
  }

  // ---------- Puesta en marcha ----------

  const isGoogle = /^www\.google\.[a-z.]+$/.test(host);
  const app = arrApp();
  const site =
    TITLE_SITES.find((s) => s.host.test(host)) ??
    (app ? arrSite(app) : NOT_GENERIC.test(host) ? null : GENERIC);
  const list = LISTS.find((l) => l.host.test(host));

  function run() {
    let el = null;
    let key = '';
    const match = site && (site.hash ? location.hash : location.pathname).match(site.path);
    if (match) {
      el = typeof site.title === 'function' ? site.title(match) : firstVisible(site.title);
      if (el && site.near) el = site.near(el);
      key = location.pathname + location.search + (site.hash ? location.hash : '');
    }
    sweep(el, key);
    if (el) {
      const known = lookups.get(key);
      const url = known || placed.get(el)?.key === key ? null : site.url(match);
      if (known) place(el, key, once(key, () => site.url(match)), { after: site.after, css: site.css, title: true });
      else if (url) place(el, key, once(key, () => url), { after: site.after, css: site.css, title: true });
    }
    if (list) runList(list);
    if (isGoogle && location.pathname === '/search') runGoogle();
    runMagnets();
  }

  let timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 400);
  }

  function start() {
    run();
    // Se vigila el documento entero: IMDb y otras webs sustituyen bloques
    // completos al terminar de cargar, y el botón se iba con ellos.
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('popstate', schedule);
    window.addEventListener('hashchange', schedule);
  }

  // Se espera a que la página termine de cargar, como mucho 2,5 segundos.
  if (document.readyState === 'complete') start();
  else {
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      start();
    };
    window.addEventListener('load', () => setTimeout(go, 200));
    setTimeout(go, 2500);
  }
})();
