// Snowy for GNOME: snow falls over the desktop, settles on window tops and on the
// desktop floor, can be shovelled with the pointer, and a few snowmen play on the desktop.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import Cairo from 'cairo';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import * as Config from './config.js';
import {COL, deposit, heightAt, outline, resample, settle, shovel} from './snowmath.js';
import {Snowmen, hill} from './snowmen.js';

// Every tunable lives in ~/.config/snowy.conf (see snowy.conf for what each one does).
const TYPES = new Set([Meta.WindowType.NORMAL, Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG, Meta.WindowType.UTILITY]);
// shortcut: sizes are logical px and ignore HiDPI scale factors; multiply by
// St.ThemeContext scale_factor if someone reports tiny snow on a 2x screen.

class Pile {
    constructor(maxH, radius = 0) {
        this.maxH = maxH;
        this.radius = radius;   // corner radius of what it rests on: the snow drapes over it
        this.cap = maxH * 2;    // a heap shovelled by the pointer may stand this deep
        this.base = this.cap + 2;   // the flat line the snow rests on
        this.cols = new Float32Array(1);
        this.dirty = false;
        this.spill = [0, 0];
        this.ground = null;
        this.actor = new St.DrawingArea({height: this.base + radius + 4});
        this.actor.connect('repaint', a => this._paint(a));
    }

    // A fixed bump per column under the snow, like the snowmen's hill: drawn as snow, and
    // snow lands on it, but it is never shovelled away. Set it after setWidth.
    setGround(g) {
        this.ground = g;
        this.base = this.cap + (g ? Math.max(...g) : 0) + 2;
        this.actor.height = this.base + this.radius + 4;
        this.dirty = true;
    }

    // What the snow rests on, x px from the left: 0 but on the ground bump.
    floorAt(x) {
        return this.ground ? heightAt(this.ground, x) : 0;
    }

    setWidth(w) {
        const n = Math.max(1, Math.ceil(w / COL));
        if (n !== this.cols.length) {
            this.cols = resample(this.cols, n);
            this.dirty = true;
        }
        if (this.actor.width !== w) {
            this.actor.width = w;
            this.dirty = true;
        }
    }

    dust(h) {
        for (let i = 0; i < this.cols.length; i++)
            deposit(this.cols, i, h * (0.6 + Math.random() * 0.4), this.maxH);
        this.dirty = true;
    }

    add(x, h) {
        deposit(this.cols, Math.floor(x / COL), h, this.maxH);
        this.dirty = true;
    }

    // Settles, then repaints if anything changed since last time.
    flush() {
        if (!this.dirty)
            return;
        const [l, r] = settle(this.cols, this.maxH, this.cap);
        // on a ground bump the snow only fills in around it, so the snowmen stay above it
        for (let i = 0; this.ground && i < this.cols.length; i++) {
            if (this.ground[i] > 0)
                this.cols[i] = Math.min(this.cols[i], Math.max(4, this.maxH - this.ground[i]));
        }
        this.spill[0] += l;
        this.spill[1] += r;
        this.dirty = false;
        this.actor.queue_repaint();
    }

    // Along the top of the snow, then back along its base unless open. A shadow pass
    // (dy > 0) is shifted down by at most a third of the snow's depth, so it fades out
    // where the pile thins.
    _trace(cr, pts, dy, open = false) {
        const d = k => Math.min(dy, (pts[k + 2] - pts[k + 1]) / 3);
        for (let k = 0; k < pts.length; k += 3)
            cr.lineTo(pts[k], this.base + pts[k + 1] + d(k));
        if (open)
            return;
        for (let k = pts.length - 3; k >= 0; k -= 3)
            cr.lineTo(pts[k], this.base + pts[k + 2] + d(k));
        cr.closePath();
    }

    _paint(area) {
        const cr = area.get_context();
        const [w] = area.get_surface_size();
        const cols = this.ground ? this.cols.map((h, i) => h + (this.ground[i] ?? 0)) : this.cols;
        if (cols.some(h => h > 0.2)) {
            const pts = outline(cols, w, this.maxH, this.radius, this.base - 2);
            // a soft contact shadow so the snow reads on light headerbars too
            for (const [dy, a] of [[2.5, 0.08], [1.2, 0.16]]) {
                this._trace(cr, pts, dy);
                cr.setSourceRGBA(0.1, 0.16, 0.32, a);
                cr.fill();
            }
            this._trace(cr, pts, 0);
            const g = new Cairo.LinearGradient(0, this.base - this.maxH, 0, this.base);
            g.addColorStopRGB(0, 1, 1, 1);
            g.addColorStopRGB(1, 0.84, 0.89, 0.96);
            cr.setSource(g);
            cr.fill();
            // a faint outline along the top so white snow still reads on a white headerbar
            this._trace(cr, pts, 0, true);
            cr.setSourceRGBA(0.45, 0.53, 0.7, 0.45);
            cr.setLineWidth(0.8);
            cr.stroke();
        }
        cr.$dispose();
    }
}

// Every flake and grain is drawn by this one actor: a single redraw per frame
// instead of one actor per flake keeps the shell's paint work small.
const SnowLayer = GObject.registerClass(class SnowLayer extends Clutter.Actor {
    vfunc_get_paint_volume(volume) {
        return volume.set_from_allocation(this);
    }

    vfunc_paint(paintContext) {
        const fb = paintContext.get_framebuffer();
        for (const list of this.lists) {
            for (const f of list) {
                if (!f.on)
                    continue;
                const h = f.size / 2;
                if (f.spin) {
                    fb.push_matrix();
                    fb.translate(f.x, f.y, 0);
                    fb.rotate(f.angle, 0, 0, 1);
                    fb.draw_textured_rectangle(f.pipe, -h, -h, h, h, 0, 0, 1, 1);
                    fb.pop_matrix();
                } else {
                    fb.draw_textured_rectangle(f.pipe, f.x - h, f.y - h, f.x + h, f.y + h, 0, 0, 1, 1);
                }
            }
        }
    }
});

const distToSegment = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const coverage = (d, halfWidth) => Math.max(0, Math.min(1, halfWidth + 0.5 - d));

// Rasterises a tiny white sprite with a faint blue-grey halo (so it still reads
// over white windows) into a mipmapped texture pipeline.
function sprite(ctx, size, shape, alpha) {
    const px = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const [white, halo] = shape(x + 0.5 - size / 2, y + 0.5 - size / 2, size / 2);
            const a = (white + halo * 0.35 * (1 - white)) * alpha;
            const i = (y * size + x) * 4;
            const v = (white + halo * 0.35 * (1 - white) * 0.3) * alpha;  // premultiplied
            px[i] = px[i + 1] = Math.round(255 * v);
            px[i + 2] = Math.round(255 * Math.min(a, v + 0.04 * halo * alpha));
            px[i + 3] = Math.round(255 * a);
        }
    }
    const img = St.ImageContent.new_with_preferred_size(size, size);
    img.set_data(ctx, px, Cogl.PixelFormat.RGBA_8888_PRE, size, size, size * 4);
    const pipe = Cogl.Pipeline.new(ctx);
    pipe.set_layer_texture(0, img.get_texture());
    pipe.set_layer_filters(0, Cogl.PipelineFilter.LINEAR_MIPMAP_LINEAR, Cogl.PipelineFilter.LINEAR);
    return pipe;
}

const DOT = (x, y, r) => {
    const d = Math.hypot(x, y);
    return [coverage(d, r * 0.55), coverage(d, r * 0.9)];
};

const ARMS = [];
for (let k = 0; k < 6; k++) {
    const t = k * Math.PI / 3, ux = Math.sin(t), uy = -Math.cos(t);
    ARMS.push([0, 0, ux, uy]);
    for (const side of [-1, 1]) {
        const b = t + side * 0.6;
        ARMS.push([ux * 0.55, uy * 0.55, ux * 0.55 + Math.sin(b) * 0.32, uy * 0.55 - Math.cos(b) * 0.32]);
    }
}
const CRYSTAL = (x, y, r) => {
    const R = r - 3;
    let d = Infinity;
    for (const [ax, ay, bx, by] of ARMS)
        d = Math.min(d, distToSegment(x, y, ax * R, ay * R, bx * R, by * R));
    return [coverage(d, 1.1), coverage(d, 2.6)];
};

export default class SnowyExtension extends Extension {
    enable() {
        this._confPath = GLib.build_filenamev([GLib.get_user_config_dir(), 'snowy.conf']);
        const shipped = this.dir.get_child('snowy.conf'), conf = Gio.File.new_for_path(this._confPath);
        if (!conf.query_exists(null))
            shipped.copy(conf, Gio.FileCopyFlags.NONE, null, null);
        this._defaults = Config.load(shipped.get_path());
        this._kf = Config.load(this._confPath);
        this._cfg = Config.parse(this._defaults, this._kf);
        this._sigs = [];
        this._piles = new Map();
        this._surf = [];
        this._t = 0;
        this._frame = 0;
        this._px = 0;

        // Flakes fly above windows but under the top bar and dock; nothing here takes input.
        const ctx = global.stage.context.get_backend().get_cogl_context();
        this._pipes = {far: sprite(ctx, 16, DOT, 0.75), near: sprite(ctx, 16, DOT, 1), crystal: sprite(ctx, 32, CRYSTAL, 1)};
        this._layer = new SnowLayer();
        Main.layoutManager.uiGroup.insert_child_above(this._layer, global.window_group);
        this._timeline = new Clutter.Timeline({actor: this._layer, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => {
            // every update costs the shell a repaint; ~30 fps is smooth for snow and halves that cost
            const now = GLib.get_monotonic_time() / 1e6;
            // +2 of slack so frame jitter does not drop every other frame at a matching rate
            if (!this._last || now - this._last > 1 / (this._cfg.fps + 2))
                this._tick(now);
        });
        // at logout the shell tears the stage down without calling disable()
        this._layer.connect('destroy', () => this._timeline?.stop());

        // The snowmen live on the wallpaper, behind every window.
        this._ground = Main.layoutManager._backgroundGroup;
        // One drift along the bottom of the work area, so on top of a bottom dock. It lies on the
        // wallpaper too: a window reaching the dock hides it instead of being covered by it.
        this._floor = new Pile(this._cfg.bottom);
        this._floor.dust(10);
        this._ground.add_child(this._floor.actor);
        this._floorSurf = {pile: this._floor, x: 0, y: 0, w: 0, h: 1e5, roof: false};
        this._roof = 0;

        this._loose = Array.from({length: this._cfg.loose}, () => ({
            on: false, loose: true, from: null, pipe: this._pipes.near, size: 6,
            x: 0, y: 0, vx: 0, vy: 0, mass: 0, depth: 0.3, sway: 0, freq: 0, phase: 0, spin: 0, angle: 0,
        }));

        this._buildIndicator();
        this._monitor = conf.monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._connect(this._monitor, 'changed', () => this._later('_reloadId', 300, () => this._reload()));
        this._connect(St.Settings.get(), 'notify::enable-animations', () => this._update());
        this._connect(global.display, 'in-fullscreen-changed', () => this._update());
        this._connect(global.display, 'workareas-changed', () => this._layoutGround());
        this._connect(Main.layoutManager, 'monitors-changed', () => this._layoutGround());
        this._connect(Main.overview, 'showing', () => this._update());
        this._connect(Main.overview, 'hidden', () => this._update());

        this._apply('intensity');
        this._apply('tool');
        this._apply('snowmen');
        this._apply('wind');
        this._layoutGround();
        this._update();
    }

    disable() {
        if (this._saveId) {
            GLib.source_remove(this._saveId);
            this._save();
        }
        if (this._reloadId)
            GLib.source_remove(this._reloadId);
        this._saveId = this._reloadId = 0;
        this._monitor.cancel();
        this._timeline.stop();
        for (const [obj, id] of this._sigs)
            obj.disconnect(id);
        for (const s of [...this._piles.values()])
            s.pile.actor.destroy();
        this._snowmen?.destroy();
        this._floor.actor.destroy();
        this._layer.destroy();
        this._indicator.destroy();
        this._timeline = this._layer = this._floor = this._snowmen = this._indicator = null;
        this._piles = this._flakes = this._loose = this._surf = this._sigs = this._pipes = null;
        this._monitor = this._kf = this._defaults = this._cfg = null;
    }

    _connect(obj, signal, fn) {
        this._sigs.push([obj, obj.connect(signal, fn)]);
    }

    // Runs fn once, ms after the last call for this slot.
    _later(slot, ms, fn) {
        if (this[slot])
            GLib.source_remove(this[slot]);
        this[slot] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this[slot] = 0;
            fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    // A change from the menu: applied now, written to the file once the pointer settles.
    _set(key, value) {
        this._cfg[key] = value;
        this._kf.set_value(Config.GROUP, key, String(value));
        this._later('_saveId', 500, () => this._save());
        this._apply(key);
    }

    _save() {
        this._kf.save_to_file(this._confPath);
    }

    // The file changed on disk: start over with its values. Our own saves change nothing.
    _reload() {
        if (this._saveId)
            return;  // our pending save rewrites the file anyway
        this._kf = Config.load(this._confPath);
        const cfg = Config.parse(this._defaults, this._kf);
        if (Object.keys(cfg).some(k => cfg[k] !== this._cfg[k])) {
            this.disable();
            this.enable();
        }
    }

    _buildIndicator() {
        const c = this._cfg;
        this._indicator = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._indicator.add_child(new St.Icon({icon_name: 'weather-snow-symbolic', style_class: 'system-status-icon'}));
        const menu = this._indicator.menu;

        this._snowItem = new PopupMenu.PopupSwitchMenuItem('Let it snow', c.snowing);
        this._snowItem.connect('toggled', (_i, on) => this._set('snowing', on));
        menu.addMenuItem(this._snowItem);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // one checked item per group, written to the key's setting
        this._radios = {};
        const radio = (key, choices) => {
            this._radios[key] = {};
            for (const [value, label] of choices) {
                const item = new PopupMenu.PopupMenuItem(label);
                item.connect('activate', () => this._set(key, value));
                menu.addMenuItem(item);
                this._radios[key][value] = item;
            }
        };
        radio('intensity', [['light', 'Light'], ['steady', 'Steady'], ['flurry', 'Flurry']]);

        const wind = new PopupMenu.PopupBaseMenuItem({activate: false});
        wind.add_child(new St.Label({text: 'Wind', y_align: Clutter.ActorAlign.CENTER}));
        this._wind = new Slider.Slider((c.wind + 1) / 2);
        this._wind.x_expand = true;
        this._wind.accessible_name = 'Wind';
        this._wind.connect('notify::value', () => this._set('wind', Math.round(this._wind.value * 200 - 100) / 100));
        wind.add_child(this._wind);
        menu.addMenuItem(wind);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        radio('tool', [['hand', 'Clear by hand'], ['shovel', 'Clear with a shovel']]);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._menItem = new PopupMenu.PopupSwitchMenuItem('Snowmen', c.snowmen);
        this._menItem.connect('toggled', (_i, on) => this._set('snowmen', on));
        menu.addMenuItem(this._menItem);
        menu.addAction('Clear snow', () => {
            for (const p of [this._floor, ...[...this._piles.values()].map(v => v.pile)]) {
                p.cols.fill(0);
                p.dirty = true;
                p.flush();
            }
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    _apply(key) {
        const c = this._cfg;
        for (const [v, item] of Object.entries(this._radios[key] ?? {}))
            item.setOrnament(v === c[key] ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
        if (key === 'intensity') {
            this._makeFlakes(c[c.intensity]);
        } else if (key === 'snowmen') {
            this._menItem.setToggleState(c.snowmen);
            this._snowmen?.destroy();
            this._snowmen = c.snowmen ? new Snowmen(this._ground) : null;
            this._layoutGround();
        } else if (key === 'snowing') {
            this._snowItem.setToggleState(c.snowing);
            this._update();
        } else if (key === 'wind') {
            // the slider stores whole hundredths: leave it alone unless the value really moved
            if (Math.abs(this._wind.value - (c.wind + 1) / 2) > 0.01)
                this._wind.value = (c.wind + 1) / 2;
        }
    }

    _makeFlakes(count) {
        const [W, H] = [global.stage.width, global.stage.height];
        this._flakes = Array.from({length: count}, () => {
            const near = Math.random() < 0.3;
            const big = near && Math.random() < 0.35;
            return {
                on: true, loose: false, angle: Math.random() * 60,
                pipe: big ? this._pipes.crystal : near ? this._pipes.near : this._pipes.far,
                // quad size; a dot's visible core is about half of it
                size: big ? 16 + Math.random() * 8 : near ? 7 + Math.random() * 4 : 4 + Math.random() * 2,
                x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0,
                speed: near ? 55 + Math.random() * 35 : 25 + Math.random() * 20,
                depth: near ? 1 : 0.55,
                sway: 8 + Math.random() * 22, freq: 0.6 + Math.random(), phase: Math.random() * 6.3,
                spin: big ? (Math.random() - 0.5) * 70 : 0,
                mass: big ? 4 : near ? 3 : 1.5,
                stick: near ? 0.35 : 0.6,
            };
        });
        this._layer.lists = [this._flakes, this._loose];
    }

    _layoutGround() {
        const wa = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        if (!wa || !this._floor)
            return;
        const bottom = wa.y + wa.height;
        this._roof = wa.y;
        this._layer.set_size(global.stage.width, global.stage.height);
        Object.assign(this._floorSurf, {x: wa.x, y: bottom, w: wa.width});
        this._floor.setWidth(wa.width);
        // the snowmen's hill is part of the drift, so the snow that falls there buries their feet
        const menX = 24;
        this._floor.setGround(this._snowmen
            ? Float32Array.from(this._floor.cols, (_, i) => hill((i + 0.5) * COL - menX)) : null);
        this._floor.actor.set_position(wa.x, bottom - this._floor.base);
        // a monitor change rebuilds the wallpaper actors on top of ours; the drift stays in front
        if (this._snowmen) {
            this._snowmen.place(wa.x + menX, bottom);
            this._ground.set_child_above_sibling(this._snowmen.actor, null);
        }
        this._ground.set_child_above_sibling(this._floor.actor, null);
    }

    _update() {
        const shown = !Main.overview.visible && !Main.layoutManager.primaryMonitor?.inFullscreen;
        const run = shown && this._cfg.snowing && St.Settings.get().enable_animations;
        this._floor.actor.visible = shown;
        this._layer.visible = run;
        if (run && !this._timeline.is_playing()) {
            this._last = null;
            this._timeline.start();
        } else if (!run && this._timeline.is_playing()) {
            this._timeline.stop();
        }
    }

    // The pile on window w rides along as a child of its actor, so it moves,
    // stacks, minimizes and animates with the window for free.
    _attach(w, actor) {
        const pile = new Pile(this._cfg.window, this._cfg.corner);
        pile.dust(7);
        const s = {pile, x: 0, y: 0, w: 0, h: 0, lx: null, ly: null};
        actor.add_child(pile.actor);
        const sync = () => {
            const r = w.get_frame_rect(), b = w.get_buffer_rect();
            pile.setWidth(r.width);
            pile.actor.set_position(r.x - b.x, r.y - b.y - pile.base + 1);
        };
        sync();
        // Follow the actor's allocation (it reflects the client's real buffer), but move the
        // pile just before the next frame: moving a child during layout upsets Clutter.
        const laters = global.compositor.get_laters();
        let queued = 0;
        const later = () => {
            queued ||= laters.add(Meta.LaterType.BEFORE_REDRAW, () => {
                queued = 0;
                sync();
                return GLib.SOURCE_REMOVE;
            });
        };
        const aid = actor.connect('notify::allocation', later);
        const wid = w.connect('unmanaging', () => this._knock(s, 1));
        pile.actor.connect('destroy', () => {
            if (queued)
                laters.remove(queued);
            actor.disconnect(aid);
            w.disconnect(wid);
            this._piles?.delete(w);
        });
        this._piles.set(w, s);
        return s;
    }

    // Snapshot of every surface snow can land on, topmost first, floor last.
    _scan(dt) {
        const out = this._surf;
        out.length = 0;
        const ws = global.workspace_manager.get_active_workspace();
        const actors = global.get_window_actors();
        for (let i = actors.length - 1; i >= 0; i--) {
            const a = actors[i], w = a.meta_window;
            if (!a.visible || w.minimized || !TYPES.has(w.get_window_type()) || !w.located_on_workspace(ws))
                continue;
            const r = w.get_frame_rect();
            const s = this._piles.get(w) ?? this._attach(w, a);
            if (s.lx !== null && dt > 0 && Math.hypot(r.x - s.lx, r.y - s.ly) / dt > this._cfg.shake)
                this._knock(s, 0.15);
            s.roof = r.y <= this._roof + 2;
            s.lx = s.x = r.x;
            s.ly = s.y = r.y;
            s.w = r.width;
            s.h = r.height;
            out.push(s);
        }
        out.push(this._floorSurf);
        return out;
    }

    _hit(surf, x, y0, y1, from) {
        for (const s of surf) {
            if (s === from || x < s.x || x >= s.x + s.w)
                continue;
            const top = s.y - s.pile.floorAt(x - s.x) - heightAt(s.pile.cols, x - s.x);
            if (y1 < top)
                continue;
            if (y1 > s.y + s.h)
                continue;
            // crossing the snow line lands; inside a window's outline the flake is in front of it
            return y0 <= top + 1 && !s.roof ? s : null;
        }
        return null;
    }

    // A grain never lands back on the pile it came from: swept snow falls off.
    _spawn(x, y, vx, vy, mass, from) {
        const f = this._loose.find(l => !l.on);
        if (!f)
            return false;
        const size = Math.min(26, 4 + 3.5 * Math.sqrt(mass));
        // small bits ride the wind, big chunks drop through it
        Object.assign(f, {on: true, x, y, vx, vy, mass, from, size, depth: Math.min(1, 6 / size)});
        return true;
    }

    // Snow falling off the end of a pile comes down in bits of every size: mostly small
    // ones, now and then a big chunk.
    _clumps(x, y, mass, dir, from) {
        for (let m = mass; m > 0.3;) {
            const k = Math.min(m, 0.6 + 20 * Math.random() ** 3);
            this._spawn(x - dir * Math.random() * 14, y - Math.random() * 8,
                dir * (20 + Math.random() * 90), -10 - Math.random() * 80, k, from);
            m -= k;
        }
    }

    // Turns a share of a pile into falling clumps (shaken or closed), each gathered from a
    // few neighbouring columns.
    _knock(s, frac) {
        const c = s.pile.cols;
        let m = 0, i0 = 0;
        for (let i = 0; i < c.length; i++) {
            const h = c[i] * frac;
            if (h >= 0.3) {
                c[i] -= h;
                m += h;
            }
            if (m > 0 && (m >= 10 || i - i0 >= 5 || i === c.length - 1)) {
                // with every grain already in flight, the snow still goes, unseen
                this._spawn(s.x + (i0 + i + 1) / 2 * COL, s.y - c[i] - 3,
                    (Math.random() - 0.5) * 70, -40 - Math.random() * 60, m, s);
                m = 0;
            }
            if (m === 0)
                i0 = i + 1;
        }
        s.pile.dirty = true;
    }

    // The pointer clears snow by hand or with a shovel. Moved sideways through a drift from
    // ox to px, it pushes the snow within its reach into a heap ahead of it, and what goes
    // past the end falls off. The hand leaves the snow below its tip, the shovel scrapes it all.
    _shovel(surf, ox, px, py) {
        if (px === ox)
            return;
        const big = this._cfg.tool === 'shovel', reach = this._cfg[this._cfg.tool];
        for (const s of surf) {
            if (px < s.x || px >= s.x + s.w)
                continue;
            const p = s.pile, y = s.y - p.floorAt(px - s.x);  // what the snow rests on, under the pointer
            if (py < y - heightAt(p.cols, px - s.x) - (big ? 20 : 8))
                continue;
            if (py <= y + 5 && !s.roof) {
                const a = Math.floor((Math.min(ox, px) - reach - s.x) / COL);
                const b = Math.floor((Math.max(ox, px) + reach - s.x) / COL);
                const dir = Math.sign(px - ox);
                const off = shovel(p.cols, a, b, dir, big ? 0 : Math.max(0, y - py), p.maxH, p.cap);
                p.dirty = true;
                p.spill[dir > 0 ? 1 : 0] += off;  // falls off in the next clumps
            }
            return;
        }
    }

    _tick(now) {
        const dt = this._last ? Math.min(0.1, now - this._last) : 0;
        this._last = now;
        this._t += dt;
        const W = global.stage.width, H = global.stage.height;
        const surf = this._scan(dt);

        const [px, py] = global.get_pointer();
        if (dt > 0)  // not on the first frame, when _px is stale
            this._shovel(surf, this._px, px, py);
        this._px = px;

        // gentle gusts around the chosen wind
        const wind = (this._cfg.wind + 0.25 * Math.sin(this._t * 0.13) * Math.sin(this._t * 0.37 + 1)) * 70;
        for (const f of this._flakes)
            this._move(f, dt, wind, surf, px, py, W, H);
        for (const f of this._loose) {
            if (f.on)
                this._move(f, dt, wind, surf, px, py, W, H);
        }

        if (++this._frame % 3 === 0) {
            for (const s of surf) {
                s.pile.flush();
                for (const side of [0, 1]) {
                    // gathered until there is enough for a clump
                    if (s.pile.spill[side] < 6)
                        continue;
                    const pos = side ? s.x + s.w - 2 : s.x + 2;
                    if (s !== this._floorSurf)
                        this._clumps(pos, s.y - 4, s.pile.spill[side], side ? 1 : -1, s);
                    s.pile.spill[side] = 0;
                }
            }
        }
        this._snowmen?.tick(dt);
        this._layer.queue_redraw();
    }

    _move(f, dt, wind, surf, px, py, W, H) {
        const y0 = f.y;
        const dx = f.x - px, dy = f.y - py, d2 = dx * dx + dy * dy, R = this._cfg.pointer;
        if (d2 < R * R && d2 > 1) {
            const d = Math.sqrt(d2), k = (1 - d / R) * 1500 * dt / d;
            f.vx += dx * k;
            f.vy += dy * k;
        }
        // air drag: a loose bit falls no faster than about 20 times its size per second
        const drag = f.loose ? 30 / f.size : 2.5;
        f.vx -= f.vx * drag * dt;
        if (f.loose)
            f.vy += (600 - f.vy * drag) * dt;
        else
            f.vy -= f.vy * 3 * dt;
        f.x += (wind * f.depth + Math.sin(this._t * f.freq + f.phase) * f.sway + f.vx) * dt;
        f.y += (f.loose ? f.vy : f.speed + f.vy) * dt;

        let s = f.y > y0 ? this._hit(surf, f.x, y0, f.y, f.from) : null;
        if (s && !f.loose && Math.random() > f.stick)
            s = null;
        if (s && f.loose && f.mass > 3) {
            // a big chunk bursts on impact: most of it stays, a few bits splash out
            const bits = 2 + Math.floor(Math.random() * 3), top = s.y - s.pile.floorAt(f.x - s.x) - heightAt(s.pile.cols, f.x - s.x);
            s.pile.add(f.x - s.x, f.mass * 0.6);
            for (let i = 0; i < bits; i++)
                this._spawn(f.x, top - 2, (Math.random() - 0.5) * 160, -60 - Math.random() * 90, f.mass * 0.4 / bits, null);
        } else if (s) {
            s.pile.add(f.x - s.x, f.mass);
        }
        if (s || f.y > H + 10 || (f.loose && (f.x < -10 || f.x > W + 10))) {
            if (f.loose) {
                f.on = false;
                return;
            }
            f.x = Math.random() * W;
            f.y = -10 - Math.random() * 40;
            f.vx = f.vy = 0;
        }
        if (f.x < -20)
            f.x += W + 40;
        else if (f.x > W + 20)
            f.x -= W + 40;
        f.angle += f.spin * dt;
    }
}
