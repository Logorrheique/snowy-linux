// Pure snow-pile maths (no GNOME imports), so `gjs -m tests/snowmath.test.js` can check it.
// A pile is a Float32Array of column heights in px, one column per COL px of width.

export const COL = 6;

// A column's height cap: the pile thins out over rounded window corners.
export function limit(i, n, maxH) {
    const edge = Math.min(i + 0.5, n - i - 0.5) * COL;
    return maxH * Math.min(1, Math.sqrt(Math.max(edge, 0) / 20));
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
export function settle(cols, maxH, slope = 2) {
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
        const over = cols[i] - limit(i, n, maxH);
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
