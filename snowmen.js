// Three snowmen on a little hill, having a snowball fight.
// Each one is drawn once per pose with cairo; motion is only actor transforms.
import St from 'gi://St';
import Cairo from 'cairo';

const K = 1.4;              // design units -> px
const W = 260 * K, H = 120 * K;
const TAU = Math.PI * 2;

const LOOKS = {
    tall: {r: [12, 9, 7], w: 50, h: 74, hat: 'top', scarf: [0.86, 0.17, 0.22]},
    buddy: {r: [11.5, 8.5, 6.8], w: 48, h: 68, hat: 'beanie', scarf: [0.98, 0.74, 0.16], hatColor: [0.2, 0.45, 0.86]},
    kid: {r: [9, 7], w: 36, h: 50, hat: 'muffs', scarf: [0.2, 0.68, 0.45], hatColor: [0.93, 0.4, 0.58]},
};

// Arm angles in degrees (0 = forward, -90 = up), [front, back].
const ARMS = {
    idle: [-25, 205], blink: [-25, 205], windup: [-10, 235],
    throw: [-38, 160], cheer: [-70, 250], hit: [-60, 160],
};

const moundH = x => (4 + 14 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, x / W))), 0.8)) * K;
const ease = p => 1 - (1 - p) * (1 - p);

function ball(cr, x, y, r) {
    const g = new Cairo.RadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.05);
    g.addColorStopRGB(0, 1, 1, 1);
    g.addColorStopRGB(1, 0.78, 0.84, 0.94);
    cr.arc(x, y, r, 0, TAU);
    cr.setSource(g);
    cr.fillPreserve();
    cr.setSourceRGBA(0.35, 0.42, 0.6, 0.35);
    cr.setLineWidth(0.8);
    cr.stroke();
}

function arm(cr, x, y, deg, len) {
    const a = deg * Math.PI / 180, ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    cr.moveTo(x, y);
    cr.lineTo(ex, ey);
    for (const d of [-0.7, 0.7]) {
        const fx = ex - Math.cos(a) * 2.5, fy = ey - Math.sin(a) * 2.5;
        cr.moveTo(fx, fy);
        cr.lineTo(fx + Math.cos(a + d) * 3.2, fy + Math.sin(a + d) * 3.2);
    }
    return [ex, ey];
}

function drawSnowman(area, look, pose, dir) {
    const cr = area.get_context();
    const w = look.w, h = look.h;
    cr.scale(K, K);
    if (dir < 0) {
        cr.translate(w, 0);
        cr.scale(-1, 1);
    }
    const cx = w / 2, base = h - 3, ink = [0.13, 0.13, 0.18];

    cr.save();
    cr.translate(cx, base);
    cr.scale(1, 0.22);
    cr.arc(0, 0, look.r[0] + 3, 0, TAU);
    cr.restore();
    cr.setSourceRGBA(0.08, 0.1, 0.25, 0.25);
    cr.fill();

    const ys = [];
    look.r.forEach((r, i) => ys.push(i ? ys[i - 1] - look.r[i - 1] - r + 3.5 : base - r));
    look.r.forEach((r, i) => ball(cr, cx, ys[i], r));

    const n = look.r.length, hr = look.r[n - 1], hy = ys[n - 1], br = look.r[n - 2], by = ys[n - 2];

    // buttons
    cr.setSourceRGB(...ink);
    for (let k = 0; k < (n === 3 ? 3 : 2); k++)
        cr.arc(cx + br * 0.2, by - br * 0.35 + k * br * 0.42, 1.1, 0, TAU), cr.fill();

    // twig arms (the back arm holds the ball while winding up)
    const [front, back] = ARMS[pose];
    const sy = by - br * 0.35;
    cr.setSourceRGB(0.42, 0.27, 0.14);
    cr.setLineWidth(1.6);
    cr.setLineCap(Cairo.LineCap.ROUND);
    arm(cr, cx + br * 0.8, sy, front, br * 1.25);
    const [hx0, hy0] = arm(cr, cx - br * 0.8, sy, back, br * 1.25);
    cr.stroke();
    if (pose === 'windup')
        ball(cr, hx0, hy0, 3);

    // scarf
    const neck = hy + hr - 1;
    cr.setSourceRGB(...look.scarf);
    cr.rectangle(cx - hr * 0.95, neck - 1.8, hr * 1.9, 3.6);
    cr.fill();
    cr.setLineWidth(3.2);
    cr.moveTo(cx - hr * 0.45, neck + 1);
    cr.lineTo(cx - hr * 0.8, neck + 8);
    cr.stroke();

    // face
    cr.setSourceRGB(...ink);
    cr.setLineWidth(1);
    const ey = hy - hr * 0.2;
    for (const ex of [cx + hr * 0.18 - hr * 0.33, cx + hr * 0.18 + hr * 0.33]) {
        if (pose === 'blink') {
            cr.moveTo(ex - 1.2, ey);
            cr.lineTo(ex + 1.2, ey);
        } else if (pose === 'hit') {
            cr.moveTo(ex - 1.2, ey - 1.2);
            cr.lineTo(ex + 1.2, ey + 1.2);
            cr.moveTo(ex + 1.2, ey - 1.2);
            cr.lineTo(ex - 1.2, ey + 1.2);
        } else if (pose === 'cheer') {
            cr.newSubPath();
            cr.arc(ex, ey + 0.8, 1.4, Math.PI, TAU);
        } else {
            cr.newSubPath();
            cr.arc(ex, ey, 1.15, 0, TAU);
            cr.fill();
        }
    }
    cr.stroke();
    if (pose === 'hit') {
        cr.newSubPath();
        cr.arc(cx + hr * 0.2, hy + hr * 0.55, 1.1, 0, TAU);
        cr.stroke();
    } else if (pose === 'cheer') {
        cr.newSubPath();
        cr.arc(cx + hr * 0.15, hy + hr * 0.25, hr * 0.35, 0.15 * Math.PI, 0.85 * Math.PI);
        cr.stroke();
    } else {
        for (let k = 0; k < 4; k++) {
            const d = k - 1.5;
            cr.arc(cx + hr * 0.15 + d * hr * 0.22, hy + hr * 0.52 - d * d * 0.25, 0.6, 0, TAU);
            cr.fill();
        }
    }

    // carrot
    cr.setSourceRGB(0.97, 0.52, 0.13);
    cr.moveTo(cx + hr * 0.35, hy + hr * 0.05 - hr * 0.16);
    cr.lineTo(cx + hr * 1.3, hy + hr * 0.18);
    cr.lineTo(cx + hr * 0.35, hy + hr * 0.05 + hr * 0.16);
    cr.fill();

    // headwear
    const top = hy - hr + 1;
    if (look.hat === 'top') {
        cr.save();
        cr.translate(cx, top);
        cr.rotate(-0.12);
        cr.setSourceRGB(...ink);
        cr.rectangle(-hr * 1.15, -1.2, hr * 2.3, 2.4);
        cr.rectangle(-hr * 0.75, -hr * 1.5, hr * 1.5, hr * 1.45);
        cr.fill();
        cr.setSourceRGB(...look.scarf);
        cr.rectangle(-hr * 0.75, -hr * 0.45, hr * 1.5, hr * 0.32);
        cr.fill();
        cr.restore();
    } else if (look.hat === 'beanie') {
        cr.setSourceRGB(...look.hatColor);
        cr.arc(cx, hy - hr * 0.15, hr * 1.02, Math.PI, TAU);
        cr.fill();
        cr.setSourceRGB(...look.hatColor.map(c => c + (1 - c) * 0.35));
        cr.rectangle(cx - hr * 1.08, hy - hr * 0.35, hr * 2.16, hr * 0.42);
        cr.fill();
        ball(cr, cx - hr * 0.1, hy - hr * 1.25, hr * 0.33);
    } else {
        cr.setSourceRGB(...look.hatColor);
        cr.setLineWidth(1.4);
        cr.arc(cx, hy, hr * 1.05, 1.1 * Math.PI, 1.9 * Math.PI);
        cr.stroke();
        for (const s of [-1, 1])
            cr.arc(cx + s * hr * 0.95, hy - hr * 0.05, hr * 0.33, 0, TAU), cr.fill();
    }
    cr.$dispose();
}

class Snowman {
    constructor(look, x, dir) {
        this.look = look;
        this.x = x;
        this.dir = dir;
        this.gy = H - moundH(x) + 3 * K;
        this.pose = 'idle';
        this.lean = this.hop = this.squash = this.fall = 0;
        this.phase = Math.random() * TAU;
        this.blinkAt = 1 + Math.random() * 4;
        this.actor = new St.DrawingArea({width: look.w * K, height: look.h * K, x: x - look.w * K / 2, y: this.gy - look.h * K});
        this.actor.set_pivot_point(0.5, 1);
        this.actor.connect('repaint', a => drawSnowman(a, this.look, this.pose, this.dir));
    }

    set(pose, dir = this.dir) {
        if (pose === this.pose && dir === this.dir)
            return;
        this.pose = pose;
        this.dir = dir;
        this.actor.queue_repaint();
    }

    get hand() {
        return [this.x + this.dir * 16 * K, this.gy - this.look.h * K * 0.62];
    }

    get chest() {
        return [this.x, this.gy - this.look.h * K * 0.45 - this.hop];
    }

    apply(t) {
        const breathe = 0.012 * Math.sin(t * 2.2 + this.phase);
        this.actor.rotation_angle_z = this.lean + this.fall;
        this.actor.translation_y = -this.hop;
        this.actor.scale_y = (1 + breathe) * (1 - this.squash);
        this.actor.scale_x = 1 + this.squash * 0.6;
    }
}

export class Snowmen {
    constructor(parent) {
        this.actor = new St.Widget({width: W, height: H});
        const mh = 24 * K;
        const mound = new St.DrawingArea({width: W, height: mh, y: H - mh});
        mound.connect('repaint', a => {
            const cr = a.get_context();
            cr.moveTo(0, mh);
            for (let x = 0; x <= W; x += 4)
                cr.lineTo(x, mh - moundH(x));
            cr.lineTo(W, mh);
            const g = new Cairo.LinearGradient(0, 4 * K, 0, mh);
            g.addColorStopRGB(0, 1, 1, 1);
            g.addColorStopRGB(1, 0.83, 0.88, 0.96);
            cr.setSource(g);
            cr.fill();
            cr.$dispose();
        });
        this.actor.add_child(mound);

        this.men = [
            new Snowman(LOOKS.tall, 52 * K, 1),
            new Snowman(LOOKS.kid, 130 * K, 1),
            new Snowman(LOOKS.buddy, 206 * K, -1),
        ];
        for (const m of this.men)
            this.actor.add_child(m.actor);

        const dot = s => new St.Widget({
            width: s, height: s, visible: false,
            style: `background-color: #fff; border-radius: ${s}px; box-shadow: 0 1px 2px rgba(20,30,70,0.45);`,
        });
        this.ball = dot(Math.round(7 * K));
        this.puffs = Array.from({length: 8}, () => dot(Math.round(3 * K)));
        for (const a of [this.ball, ...this.puffs])
            this.actor.add_child(a);

        this.t = 0;
        this.next = 1.5;
        this.busy = false;
        this.tracks = [];
        parent.add_child(this.actor);
    }

    place(x, groundY) {
        this.actor.set_position(x, groundY - H + 2);
    }

    destroy() {
        this.actor.destroy();
    }

    // Runs step(p) for p in [0, 1] over dur seconds, then done().
    play(dur, step, done) {
        this.tracks.push({start: this.t, dur, step, done});
    }

    tick(dt) {
        this.t += dt;
        for (const tr of [...this.tracks]) {
            const p = Math.min(1, (this.t - tr.start) / tr.dur);
            tr.step?.(p);
            if (p >= 1) {
                this.tracks.splice(this.tracks.indexOf(tr), 1);
                tr.done?.();
            }
        }
        for (const m of this.men) {
            if (m.pose === 'idle' && this.t > m.blinkAt) {
                m.set('blink');
                this.play(0.13, null, () => m.pose === 'blink' && m.set('idle'));
                m.blinkAt = this.t + 2.5 + Math.random() * 4;
            }
            m.apply(this.t);
        }
        if (!this.busy && this.t > this.next)
            this._choose();
    }

    _finish() {
        this.busy = false;
        this.next = this.t + 1.2 + Math.random() * 2.5;
    }

    _choose() {
        this.busy = true;
        const [a, k, b] = this.men;
        const r = Math.random();
        if (r < 0.12)
            return this._hops([k], 3);
        if (r < 0.2)
            return this._hops(this.men, 1);
        const pairs = [[a, b], [b, a], [a, b], [b, a], [a, k], [b, k], [k, a], [k, b]];
        const [from, to] = pairs[Math.floor(Math.random() * pairs.length)];
        const o = Math.random();
        this._throw(from, to, o < 0.55 ? 'hit' : o < 0.85 ? 'dodge' : 'miss');
    }

    _hops(men, count) {
        let left = men.length;
        for (const m of men) {
            m.set('cheer');
            this.play(0.38 * count, p => {
                m.hop = 12 * K * Math.abs(Math.sin(Math.PI * p * count));
            }, () => {
                m.hop = 0;
                m.set('idle');
                if (--left === 0)
                    this._finish();
            });
        }
    }

    _throw(from, to, outcome) {
        const dir = Math.sign(to.x - from.x);
        from.set('windup', dir);
        to.set('idle', -dir);
        this.play(0.35, p => {
            from.lean = -9 * dir * ease(p);
        }, () => {
            from.set('throw');
            this.play(0.45, p => {
                from.lean = dir * (-9 + 16 * Math.sin(Math.PI * Math.min(1, p * 1.6)) + 9 * Math.min(1, p * 1.6)) * (1 - p);
            }, () => {
                from.lean = 0;
            });
            this._fly(from, to, dir, outcome);
        });
    }

    _fly(from, to, dir, outcome) {
        const [x0, y0] = from.hand;
        let [x1, y1] = to.chest;
        const ground = (x) => H - moundH(x) + 1;
        if (outcome === 'dodge')
            x1 = to.x + dir * 30 * K, y1 = ground(x1);
        else if (outcome === 'miss')
            x1 = to.x - dir * 22 * K, y1 = ground(x1);
        const arc = 22 * K + Math.abs(x1 - x0) * 0.12;
        this.ball.show();
        if (outcome === 'dodge') {
            to.set('cheer');
            this.play(0.75, p => {
                to.hop = p > 0.35 ? 22 * K * Math.sin(Math.PI * Math.min(1, (p - 0.35) / 0.6)) : 0;
            }, () => {
                to.hop = 0;
            });
        }
        this.play(0.75, p => {
            this.ball.set_position(x0 + (x1 - x0) * p - this.ball.width / 2, y0 + (y1 - y0) * p - arc * 4 * p * (1 - p) - this.ball.width / 2);
        }, () => {
            this.ball.hide();
            this._puff(x1, y1, (outcome === 'hit' ? 14 : 8) * K);
            if (outcome === 'hit')
                this._hit(from, to, dir);
            else
                this._laugh(outcome === 'miss' ? to : from, to);
        });
    }

    _hit(from, to, dir) {
        to.set('hit');
        from.set('cheer');
        const done = () => {
            to.set('idle');
            from.set('idle');
            this._finish();
        };
        if (to.look === LOOKS.kid) {
            // the kid topples over and gets back up
            this.play(1.3, p => {
                to.fall = dir * 80 * (p < 0.2 ? ease(p / 0.2) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4));
            }, () => {
                to.fall = 0;
                done();
            });
            return;
        }
        this.play(0.8, p => {
            const k = Math.exp(-4 * p);
            to.lean = dir * 14 * k * Math.sin(18 * p);
            to.squash = 0.12 * k * Math.abs(Math.cos(9 * p));
        }, () => {
            to.lean = to.squash = 0;
            done();
        });
    }

    _laugh(who, other) {
        who.set('cheer');
        this.play(0.7, p => {
            who.hop = 6 * K * Math.abs(Math.sin(Math.PI * 2 * p));
        }, () => {
            who.hop = 0;
            who.set('idle');
            other.set('idle');
            this._finish();
        });
    }

    _puff(x, y, spread) {
        this.puffs.forEach((d, i) => {
            const a = (i / this.puffs.length) * TAU + Math.random() * 0.5;
            d.show();
            this.play(0.5, p => {
                d.set_position(x + Math.cos(a) * spread * ease(p) - d.width / 2, y + Math.sin(a) * spread * ease(p) + 10 * K * p * p - d.width / 2);
                d.opacity = 255 * (1 - p);
            }, () => d.hide());
        });
    }
}
