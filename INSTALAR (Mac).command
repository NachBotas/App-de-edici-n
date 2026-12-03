#!/bin/bash
# Doble clic UNA SOLA VEZ: instala todo lo que necesita el Panel de edición.
cd "$(dirname "$0")" || exit 1

pausa() { echo; read -r -p "  $1" _; }

echo
echo "  ================================================"
echo "   Instalando lo que necesita el Panel de edición"
echo "  ================================================"
echo "   Tarda entre 10 y 20 minutos. No cierres esta ventana."
echo "   Si te pide una contraseña, es la de tu Mac"
echo "   (mientras la escribís no se ve nada: es normal)."
echo

# 1. Homebrew (el instalador de programas)
BREW="$(command -v brew || true)"
[ -z "$BREW" ] && [ -x /opt/homebrew/bin/brew ] && BREW=/opt/homebrew/bin/brew
[ -z "$BREW" ] && [ -x /usr/local/bin/brew ] && BREW=/usr/local/bin/brew
if [ -z "$BREW" ]; then
  echo "  [1/4] Instalando Homebrew…"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  [ -x /opt/homebrew/bin/brew ] && BREW=/opt/homebrew/bin/brew
  [ -z "$BREW" ] && [ -x /usr/local/bin/brew ] && BREW=/usr/local/bin/brew
fi
if [ -z "$BREW" ]; then
  echo "  No se pudo instalar Homebrew. Sacale una captura a esta ventana y mandásela a Claude."
  pausa "Apretá Enter para cerrar."
  exit 1
fi
eval "$("$BREW" shellenv)"
grep -q 'brew shellenv' "$HOME/.zprofile" 2>/dev/null || echo "eval \"\$($BREW shellenv)\"" >> "$HOME/.zprofile"

# 2. Node.js y ffmpeg
echo "  [2/4] Instalando Node.js y ffmpeg…"
brew install node ffmpeg

# 3. Whisper (para subtítulos)
echo "  [3/4] Instalando Whisper (subtítulos)…"
brew install openai-whisper

# 4. Claude Code
echo "  [4/4] Instalando Claude Code…"
export PATH="$HOME/.local/bin:$PATH"
if ! command -v claude >/dev/null 2>&1; then
  curl -fsSL https://claude.ai/install.sh | bash
fi
export PATH="$HOME/.local/bin:$PATH"

echo
node tools/verificar.js

echo "  Último paso: iniciar sesión en Claude con tu cuenta."
echo "  Se va a abrir Claude acá mismo. Seguí los pasos (se abre el navegador)"
echo "  y cuando termines escribí  /exit  y apretá Enter."
pausa "Apretá Enter para seguir…"
claude

echo
echo "  ¡Listo! Desde ahora, para usar el panel abrí la app 'Panel de edición'"
echo "  (está en esta misma carpeta; podés arrastrarla al Dock)."
pausa "Apretá Enter para cerrar."
