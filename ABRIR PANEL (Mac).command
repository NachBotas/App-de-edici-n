#!/bin/bash
# Doble clic para abrir el Panel de edición.
cd "$(dirname "$0")" || exit 1
for p in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do
  [ -d "$p" ] && PATH="$p:$PATH"
done
export PATH

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Todavía falta instalar lo que necesita el panel."
  echo "  Abrí primero el archivo 'INSTALAR (Mac).command'."
  echo
  read -r -p "  Apretá Enter para cerrar." _
  exit 1
fi

echo
echo "  Abriendo el Panel de edición…"
node server.js --abrir
