#!/usr/bin/env bash
set -euo pipefail

# Publica la carpeta app/ en la rama gh-pages (GitHub Pages)
git push origin main
git subtree push --prefix app origin gh-pages
echo "PWA publicada en https://gmhh801.github.io/devocionario-pasionista/"
