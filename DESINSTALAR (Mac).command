#!/bin/bash
# Doble clic para desinstalar lo que instaló "INSTALAR (Mac).command".
# Pregunta antes de borrar cada cosa. Tus videos NO se tocan.
cd "$(dirname "$0")" || exit 1
for p in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do [ -d "$p" ] && PATH="$p:$PATH"; done
export PATH

preguntar() { echo; read -r -p "  $1 (s/n): " r; [[ "$r" =~ ^[sS] ]]; }

echo
echo "  ============================================"
echo "   Desinstalar lo que usa el Panel de edición"
echo "  ============================================"
echo "   Antes de seguir, cerrá la ventana negra del panel si está abierta."
echo "   Te voy a preguntar por cada cosa. Si algún programa lo usás"
echo "   para otra cosa, contestá n y queda instalado."

if command -v brew >/dev/null 2>&1; then
  if preguntar "¿Desinstalar Whisper (subtítulos)?"; then
    brew uninstall openai-whisper
    rm -rf "$HOME/.cache/whisper"
  fi
  if preguntar "¿Desinstalar ffmpeg?"; then brew uninstall --ignore-dependencies ffmpeg; fi
  if preguntar "¿Desinstalar Node.js?"; then brew uninstall --ignore-dependencies node; fi
  brew autoremove >/dev/null 2>&1
fi

if [ -e "$HOME/.local/bin/claude" ] || [ -d "$HOME/.local/share/claude" ]; then
  if preguntar "¿Desinstalar Claude Code?"; then
    rm -f "$HOME/.local/bin/claude"
    rm -rf "$HOME/.local/share/claude"
    if preguntar "¿Borrar también tus conversaciones y el inicio de sesión de Claude Code?"; then
      rm -rf "$HOME/.claude"
      rm -f "$HOME/.claude.json"
    fi
  fi
fi

if command -v brew >/dev/null 2>&1; then
  if preguntar "¿Desinstalar Homebrew? (contestá n si lo usás para otros programas)"; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/uninstall.sh)"
    [ -f "$HOME/.zprofile" ] && sed -i '' '/brew shellenv/d' "$HOME/.zprofile"
  fi
fi

echo
echo "  Listo."
echo "  Falta un solo paso, a mano: llevar a la Papelera esta carpeta del panel."
echo "  OJO: adentro (en la carpeta 'videos') están tus videos editados y aprobados."
echo "  Si los querés conservar, movelos a otro lado antes de borrar la carpeta."
echo
read -r -p "  Apretá Enter para cerrar." _
