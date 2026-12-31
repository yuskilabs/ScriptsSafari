# Scripts para Safari

Scripts propios para Safari en iPhone, iPad y Mac. Se usan con un gestor como Stay o Userscripts.

## Scripts

| Script | Qué hace | Instalar |
|---|---|---|
| Gráfica de Keepa en Amazon | Muestra el historial de precios de Keepa en las páginas de producto de Amazon | [Instalar](https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/keepa-safari.user.js) |
| DMM en un clic | Abre la película, serie o anime en Debrid Media Manager desde IMDb, Google, FilmAffinity y muchas más webs | [Instalar](https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/dmm-en-un-clic.user.js) |
| Descargar de YouTube | Guarda un vídeo de YouTube, o solo su audio, eligiendo formato y calidad. [Necesita un paso previo](#descargar-de-youtube) | [Instalar](https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/descargar-youtube.user.js) |

## Instalación

1. Instala un gestor de scripts y actívalo en las extensiones de Safari.
2. Abre en Safari el enlace «Instalar» de la tabla.
3. Acepta la instalación desde el gestor.

## Descargar de YouTube

El botón necesita un ayudante gratuito que hace la descarga. Se prepara una sola vez en cada aparato.

**En el Mac**

1. Abre la app Terminal, pega esta línea y pulsa Intro:

   ```
   curl -fsSL https://raw.githubusercontent.com/yuskilabs/ScriptsSafari/main/descargar-youtube-mac.sh | bash
   ```

2. Espera a que ponga «Listo».
3. La primera vez que uses el botón, Safari preguntará si puede abrir «Descargar YouTube». Acepta.

Los archivos se guardan en Películas > YouTube.

**En el iPhone o el iPad**

1. Instala [a-Shell](https://apps.apple.com/app/a-shell/id1473805438), que es gratuita. La versión «mini» no sirve.
2. Ábrela, escribe `pip install --upgrade yt-dlp` y pulsa Intro.
3. Al usar el botón, acepta que se abra a-Shell y déjala en pantalla hasta que termine.

Los archivos se guardan en la app Archivos, en En mi iPhone > a-Shell > YouTube. Si un día deja de descargar, repite el paso 2.

Descarga solo vídeos tuyos o que tengas permiso para guardar: las condiciones de YouTube no permiten descargar los demás.

No oficial, sin relación con Keepa, Amazon, YouTube ni Debrid Media Manager.
