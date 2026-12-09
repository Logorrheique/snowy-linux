# Snowy for Linux ❄️

Snow for your GNOME desktop. Flakes drift over your screen and settle on top of your windows, you clear them by hand or with a shovel, and three snowmen have a snowball fight in the drift along your dock.

![Snow settling on a text editor and a terminal in front of snowy mountains: the pointer pushes the editor's snow off by hand and it falls in clumps onto the snowmen's hill, then the shovel scrapes the terminal clean](docs/demo.gif)

<p align="center">
  <a href="https://snowy-linux.vercel.app"><b>Website</b></a> ·
  <a href="https://snowy-linux.vercel.app/demo.mp4"><b>Video</b></a> ·
  <a href="#install"><b>Install</b></a>
</p>

This extension is inspired by [**Snowy for Mac**](https://github.com/soloiaros/snowy-mac) by Yaroslav Solovev ([soloiaros](https://github.com/soloiaros)). The idea of snow that settles on your windows and that you can push around with the pointer is his. Snowy for Linux brings it to GNOME, written from scratch as a GNOME Shell extension. If you have a Mac, go get the original.

## What it does

- **Snow settles on windows.** Each window collects its own little drift along its top edge. It moves, minimizes and switches workspaces with the window, and shows up in the overview too.
- **Snow piles up along the bottom.** One continuous drift lies on top of a bottom dock (or along the bottom of the screen), behind your windows: a window that reaches the dock hides it, so a maximized terminal keeps its tmux status line in full view.
- **Clear it by hand or with a shovel.** By hand, drag the pointer sideways through a drift: it skims the snow above its tip into a heap ahead of it. Pick the shovel in the menu and it scrapes a wide path down to the title bar. Push the heap past the end of a window and it falls off in bits of every size: small ones ride the wind, big chunks burst where they land. Shake a window to knock its snow off; close it and its snow drops onto whatever is below.
- **Snowmen.** On the wallpaper, behind your windows, three snowmen stand in the drift along the dock and throw snowballs at each other, dodge, get hit and fall over. Their hill is part of the drift: the snow that falls their way piles up around them.
- **The snowflake in the top bar** turns the snow on or off and offers **Light**, **Steady** or **Flurry**, a **Wind** slider, **Clear by hand** or **Clear with a shovel**, the **Snowmen** switch and **Clear snow**.
- **Everything else is in one file**, `~/.config/snowy.conf`: how many flakes, how deep the drifts get, the frame rate, the pointer's reach. Save it and the snow restarts with the new values.

## In pictures

[![A GNOME desktop in front of snowy mountains, with snow on a text editor and a terminal, and a play button: watch the 15-second video](docs/video.jpg)](https://snowy-linux.vercel.app/demo.mp4)

*Fifteen seconds of snow: by hand, the pointer pushes the editor's snow off its title bar, and it falls in clumps onto the snowmen's hill; then the shovel, picked in the menu, scrapes the terminal clean. [Play the video](https://snowy-linux.vercel.app/demo.mp4), or see it on [the website](https://snowy-linux.vercel.app), where you can clear snow right on the page.*

<a href="https://snowy-linux.vercel.app/reel.mp4"><img src="docs/reel-play.jpg" align="right" width="240" alt="A phone filming a GNOME desktop in front of snowy mountains, with the caption: It's snowing on my Linux desktop, and a play button: watch the 14-second reel"></a>

*The same snow on a real screen, filmed with a phone: drag a window and its snow falls off, the snowmen fight on the dock, and the snowflake menu picks the storm, the wind, and the hand or the shovel. [Play the reel](https://snowy-linux.vercel.app/reel.mp4) (14 seconds, no sound).*

<br clear="right">

![The pointer, by hand, pushing the top of the snow on a text editor's title bar into a heap ahead of it, leaving a thin layer behind](docs/titlebar.png)

*By hand: the pointer skims the snow above its tip into a heap and leaves a thin layer behind. The shovel takes it all, over a wider path.*

![The bottom of the screen: three snowmen standing in the drift along the dock, which passes behind a terminal whose tmux status line stays visible](docs/bottom.png)

*The snowmen stand in the drift along the dock. The drift lies behind your windows: a terminal that reaches the dock keeps its tmux status line in full view.*

![Close-up of the three snowmen standing in the drift, throwing snowballs](docs/snowmen.gif)

*Three snowmen, one feud, knee-deep in snow.*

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

The install touches only the extension's own folder, with no `sudo`, no system files and no GSettings schema. Its one other file is `~/.config/snowy.conf`, which the extension creates on its first start.

To update, pull and run `./install.sh` again, then log out and back in. To remove it, and its settings file:

```sh
gnome-extensions uninstall snowy@logorrheique.github.com
rm ~/.config/snowy.conf
```

## Settings

<img src="docs/menu.png" align="right" width="300" alt="The snowflake menu in the top bar: Let it snow, Light, Steady, Flurry, a Wind slider, Clear by hand, Clear with a shovel, the Snowmen switch and Clear snow">

The snowflake in the top bar holds the everyday switches: snow on or off, how hard it snows, the wind, hand or shovel, the snowmen, and a button to clear every drift.

For everything else, open `~/.config/snowy.conf` in any text editor. Each setting is explained in the file:

```ini
[snowy]
intensity=flurry
# -1 (blowing left) to 1 (blowing right)
wind=-0.5
# deepest snow along the bottom, in px
bottom=12
# what the pointer clears snow with: hand or shovel
tool=shovel
snowmen=false
```

A missing setting, or one that is not valid, falls back to its default, and numbers are kept within safe bounds. Delete the file to start over from the defaults.

<br clear="right">

## Wallpaper

<img src="docs/wallpaper.jpg" align="right" width="320" alt="Snowy mountains under a starry night sky, above a sea of clouds and a dark pine forest">

The snowy mountains from the website, ready for your desktop: a dark sky where every flake shows, and a pine forest for the snowmen to stand in front of. [Download it](https://snowy-linux.vercel.app/snowy-night-mountains.png) (PNG, 1672 × 941), then in GNOME open **Settings**, **Appearance**, **Add Picture**.

<br clear="right">

## How it works

- `extension.js`: the top-bar menu, the falling flakes and the drifts. Each window's drift is a child of the window's own actor, so it stacks, moves and animates with it at no extra cost.
- `snowmath.js`: the drift profiles, with no GNOME imports. The website runs a copy of it, `docs/snowmath.js`, so its snow behaves the same. Run `gjs -m tests/snowmath.test.js` to check it, and that the copy matches.
- `config.js` and `snowy.conf`: the settings file, its defaults and its bounds. Run `gjs -m tests/config.test.js` to check it.
- `snowmen.js`: the snowmen. Each one is drawn once per pose with cairo and moves only through actor transforms. Their hill is drawn by the bottom drift, as a bump under its snow.
- `docs/`: the website at [snowy-linux.vercel.app](https://snowy-linux.vercel.app), with its video, images and wallpaper. Vercel publishes it on every push to `dev`.

Known limits: sizes ignore HiDPI scaling, the snowmen and the bottom drift appear only on the primary monitor, and drifts restart after the screen is locked.

## Credits

Snowy for Linux would not exist without [Snowy for Mac](https://github.com/soloiaros/snowy-mac) by Yaroslav Solovev ([soloiaros](https://github.com/soloiaros)): the idea and the name come from his app. Thank you!

This is an independent port, not affiliated with the original, and it shares no code with it.

[MIT License](LICENSE)
