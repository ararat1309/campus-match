#!/bin/zsh
cd "$(dirname "$0")/.." || exit 1
python3 scripts/configure_bot.py
read -r '?Нажми Enter, чтобы закрыть окно.'
