#!/bin/sh
# Installs Snowy for the current user, run again to update. It writes only the
# extension's own folder; the extension creates ~/.config/snowy.conf on first start.
set -e
cd "$(dirname "$0")"
uuid=$(sed -n 's/.*"uuid": *"\([^"]*\)".*/\1/p' metadata.json)
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/${uuid:?no uuid in metadata.json}"
rm -rf "$dest"
mkdir -p "$dest"
cp metadata.json extension.js config.js snowmath.js snowmen.js snowy.conf "$dest/"
echo "Installed to $dest"
if gnome-extensions info "$uuid" >/dev/null 2>&1; then
    gnome-extensions enable "$uuid"
    echo "Enabled. Changed files take effect after you log out and back in."
else
    echo "Log out and back in (GNOME on Wayland only discovers new extensions at login), then run:"
    echo "  gnome-extensions enable $uuid"
fi
