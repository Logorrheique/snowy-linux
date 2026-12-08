// Pure snow-pile maths (no GNOME imports), so `gjs -m tests/snowmath.test.js` can check it.
// A pile is a Float32Array of column heights in px, one column per COL px of width.

export const COL = 6;
export const TAPER = 28;   // px over which a pile thins out to nothing at each end
const WRAP = 1.2;          // radians of a rounded window corner the snow still clings to

// 0 at a pile's end, easing up to 1 over TAPER px, so piles end in a thin point.
export function taper(edge) {
    const t = Math.min(1, Math.max(0, edge) / TAPER);
    return t * t * (3 - 2 * t);
}

// How deep snow may stand edge px from a pile's end: it thins out over the ends, and
// away from them a shovelled heap may rise to cap.
function room(edge, maxH, cap) {
    const t = taper(edge);
    return t < 1 ? maxH * t : cap;
}

// A column's height cap: the pile thins out at its ends, extra snow slides off.
export function limit(i, n, maxH, cap = maxH) {
    return room(Math.min(i + 0.5, n - i - 0.5) * COL, maxH, cap);
}

// The pile as drawn, sampled every ~2 px: [x, top, base] triples, y down from the flat
// base line. The base follows window corners of radius r (0 for the floor), the
// heights are smoothed so single deposits read as soft lumps, and the ends taper off.
export function outline(cols, w, maxH, r = 0, cap = maxH) {
    const n = cols.length;
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++)
        s[i] = (cols[Math.max(0, i - 1)] + 2 * cols[i] + cols[Math.min(n - 1, i + 1)]) / 4;
    const e0 = r * (1 - Math.sin(WRAP));
    const steps = Math.max(2, Math.ceil((w - 2 * e0) / 2));
    const out = new Float32Array(3 * (steps + 1));
    for (let k = 0; k <= steps; k++) {
        const x = e0 + (w - 2 * e0) * k / steps;
        const e = Math.min(x, w - x);
        const base = e < r ? r - Math.sqrt(r * r - (r - e) * (r - e)) : 0;
        // Catmull-Rom through the column centres
        const u = x / COL - 0.5, i = Math.floor(u), f = u - i;
        const p = j => s[Math.min(n - 1, Math.max(0, i + j))];
        const h = p(0) + 0.5 * f * (p(1) - p(-1) + f * (2 * p(-1) - 5 * p(0) + 4 * p(1) - p(2) +
            f * (3 * (p(0) - p(1)) + p(2) - p(-1))));
        // a slow fixed undulation, so even a full pile is not a flat slab
        const wave = 1 - 0.16 * (1 + Math.sin(x / 23) * Math.sin(x / 61 + 1)) / 2;
        out[3 * k] = x;
        out[3 * k + 1] = base - Math.max(0, Math.min(h, room(e - e0, maxH, cap))) * wave;
        out[3 * k + 2] = base;
    }
    return out;
}

export function heightAt(cols, x) {
    if (!cols.length)
        return 0;
    return cols[Math.min(cols.length - 1, Math.max(0, Math.floor(x / COL)))];
}

// Drops a small mound of height h on column i. Returns the height that did not fit.
export function deposit(cols, i, h, maxH) {
    let lost = 0;
    for (let k = -1; k <= 1; k++) {
        const j = i + k;
        const add = k === 0 ? h * 0.5 : h * 0.25;
        if (j < 0 || j >= cols.length) {
            lost += add;
            continue;
        }
        const put = Math.max(0, Math.min(add, limit(j, cols.length, maxH) - cols[j]));
        cols[j] += put;
        lost += add - put;
    }
    return lost;
}

// One relaxation pass toward the angle of repose. Snow pushed past the corners
// slides off: returns [spilled off the left end, spilled off the right end].
export function settle(cols, maxH, cap = maxH, slope = 2) {
    const n = cols.length;
    for (let i = 0; i < n - 1; i++) {
        const d = cols[i] - cols[i + 1];
        if (Math.abs(d) <= slope)
            continue;
        const m = (Math.abs(d) - slope) * 0.25 * Math.sign(d);
        cols[i] -= m;
        cols[i + 1] += m;
    }
    let left = 0, right = 0;
    for (let i = 0; i < n; i++) {
        const over = cols[i] - limit(i, n, maxH, cap);
        if (over <= 0)
            continue;
        cols[i] -= over;
        if (i < n / 2)
            left += over;
        else
            right += over;
    }
    return [left, right];
}

// The pointer as a shovel crossing columns [a, b] in direction dir (+1 right, -1 left):
// the snow there above its tip, keep px up, is dropped just ahead of it, then slumps
// forward until no step is steeper than slope px per column and none is above cap, so
// the heap grows with what was pushed, like a real one. Returns what slid off the end.
export function shovel(cols, a, b, dir, keep, maxH, cap, slope = 2) {
    const n = cols.length;
    let load = 0;
    for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) {
        const h = Math.max(0, cols[i] - keep);
        cols[i] -= h;
        load += h;
    }
    const j0 = dir > 0 ? b + 1 : a - 1;
    if (j0 < 0 || j0 >= n)
        return load;
    cols[j0] += load;
    let off = 0, front = j0;
    // passes over the heap until it stands: each one halves what is still too steep
    for (let pass = 0, moved = true; moved && pass < 60; pass++) {
        moved = false;
        for (let j = j0; (j - front) * dir <= 0; j += dir) {
            const k = j + dir, inside = k >= 0 && k < n;
            const ex = Math.max(cols[j] - limit(j, n, maxH, cap), (cols[j] - (inside ? cols[k] : 0) - slope) / 2);
            if (ex <= 1e-3)
                continue;
            cols[j] -= ex;
            moved = true;
            if (!inside)
                off += ex;
            else if ((cols[k] += ex) && (k - front) * dir > 0)
                front = k;
        }
    }
    return off;
}

// Removes the snow of columns [i0, i1] and returns how much was taken.
export function take(cols, i0, i1) {
    let got = 0;
    for (let i = Math.max(0, i0); i <= Math.min(cols.length - 1, i1); i++) {
        got += cols[i];
        cols[i] = 0;
    }
    return got;
}

// Stretches a profile to n columns when its window is resized.
export function resample(cols, n) {
    const out = new Float32Array(Math.max(1, n));
    const m = cols.length;
    if (!m)
        return out;
    for (let i = 0; i < out.length; i++) {
        const t = out.length > 1 ? i * (m - 1) / (out.length - 1) : 0;
        const a = Math.floor(t), b = Math.min(a + 1, m - 1);
        out[i] = cols[a] + (cols[b] - cols[a]) * (t - a);
    }
    return out;
}
