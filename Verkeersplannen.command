#!/bin/zsh
# Start de app op deze computer en opent hem in de browser. Dubbelklik in Finder; sluit dit venster om te stoppen.
cd "$(dirname "$0")" || exit 1
[ -s "$HOME/.nvm/nvm.sh" ] && source "$HOME/.nvm/nvm.sh" && nvm use 22 >/dev/null 2>&1
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' 2>/dev/null; then
  echo "Node.js 22 of nieuwer is nodig (nvm install 22)."; read -r "?Druk op Enter om te sluiten."; exit 1
fi
[ -d node_modules ] || npm install
# Poort 5183: 5173 is vaak al bezet door een andere ontwikkelserver.
export PORT="${PORT:-5183}"
if curl -s -f -o /dev/null "http://localhost:$PORT/api/gezondheid"; then
  open "http://localhost:$PORT"; exit 0
fi
(until curl -s -f -o /dev/null "http://localhost:$PORT/api/gezondheid"; do sleep 1; done; open "http://localhost:$PORT") &
npm start
