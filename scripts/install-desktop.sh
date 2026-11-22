#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"

mkdir -p "$DESKTOP_DIR" "$ICON_DIR"

cp "$APP_DIR/renderer/assets/icon.png" "$ICON_DIR/musicly.png"

cat > "$DESKTOP_DIR/musicly.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Musicly
GenericName=Typing Practice with YouTube Songs
Comment=Practica mecanografía con canciones de YouTube y letras sincronizadas
Exec=bash -c 'cd "$APP_DIR" && npm start'
Icon=musicly
Terminal=false
Categories=Education;Music;Utility;
StartupWMClass=Musicly
EOF

chmod +x "$DESKTOP_DIR/musicly.desktop"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DESKTOP_DIR" || true
fi

echo "Musicly instalado en el menú de aplicaciones: $DESKTOP_DIR/musicly.desktop"
