#!/bin/zsh
# Start de app op deze computer en opent hem in de browser. Dubbelklik in Finder; sluit dit venster om te stoppen.
cd "$(dirname "$0")" || exit 1
[ -s "$HOME/.nvm/nvm.sh" ] && source "$HOME/.nvm/nvm.sh" && nvm use 22 >/dev/null 2>&1
# Geen geschikte Node.js op deze computer: zet een eigen kopie in .node/ (geen beheerdersrechten nodig).
geschikt() { node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null; }
geschikt || export PATH="$PWD/.node/bin:$PATH"
if ! geschikt; then
  echo "Node.js wordt eenmalig gedownload van nodejs.org..."
  arch=x64; [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ] && arch=arm64
  basis="https://nodejs.org/dist/latest-v22.x"
  tmp=$(mktemp -d)
  regel=$(curl -fsSL "$basis/SHASUMS256.txt" | grep "darwin-$arch.tar.gz$")
  bestand=${regel##* }
  if [ -n "$bestand" ] && curl -f --progress-bar -o "$tmp/$bestand" "$basis/$bestand" \
     && (cd "$tmp" && echo "$regel" | shasum -a 256 -c - >/dev/null); then
    rm -rf .node && mkdir .node && tar -xzf "$tmp/$bestand" -C .node --strip-components=1
  fi
  rm -rf "$tmp"
  hash -r
  if ! geschikt; then
    echo "Downloaden van Node.js is niet gelukt. Controleer de internetverbinding en probeer het opnieuw."
    read -r "?Druk op Enter om te sluiten."; exit 1
  fi
fi
[ -d node_modules ] || npm install
# Poort 5183: 5173 is vaak al bezet door een andere ontwikkelserver.
export PORT="${PORT:-5183}"
if curl -s -f -o /dev/null "http://localhost:$PORT/api/gezondheid"; then
  open "http://localhost:$PORT"; exit 0
fi
(until curl -s -f -o /dev/null "http://localhost:$PORT/api/gezondheid"; do sleep 1; done; open "http://localhost:$PORT") &
npm start
