// Run: gjs -m tests/config.test.js
import GLib from 'gi://GLib';
import {GROUP, LIMITS, load, parse} from '../config.js';

const check = (ok, what) => {
    if (!ok)
        throw new Error(`FAIL: ${what}`);
    print(`ok - ${what}`);
};
const dir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const defaults = load(`${dir}/../snowy.conf`);
const user = text => {
    const kf = new GLib.KeyFile();
    kf.load_from_data(text, text.length, GLib.KeyFileFlags.NONE);
    return kf;
};

const d = parse(defaults, load('/nonexistent/snowy.conf'));
check(d.snowing === true && d.intensity === 'light' && d.wind === 0.1 && d.light === 45,
    'a missing file gives the shipped defaults, typed');
check(Object.keys(LIMITS).every(k => typeof d[k] === 'number'), 'every bounded key is in snowy.conf as a number');

const c = parse(defaults, user(`[${GROUP}]\nwind=-0.4\nsnowmen=false\nintensity=flurry\nfps=  60 \n`));
check(c.wind === -0.4 && c.snowmen === false && c.intensity === 'flurry' && c.fps === 60, 'user values override');
check(c.bottom === d.bottom, 'keys the user left out keep their default');
check(d.tool === 'hand' && parse(defaults, user(`[${GROUP}]\ntool=shovel\n`)).tool === 'shovel', 'the tool is hand unless set to shovel');

const bad = parse(defaults, user(`[${GROUP}]\nwind=lots\nsnowing=yes\nintensity=blizzard\ntool=spoon\nlight=4500000\nfps=-3\n`));
check(bad.wind === d.wind && bad.snowing === d.snowing && bad.intensity === d.intensity && bad.tool === d.tool,
    'values of the wrong kind fall back to the default');
check(bad.light === 1000 && bad.fps === 5, 'numbers are clamped to their bounds');
