# Snowy for Linux ❄️

Snow for your GNOME desktop. Flakes drift over your screen and settle on top of your windows, your pointer brushes them off, and three snowmen have a snowball fight on your wallpaper.

![Snow settling on a text editor window while the pointer sweeps it off, three snowmen on a snowy hill below](docs/demo.gif)

An unofficial Linux take on [Snowy for Mac](https://github.com/soloiaros/snowy-mac), written from scratch as a GNOME Shell extension.

## What it does

- **Snow settles on windows.** Each window collects its own little drift along its top edge. It moves, minimizes and switches workspaces with the window, and shows up in the overview too.
- **Make a mess.** Brush a drift with the pointer and the snow puffs up and falls. Shake a window to knock its snow off. Close it and its snow drops onto whatever is below.
- **Snowmen.** On the wallpaper, behind your windows, three snowmen throw snowballs at each other, dodge, get hit and fall over.
- **The snowflake in the top bar** turns the snow on or off and offers **Light**, **Steady** or **Flurry**, a **Wind** slider, the **Snowmen** switch and **Clear snow**.

![Close-up of the three snowmen throwing snowballs](docs/snowmen.gif)

## Discreet and light

- Nothing takes your clicks. Snow on a window sits above its title bar, never over its content. The snowmen and the bottom drift live on the wallpaper, behind every window.
- Snow stops in fullscreen, in the overview, when paused, and when *Reduce Animation* is on in Accessibility settings. When it is stopped, it costs nothing.
- All the flakes are drawn by a single actor, at about 30 frames a second.

## Install

You need **GNOME Shell 50** (Ubuntu 26.04, Fedora 44 and other current distributions).

```sh
git clone https://github.com/Logorrheique/snowy-linux.git
cd snowy-linux
./install.sh
```

On Wayland, GNOME only notices new extensions when you log in. Log out and back in, then run:

```sh
gnome-extensions enable snowy@logorrheique.github.com
```

<details>
<summary>Try it without logging out</summary>

Press <kbd>Alt</kbd>+<kbd>F2</kbd>, type `lg`, press <kbd>Enter</kbd>. In the window that opens, paste this line and press <kbd>Enter</kbd>, then press <kbd>Esc</kbd>:

```js
(u => { const m = Main.extensionManager; m.loadExtension(m.createExtensionObject(u, imports.gi.Gio.File.new_for_path(imports.gi.GLib.get_user_data_dir() + '/gnome-shell/extensions/' + u), 2)).then(() => m.enableExtension(u)); })('snowy@logorrheique.github.com')
```

</details>

To update, pull and run `./install.sh` again, then log out and back in. To remove it:

```sh
gnome-extensions uninstall snowy@logorrheique.github.com
```

## Settings from a script

```sh
S=~/.local/share/gnome-shell/extensions/snowy@logorrheique.github.com/schemas
gsettings --schemadir $S set org.gnome.shell.extensions.snowy intensity flurry   # light, steady, flurry
gsettings --schemadir $S set org.gnome.shell.extensions.snowy wind -0.5          # -1 (left) to 1 (right)
gsettings --schemadir $S set org.gnome.shell.extensions.snowy snowmen false
gsettings --schemadir $S set org.gnome.shell.extensions.snowy snowing false
```

## How it works

- `extension.js`: the top-bar menu, the falling flakes and the drifts. Each window's drift is a child of the window's own actor, so it stacks, moves and animates with it at no extra cost.
- `snowmath.js`: the drift profiles, with no GNOME imports. Run `gjs -m tests/snowmath.test.js` to check it.
- `snowmen.js`: the snowmen. Each one is drawn once per pose with cairo and moves only through actor transforms.

Known limits: sizes ignore HiDPI scaling, the snowmen and the bottom drift appear only on the primary monitor, and drifts restart after the screen is locked.

## Credits

Inspired by [Snowy for Mac](https://github.com/soloiaros/snowy-mac) by Yaroslav Solovev. This project is not affiliated with it and shares no code with it.

[MIT License](LICENSE)
