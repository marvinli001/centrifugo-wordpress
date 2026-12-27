#!/bin/sh
set -eu
npm run build
mkdir -p dist/centrifugo-wordpress/dist
cp centrifugo-wordpress.php LICENSE README.md dist/centrifugo-wordpress/
cp dist/chat.js dist/chat.css dist/NOTICES.txt dist/centrifugo-wordpress/dist/
cd dist
zip -q -X -rFS centrifugo-wordpress.zip centrifugo-wordpress
