// Snowy for GNOME: snow falls over the desktop, settles on window tops and on the
// desktop floor, can be swept with the pointer, and a few snowmen play on the desktop.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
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

import {COL, deposit, heightAt, resample, settle} from './snowmath.js';
import {Snowmen} from './snowmen.js';

const FLAKES = {light: 45, steady: 100, flurry: 200};
const CAP_MAX = 16;     // px of snow a window top can hold
const FLOOR_MAX = 26;   // px of snow along the bottom of the desktop
const LOOSE_MAX = 80;   // swept or shaken-off grains in flight at once
const SHAKE = 2400;     // px/s: moving a window faster than this knocks snow off
const PUSH_R = 80;      // px: flakes swirl away from the pointer within this radius
const TYPES = new Set([Meta.WindowType.NORMAL, Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG, Meta.WindowType.UTILITY]);
// shortcut: sizes are logical px and ignore HiDPI scale factors; multiply by
// St.ThemeContext scale_factor if someone reports tiny snow on a 2x screen.

class Pile {
    constructor(maxH) {
        this.maxH = maxH;
        this.base = maxH + 2;   // the line the snow rests on, 4 px above the actor bottom
        this.cols = new Float32Array(1);
        this.dirty = false;
        this.spill = [0, 0];
        this.actor = new St.DrawingArea({height: maxH + 6});
        this.actor.connect('repaint', a => this._paint(a));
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
        const [l, r] = settle(this.cols, this.maxH);
        this.spill[0] += l;
        this.spill[1] += r;
        this.dirty = false;
        this.actor.queue_repaint();
    }

    _trace(cr, w, base, closed = true) {
        const c = this.cols, n = c.length;
        let cx = 0, cy = base - c[0];
        if (closed)
            cr.moveTo(0, base);
        cr.lineTo(cx, cy);
        for (let i = 1; i < n; i++) {
            // quadratic smoothing through column midpoints, written as cubic curves
            const qx = (i - 0.5) * COL, qy = base - c[i - 1];
            const ex = i * COL, ey = base - (c[i - 1] + c[i]) / 2;
            cr.curveTo(cx + (qx - cx) * 2 / 3, cy + (qy - cy) * 2 / 3,
                ex + (qx - ex) * 2 / 3, ey + (qy - ey) * 2 / 3, ex, ey);
            cx = ex;
            cy = ey;
        }
        cr.lineTo(w, base - c[n - 1]);
        if (!closed)
            return;
        cr.lineTo(w, base);
        cr.closePath();
    }

    _paint(area) {
        const cr = area.get_context();
        const [w] = area.get_surface_size();
        if (this.cols.some(h => h > 0.2)) {
            // a soft contact shadow so the snow reads on light headerbars too
            for (const [dy, a] of [[2.5, 0.08], [1.2, 0.16]]) {
                this._trace(cr, w, this.base + dy);
                cr.setSourceRGBA(0.1, 0.16, 0.32, a);
                cr.fill();
            }
            this._trace(cr, w, this.base);
            const g = new Cairo.LinearGradient(0, this.base - this.maxH, 0, this.base);
            g.addColorStopRGB(0, 1, 1, 1);
            g.addColorStopRGB(1, 0.84, 0.89, 0.96);
            cr.setSource(g);
            cr.fill();
            // a faint outline along the top so white snow still reads on a white headerbar
            this._trace(cr, w, this.base, false);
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
        this._settings = this.getSettings();
        this._sigs = [];
        this._piles = new Map();
        this._surf = [];
        this._t = 0;
        this._frame = 0;
        this._px = this._py = 0;

        // Flakes fly above windows but under the top bar and dock; nothing here takes input.
        const ctx = global.stage.context.get_backend().get_cogl_context();
        this._pipes = {far: sprite(ctx, 16, DOT, 0.75), near: sprite(ctx, 16, DOT, 1), crystal: sprite(ctx, 32, CRYSTAL, 1)};
        this._layer = new SnowLayer();
        Main.layoutManager.uiGroup.insert_child_above(this._layer, global.window_group);
        this._timeline = new Clutter.Timeline({actor: this._layer, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => {
            // every update costs the shell a repaint; ~30 fps is smooth for snow and halves that cost
            const now = GLib.get_monotonic_time() / 1e6;
            if (!this._last || now - this._last > 1 / 32)
                this._tick(now);
        });
        // at logout the shell tears the stage down without calling disable()
        this._layer.connect('destroy', () => this._timeline?.stop());

        // The floor drift and the snowmen live on the wallpaper, behind every window.
        this._ground = Main.layoutManager._backgroundGroup;
        this._floor = new Pile(FLOOR_MAX);
        this._floor.dust(10);
        this._ground.add_child(this._floor.actor);
        this._floorSurf = {pile: this._floor, x: 0, y: 0, w: 0, h: 1e5, roof: false};
        this._roof = 0;

        this._loose = Array.from({length: LOOSE_MAX}, () => ({
            on: false, loose: true, pipe: this._pipes.near, size: 6,
            x: 0, y: 0, vx: 0, vy: 0, mass: 0, depth: 0.3, sway: 0, freq: 0, phase: 0, spin: 0, angle: 0,
        }));

        this._buildIndicator();
        this._connect(this._settings, 'changed', (_s, key) => this._apply(key));
        this._connect(St.Settings.get(), 'notify::enable-animations', () => this._update());
        this._connect(global.display, 'in-fullscreen-changed', () => this._update());
        this._connect(global.display, 'workareas-changed', () => this._layoutGround());
        this._connect(Main.layoutManager, 'monitors-changed', () => this._layoutGround());
        this._connect(Main.overview, 'showing', () => this._update());
        this._connect(Main.overview, 'hidden', () => this._update());

        this._apply('intensity');
        this._apply('snowmen');
        this._apply('wind');
        this._layoutGround();
        this._update();
    }

    disable() {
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
        this._piles = this._flakes = this._loose = this._surf = this._sigs = this._settings = this._pipes = null;
    }

    _connect(obj, signal, fn) {
        this._sigs.push([obj, obj.connect(signal, fn)]);
    }

    _buildIndicator() {
        const s = this._settings;
        this._indicator = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._indicator.add_child(new St.Icon({icon_name: 'weather-snow-symbolic', style_class: 'system-status-icon'}));
        const menu = this._indicator.menu;

        this._snowItem = new PopupMenu.PopupSwitchMenuItem('Let it snow', s.get_boolean('snowing'));
        this._snowItem.connect('toggled', (_i, on) => s.set_boolean('snowing', on));
        menu.addMenuItem(this._snowItem);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._levels = {};
        for (const [key, label] of [['light', 'Light'], ['steady', 'Steady'], ['flurry', 'Flurry']]) {
            const item = new PopupMenu.PopupMenuItem(label);
            item.connect('activate', () => s.set_string('intensity', key));
            menu.addMenuItem(item);
            this._levels[key] = item;
        }

        const wind = new PopupMenu.PopupBaseMenuItem({activate: false});
        wind.add_child(new St.Label({text: 'Wind', y_align: Clutter.ActorAlign.CENTER}));
        this._wind = new Slider.Slider((s.get_double('wind') + 1) / 2);
        this._wind.x_expand = true;
        this._wind.accessible_name = 'Wind';
        this._wind.connect('notify::value', () => s.set_double('wind', this._wind.value * 2 - 1));
        wind.add_child(this._wind);
        menu.addMenuItem(wind);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._menItem = new PopupMenu.PopupSwitchMenuItem('Snowmen', s.get_boolean('snowmen'));
        this._menItem.connect('toggled', (_i, on) => s.set_boolean('snowmen', on));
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
        const s = this._settings;
        if (key === 'intensity') {
            const level = s.get_string('intensity');
            for (const [k, item] of Object.entries(this._levels))
                item.setOrnament(k === level ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            this._makeFlakes(FLAKES[level] ?? FLAKES.light);
        } else if (key === 'snowmen') {
            this._menItem.setToggleState(s.get_boolean('snowmen'));
            this._snowmen?.destroy();
            this._snowmen = s.get_boolean('snowmen') ? new Snowmen(this._ground) : null;
            this._layoutGround();
        } else if (key === 'snowing') {
            this._snowItem.setToggleState(s.get_boolean('snowing'));
            this._update();
        } else if (key === 'wind') {
            this._windValue = s.get_double('wind');
            if (Math.abs(this._wind.value - (s.get_double('wind') + 1) / 2) > 1e-3)
                this._wind.value = (s.get_double('wind') + 1) / 2;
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
        this._floor.actor.set_position(wa.x, bottom - this._floor.base);
        // a monitor change rebuilds the wallpaper actors on top of ours
        this._ground.set_child_above_sibling(this._floor.actor, null);
        if (this._snowmen) {
            this._snowmen.place(wa.x + 24, bottom);
            this._ground.set_child_above_sibling(this._snowmen.actor, null);
        }
    }

    _update() {
        const run = this._settings.get_boolean('snowing') && St.Settings.get().enable_animations &&
            !Main.overview.visible && !Main.layoutManager.primaryMonitor?.inFullscreen;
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
        const pile = new Pile(CAP_MAX);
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
            if (s.lx !== null && dt > 0 && Math.hypot(r.x - s.lx, r.y - s.ly) / dt > SHAKE)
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

    _hit(surf, x, y0, y1) {
        for (const s of surf) {
            if (x < s.x || x >= s.x + s.w)
                continue;
            const top = s.y - heightAt(s.pile.cols, x - s.x);
            if (y1 < top)
                continue;
            if (y1 > s.y + s.h)
                continue;
            // crossing the snow line lands; inside a window's outline the flake is in front of it
            return y0 <= top + 1 && !s.roof ? s : null;
        }
        return null;
    }

    _spawn(x, y, vx, vy, mass) {
        const f = this._loose.find(l => !l.on);
        if (!f)
            return false;
        Object.assign(f, {on: true, x, y, vx, vy, mass});
        return true;
    }

    // Turns a share of a pile into falling grains (shaken, closed or swept).
    _knock(s, frac, from = 0, to = Infinity, vx = 0) {
        const c = s.pile.cols;
        for (let i = Math.max(0, from); i < Math.min(c.length, to); i++) {
            const h = c[i] * frac;
            if (h < 0.3)
                continue;
            if (!this._spawn(s.x + (i + 0.5) * COL, s.y - c[i] + h - 3,
                vx + (Math.random() - 0.5) * 70, -40 - Math.random() * (vx ? 140 : 60), h))
                break;
            c[i] -= h;
        }
        s.pile.dirty = true;
    }

    _sweep(surf, px, py, vx, vy) {
        if (Math.abs(vx) + Math.abs(vy) < 60)
            return;
        for (const s of surf) {
            if (px < s.x || px >= s.x + s.w)
                continue;
            if (py < s.y - heightAt(s.pile.cols, px - s.x) - 8)
                continue;
            if (py <= s.y + 5 && !s.roof) {
                const i = Math.floor((px - s.x) / COL);
                this._knock(s, 1, i - 2, i + 3, vx * 0.4);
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
        if (dt > 0)
            this._sweep(surf, px, py, (px - this._px) / dt, (py - this._py) / dt);
        this._px = px;
        this._py = py;

        // gentle gusts around the chosen wind
        const wind = (this._windValue + 0.25 * Math.sin(this._t * 0.13) * Math.sin(this._t * 0.37 + 1)) * 70;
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
                    if (s.pile.spill[side] < 1.5)
                        continue;
                    const pos = side ? s.x + s.w - 2 : s.x + 2;
                    if (s !== this._floorSurf)
                        this._spawn(pos, s.y - 4, side ? 30 : -30, -20, s.pile.spill[side]);
                    s.pile.spill[side] = 0;
                }
            }
        }
        this._snowmen?.tick(dt);
        this._layer.queue_redraw();
    }

    _move(f, dt, wind, surf, px, py, W, H) {
        const y0 = f.y;
        const dx = f.x - px, dy = f.y - py, d2 = dx * dx + dy * dy;
        if (d2 < PUSH_R * PUSH_R && d2 > 1) {
            const d = Math.sqrt(d2), k = (1 - d / PUSH_R) * 1500 * dt / d;
            f.vx += dx * k;
            f.vy += dy * k;
        }
        f.vx -= f.vx * 2.5 * dt;
        if (f.loose)
            f.vy += 600 * dt;
        else
            f.vy -= f.vy * 3 * dt;
        f.x += (wind * f.depth + Math.sin(this._t * f.freq + f.phase) * f.sway + f.vx) * dt;
        f.y += (f.loose ? f.vy : f.speed + f.vy) * dt;

        let s = f.y > y0 ? this._hit(surf, f.x, y0, f.y) : null;
        if (s && !f.loose && Math.random() > f.stick)
            s = null;
        if (s)
            s.pile.add(f.x - s.x, f.mass);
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
