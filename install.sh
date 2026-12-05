#!/bin/sh
# Installs Snowy for the current user. Run again to update.
set -e
cd "$(dirname "$0")"
uuid=$(sed -n 's/.*"uuid": *"\([^"]*\)".*/\1/p' metadata.json)
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"
mkdir -p "$dest/schemas"
cp metadata.json extension.js snowmath.js snowmen.js "$dest/"
cp schemas/*.gschema.xml "$dest/schemas/"
glib-compile-schemas "$dest/schemas"
echo "Installed to $dest"
if gnome-extensions info "$uuid" >/dev/null 2>&1; then
    gnome-extensions enable "$uuid"
    echo "Enabled. Changed files take effect after you log out and back in."
else
    echo "Log out and back in (GNOME on Wayland only discovers new extensions at login), then run:"
    echo "  gnome-extensions enable $uuid"
fi
