# Snowy for Linux ❄️

Snow for your GNOME desktop. Flakes drift over your screen and settle on top of your windows, your pointer shovels them aside, and three snowmen have a snowball fight on your wallpaper.

![Snow settling on a text editor window while the pointer sweeps it off, three snowmen on a snowy hill below](docs/demo.gif)

This extension is inspired by [**Snowy for Mac**](https://github.com/soloiaros/snowy-mac) by Yaroslav Solovev ([soloiaros](https://github.com/soloiaros)). The idea of snow that settles on your windows and that you can push around with the pointer is his. Snowy for Linux brings it to GNOME, written from scratch as a GNOME Shell extension. If you have a Mac, go get the original.

## What it does

- **Snow settles on windows.** Each window collects its own little drift along its top edge. It moves, minimizes and switches workspaces with the window, and shows up in the overview too.
- **Snow piles up along the bottom.** One continuous drift lies on top of a bottom dock (or along the bottom of the screen), in front of the windows.
- **Make a mess.** Drag the pointer sideways through a drift and it shovels the snow into a heap ahead of it; push the heap past the end of a window and it tumbles off. Shake a window to knock its snow off. Close it and its snow drops onto whatever is below.
- **Snowmen.** On the wallpaper, behind your windows, three snowmen throw snowballs at each other, dodge, get hit and fall over.
- **The snowflake in the top bar** turns the snow on or off and offers **Light**, **Steady** or **Flurry**, a **Wind** slider, the **Snowmen** switch and **Clear snow**.
- **Everything else is in one file**, `~/.config/snowy.conf`: how many flakes, how deep the drifts get, the frame rate, the pointer's reach. Save it and the snow restarts with the new values.

![Close-up of the three snowmen throwing snowballs](docs/snowmen.gif)

## Discreet and light

- Nothing takes your clicks. Snow on a window sits above its title bar, never over its content. The snowmen live on the wallpaper, behind every window.
- The bottom drift is the one exception: it sits in front of the windows, so its peaks can cover the bottom edge of a window that reaches the dock. Lower `bottom` in `snowy.conf` (or set it to 0) to keep it out of the way. It hides in fullscreen and in the overview.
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

The install touches only the extension's own folder, with no `sudo`, no system files and no GSettings schema. Its one other file is `~/.config/snowy.conf`, which the extension creates on its first start.

To update, pull and run `./install.sh` again, then log out and back in. To remove it, and its settings file:

```sh
gnome-extensions uninstall snowy@logorrheique.github.com
rm ~/.config/snowy.conf
```

## Settings

Open `~/.config/snowy.conf` in any text editor. Each setting is explained in the file:

```ini
[snowy]
intensity=flurry
# -1 (blowing left) to 1 (blowing right)
wind=-0.5
# deepest snow along the bottom, in px
bottom=12
snowmen=false
```

A missing setting, or one that is not valid, falls back to its default, and numbers are kept within safe bounds. Delete the file to start over from the defaults.

## How it works

- `extension.js`: the top-bar menu, the falling flakes and the drifts. Each window's drift is a child of the window's own actor, so it stacks, moves and animates with it at no extra cost.
- `snowmath.js`: the drift profiles, with no GNOME imports. Run `gjs -m tests/snowmath.test.js` to check it.
- `config.js` and `snowy.conf`: the settings file, its defaults and its bounds. Run `gjs -m tests/config.test.js` to check it.
- `snowmen.js`: the snowmen. Each one is drawn once per pose with cairo and moves only through actor transforms.

Known limits: sizes ignore HiDPI scaling, the snowmen and the bottom drift appear only on the primary monitor, and drifts restart after the screen is locked.

## Credits

Snowy for Linux would not exist without [Snowy for Mac](https://github.com/soloiaros/snowy-mac) by Yaroslav Solovev ([soloiaros](https://github.com/soloiaros)): the idea and the name come from his app. Thank you!

This is an independent port, not affiliated with the original, and it shares no code with it.

[MIT License](LICENSE)
