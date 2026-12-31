#!/bin/bash
# Prepara el Mac para el botón «Descargar de YouTube» (descargar-youtube.user.js), de yuskilabs.
# Crea la app «Descargar YouTube», que solo se abre desde el botón. No pide contraseña.
# Para quitarlo todo, borra las dos carpetas DATOS y APP que aparecen abajo.
set -euo pipefail

principal() {
  local DATOS="$HOME/Library/Application Support/DescargarYouTube"
  local APP="$HOME/Applications/Descargar YouTube.app"
  local GH="https://github.com" arq_deno arq_ff tmp suma

  [ "$(uname -s)" = Darwin ] || { echo "Este instalador es solo para Mac."; exit 1; }
  # Un Mac con chip Apple puede decir x86_64 si Terminal se abre con Rosetta.
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ]; then
    arq_deno=aarch64 arq_ff=arm64
  else
    arq_deno=x86_64 arq_ff=x64
  fi

  tmp=$(mktemp -d)
  trap "rm -rf '$tmp'" EXIT
  mkdir -p "$DATOS" "$HOME/Applications"
  bajar() { curl -fL --retry 3 --progress-bar -o "$tmp/$2" "$GH/$1"; }

  echo "1/4 Descargando yt-dlp…"
  bajar yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos yt-dlp_macos
  bajar yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS sumas
  suma=$(awk '$2 == "yt-dlp_macos" { print $1 }' "$tmp/sumas")
  [ -n "$suma" ] && [ "$(shasum -a 256 "$tmp/yt-dlp_macos" | awk '{ print $1 }')" = "$suma" ] ||
    { echo "La descarga de yt-dlp ha llegado dañada. Vuelve a intentarlo."; exit 1; }

  echo "2/4 Descargando el conversor de vídeo y audio…"
  bajar "eugeneware/ffmpeg-static/releases/latest/download/ffmpeg-darwin-$arq_ff.gz" ffmpeg.gz
  bajar "eugeneware/ffmpeg-static/releases/latest/download/ffprobe-darwin-$arq_ff.gz" ffprobe.gz
  gunzip "$tmp/ffmpeg.gz" "$tmp/ffprobe.gz"

  echo "3/4 Descargando el complemento que pide YouTube…"
  bajar "denoland/deno/releases/latest/download/deno-$arq_deno-apple-darwin.zip" deno.zip
  unzip -qo "$tmp/deno.zip" -d "$tmp"

  mv -f "$tmp/yt-dlp_macos" "$DATOS/yt-dlp"
  mv -f "$tmp/ffmpeg" "$tmp/ffprobe" "$tmp/deno" "$DATOS/"
  chmod +x "$DATOS/yt-dlp" "$DATOS/ffmpeg" "$DATOS/ffprobe" "$DATOS/deno"

  echo "4/4 Creando la app…"
  cat > "$DATOS/descargar.sh" <<'DESCARGAR'
#!/bin/bash
# Recibe yuskilabs-yt://descargar?v=ID&f=FORMATO&q=CALIDAD
# Cualquier web podría abrir esta dirección: solo se admite exactamente lo que envía el botón.
DATOS=$(cd "$(dirname "$0")" && pwd)
DESTINO="$HOME/Movies/YouTube"
REGISTRO="$DATOS/registro.txt"

patron='^yuskilabs-yt://descargar/?\?v=([A-Za-z0-9_-]{11})&f=(mp4|mkv|m4a|mp3)&q=(max|2160|1440|1080|720|480|360)$'
[[ "${1:-}" =~ $patron ]] || exit 2
id=${BASH_REMATCH[1]} formato=${BASH_REMATCH[2]} calidad=${BASH_REMATCH[3]}

aviso() { osascript -e 'on run a' -e 'display notification (item 1 of a) with title "Descargar YouTube"' -e 'end run' "$1" >/dev/null 2>&1; }

res=res
[ "$calidad" = max ] || res="res:$calidad"
case $formato in
  mp4) opciones=(-f bv+ba/b -S "lang,$res,vcodec:h264,acodec:aac" --merge-output-format mp4 --remux-video mp4) ;;
  mkv) opciones=(-f bv+ba/b -S "lang,$res" --merge-output-format mkv --remux-video mkv) ;;
  m4a) opciones=(-S "lang,acodec:aac" -x --audio-format m4a) ;;
  mp3) opciones=(-x --audio-format mp3 --audio-quality 0) ;;
esac

bajar() {
  "$DATOS/yt-dlp" --ignore-config --no-playlist --ffmpeg-location "$DATOS" --js-runtimes "deno:$DATOS/deno" \
    "${opciones[@]}" -P "$DESTINO" -o '%(title).150B [%(id)s] %(resolution)s.%(ext)s' --print after_move:filepath \
    "https://www.youtube.com/watch?v=$id" 2>"$REGISTRO"
}

mkdir -p "$DESTINO"
aviso "Descargando… Te aviso al terminar."
# Si falla, casi siempre es porque YouTube ha cambiado algo: se actualiza yt-dlp y se repite una vez.
archivo=$(bajar) || { "$DATOS/yt-dlp" -U >/dev/null 2>&1; archivo=$(bajar); } || {
  motivo=$(grep '^ERROR' "$REGISTRO" | tail -1 | cut -c1-300)
  osascript -e 'on run a' -e 'display dialog (item 1 of a) with title "Descargar YouTube" buttons {"Vale"} default button 1 with icon caution' -e 'end run' \
    "No se ha podido descargar. ${motivo:-Vuelve a intentarlo dentro de un rato.}" >/dev/null 2>&1
  exit 1
}
aviso "Vídeo o audio guardado."
open -R "$(printf '%s\n' "$archivo" | tail -1)"
DESCARGAR
  chmod +x "$DATOS/descargar.sh"

  cat > "$tmp/app.applescript" <<'APP'
on open location direccion
	set guion to (POSIX path of (path to home folder)) & "Library/Application Support/DescargarYouTube/descargar.sh"
	do shell script "/bin/bash " & quoted form of guion & " " & quoted form of direccion & " >/dev/null 2>&1 &"
end open location

on run
	display dialog "Esta app se usa desde el botón Descargar de YouTube en Safari." with title "Descargar YouTube" buttons {"Vale"} default button 1
end run
APP
  rm -rf "$APP"
  osacompile -o "$APP" "$tmp/app.applescript"
  local plist="$APP/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string com.yuskilabs.descargar-youtube "$plist"
  plutil -replace LSUIElement -bool true "$plist"
  plutil -replace CFBundleURLTypes -json '[{"CFBundleURLName":"Descargar YouTube","CFBundleURLSchemes":["yuskilabs-yt"]}]' "$plist"
  # Al cambiar la ficha de la app hay que volver a firmarla o macOS no la abre.
  codesign --force --deep --sign - "$APP"
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"

  echo
  echo "Listo. Ya puedes usar el botón Descargar en YouTube."
  echo "Los archivos se guardan en Películas > YouTube."
}

principal
