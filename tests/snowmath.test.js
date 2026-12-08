// Run: gjs -m tests/snowmath.test.js
import GLib from 'gi://GLib';
import {COL, limit, deposit, settle, shovel, take, resample, heightAt, outline} from '../snowmath.js';

const sum = a => a.reduce((s, v) => s + v, 0);
const check = (ok, what) => {
    if (!ok)
        throw new Error(`FAIL: ${what}`);
    print(`ok - ${what}`);
};

const MAX = 14;
const cols = new Float32Array(50);

check(limit(0, 50, MAX) < limit(25, 50, MAX) && limit(25, 50, MAX) === MAX, 'piles thin out over the corners');

const lost = deposit(cols, 25, 4, MAX);
check(lost === 0 && Math.abs(sum(cols) - 4) < 1e-5, 'a deposit keeps all its snow when there is room');
check(heightAt(cols, 25 * COL + 1) === cols[25], 'heightAt reads the column under x');

for (let k = 0; k < 400; k++)
    deposit(cols, 25, 4, MAX);
check(cols.every((h, i) => h <= limit(i, 50, MAX) + 1e-5), 'deposits never exceed the height cap');

const before = sum(cols);
let spilled = 0;
for (let k = 0; k < 300; k++)
    spilled += sum(settle(cols, MAX));
check(Math.abs(before - sum(cols) - spilled) < 1e-2, 'settling conserves snow (kept + spilled)');
const steepest = Math.max(...cols.slice(1).map((h, i) => Math.abs(h - cols[i])));
check(steepest < 2.6, `settling flattens slopes (steepest step ${steepest.toFixed(2)} px)`);

const s = resample(Float32Array.from([1, 2, 3]), 5);
check(s[0] === 1 && s[4] === 3 && s[2] === 2, 'resample keeps the profile shape');

const got = take(cols, 20, 30);
check(got > 0 && cols.slice(20, 31).every(h => h === 0), 'sweeping empties the swept columns');

const full = new Float32Array(50).fill(MAX);
const pts = outline(full, 50 * COL, MAX, 12);
const last = pts.length - 3;
check(Math.abs(pts[1] - pts[2]) < 1e-3 && Math.abs(pts[last + 1] - pts[last + 2]) < 1e-3, 'drawn piles end in a point, not a cut-off wall');
check(pts[2] > 0 && pts[last + 2] > 0 && pts[3 * Math.floor(pts.length / 6) + 2] === 0,
    'the base drapes down over rounded corners and stays flat in between');
let thickest = 0;
for (let k = 0; k < pts.length; k += 3)
    thickest = Math.max(thickest, pts[k + 2] - pts[k + 1]);
check(thickest <= MAX + 1e-3 && thickest > MAX * 0.8, 'a full pile is drawn about as thick as its cap');

const road = new Float32Array(50).fill(6);
let total = sum(road);
let off = shovel(road, 10, 14, 1, 0, MAX, 2 * MAX);
check(off === 0 && road.slice(10, 15).every(h => h === 0) && road[15] > MAX && Math.abs(sum(road) - total) < 1e-3,
    'the shovel clears its path and heaps the snow up ahead, higher than snow settles');
settle(road, MAX, 2 * MAX);
check(Math.max(...road.slice(12, 25)) > 6 + 6, 'settling lets a shovelled heap stand, its back slumping onto the cleared path');
shovel(road, 30, 32, -1, 4, MAX, 2 * MAX);
check(road.slice(30, 33).every(h => h === 4) && road[29] > 6, 'the shovel leaves the snow below its tip');
total = sum(road);
off = shovel(road, 45, 49, 1, 0, MAX, 2 * MAX);
check(off > 0 && Math.abs(sum(road) + off - total) < 1e-3, 'snow pushed past the end comes back to fall off');

const small = new Float32Array(60).fill(4), big = new Float32Array(60).fill(4);
shovel(small, 10, 12, 1, 0, MAX, 2 * MAX);
shovel(big, 10, 22, 1, 0, MAX, 2 * MAX);
check(Math.max(...big) > Math.max(...small) + 4, 'a bigger push makes a bigger heap');
check(big.slice(23).every((h, i, a) => i === 0 || a[i - 1] - h <= 2.01), 'ahead of the blade the heap slopes down, never steeper than the angle of repose');

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const read = rel => new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([here, rel]))[1]);
check(read('../docs/snowmath.js') === read('../snowmath.js'), 'the website runs the same snow maths: docs/snowmath.js is a copy of snowmath.js');
