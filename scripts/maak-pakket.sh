#!/bin/zsh
# Zet een zip op het bureaublad om de app door te sturen. Alleen bestanden uit git, dus zonder database (data/).
set -e
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
git ls-files | rsync -a --files-from=- ./ "$tmp/Verkeersplannen/"
zip="$HOME/Desktop/Verkeersplannen-$(date +%F).zip"
rm -f "$zip"
(cd "$tmp" && zip -qr "$zip" Verkeersplannen)
rm -rf "$tmp"
echo "Klaar: $zip"
