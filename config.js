// snowy.conf: the shipped defaults, overridden key by key by the user's copy.
// Only GLib here, so `gjs -m tests/config.test.js` can check it.
import GLib from 'gi://GLib';

export const GROUP = 'snowy';
export const LEVELS = ['light', 'steady', 'flurry'];
export const TOOLS = ['hand', 'shovel'];
// Keys that only take one of a few words.
const CHOICES = {intensity: LEVELS, tool: TOOLS};
// Bounds for every number, so a typo cannot stall the shell with a million flakes.
export const LIMITS = {
    light: [0, 1000], steady: [0, 1000], flurry: [0, 1000], wind: [-1, 1], fps: [5, 120],
    window: [0, 60], corner: [0, 40], bottom: [0, 80], shake: [0, 1e5], loose: [0, 1000], pointer: [0, 400],
    hand: [0, 100], shovel: [0, 200],
};

export function load(path) {
    const kf = new GLib.KeyFile();
    try {
        kf.load_from_file(path, GLib.KeyFileFlags.KEEP_COMMENTS);
    } catch {}  // a missing or broken file leaves the defaults in force
    return kf;
}

const value = s => {
    s = s.trim();
    const n = Number(s);
    return s === 'true' || s === 'false' ? s === 'true' : s && !Number.isNaN(n) ? n : s;
};

// Every key of the defaults, taken from kf when it holds a valid value of the same type.
export function parse(defaults, kf) {
    const cfg = {};
    for (const k of defaults.get_keys(GROUP)[0]) {
        const d = value(defaults.get_value(GROUP, k));
        let v = d;
        try {
            v = value(kf.get_value(GROUP, k));
        } catch {}
        if (typeof v !== typeof d || (CHOICES[k] && !CHOICES[k].includes(v)))
            v = d;
        if (LIMITS[k])
            v = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));
        cfg[k] = v;
    }
    return cfg;
}
