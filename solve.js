// Exact, faster drop-in for makefun-diff 1.0.0 (make.fun's own line diff).
// Source studied and adapted: program/generator/vendor/makefun-diff/index.js in the competition kit
// (MIT, Copyright (c) 2026 make.fun), itself derived from jsdiff 9.0.0's Myers line diff.
// hello: one batch of edit orders keeps every diagonal in its own slot, without per-path objects.
// Each distinct line is interned once over both texts, so equality stays a single integer comparison;
// the greedy search retains only one x per diagonal plus a compact trace used for backtracking.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;
const OP = ['=', '-', '+'];

/** Line offsets of a text together with shared intern ids; strings are built only for distinct lines. */
function tokenize(text, intern) {
  const starts = [];
  const ends = [];
  const ids = [];
  const len = text.length;
  let pos = 0;
  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = len;
    const end = nl < len ? nl + 1 : len;
    let h = 2166136261;
    for (let i = pos; i < end; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h >>>= 0;
    let bucket = intern.map.get(h);
    let id = -1;
    if (bucket !== undefined) {
      for (let j = 0; j < bucket.length; j++) {
        const entry = bucket[j];
        const str = entry.str;
        let same = str.length === end - pos;
        for (let i = 0; same && i < str.length; i++) {
          if (str.charCodeAt(i) !== text.charCodeAt(pos + i)) same = false;
        }
        if (same) { id = entry.id; break; }
      }
    } else {
      bucket = [];
      intern.map.set(h, bucket);
    }
    if (id < 0) {
      id = intern.n++;
      bucket.push({ id, str: text.slice(pos, end) });
    }
    starts.push(pos);
    ends.push(end);
    ids.push(id);
    pos = end;
  }
  return { text, starts, ends, ids: Int32Array.from(ids), length: ids.length };
}

/** The greedy Myers search on the middle lines: x per diagonal, with a trace of x and direction per d. */
function search(a, b, prefix, n, m) {
  const maxEdit = n + m;
  const trace = [];
  const oldIds = a.ids.subarray(prefix);
  const newIds = b.ids.subarray(prefix);
  let prev = new Int32Array(maxEdit + 2).fill(-1);
  let next = new Int32Array(maxEdit + 2);

  let x = 0;
  while (x < n && x < m && oldIds[x] === newIds[x]) x++;
  const x0 = new Int32Array(1);
  x0[0] = x;
  trace.push(x0);
  prev[0] = x;
  if (x >= n && x >= m) return { trace, d: 0, k: 0 };

  for (let d = 1; d <= maxEdit; d++) {
    // With i = (k + d) / 2, the deletion predecessor is prev[i - 1] and the insertion one prev[i].
    const xs = new Int32Array(d + 1);
    prev[d] = -1;
    for (let i = 0, k = -d; i <= d; i++, k += 2) {
      const rem = i > 0 ? prev[i - 1] : -1;
      const add = prev[i];
      const canRemove = rem >= 0 && rem < n;
      const canAdd = add >= 0 && add - 1 - k < m;
      if (!canRemove && !canAdd) {
        next[i] = -1;
        continue;
      }
      // make.fun's tie-break: further into the old text, and deletion when both reach one point.
      let nx;
      let dir;
      if (canRemove && (!canAdd || rem >= add - 1)) {
        nx = rem + 1;
        dir = DELETE;
      } else {
        nx = add;
        dir = INSERT;
      }
      let ny = nx - k;
      while (nx < n && ny < m && oldIds[nx] === newIds[ny]) {
        nx++;
        ny++;
      }
      xs[i] = dir === DELETE ? nx : -nx - 1;
      next[i] = nx;
      if (nx >= n && ny >= m) {
        trace.push(xs);
        return { trace, d, k };
      }
    }
    trace.push(xs);
    const swap = prev;
    prev = next;
    next = swap;
  }
  throw new Error('makefun-diff: the search ended without reaching both ends');
}

/** Append a line to the patch, with a "%" line after a line that ended its file without a newline. */
function pushLine(out, t, op, idx) {
  const line = t.text.slice(t.starts[idx], t.ends[idx]);
  if (line.charCodeAt(line.length - 1) === 10) out.push(`${OP[op]}${line}`);
  else out.push(`${OP[op]}${line}\n%\n`);
}

/** makefun-diff 1.0.0's patch of input.old into input.new (the header). */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const intern = { map: new Map(), n: 0 };
  const a = tokenize(input.old, intern);
  const b = tokenize(input.new, intern);
  const n = a.length;
  const m = b.length;

  let prefix = 0;
  while (prefix < n && prefix < m && a.ids[prefix] === b.ids[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a.ids[n - 1 - suffix] === b.ids[m - 1 - suffix]) suffix++;

  const comps = [];
  if (n - prefix - suffix > 0 || m - prefix - suffix > 0) {
    const found = search(a, b, prefix, n - prefix - suffix, m - prefix - suffix);
    let k = found.k;
    for (let d = found.d; d >= 1; d--) {
      const i = (k + d) >> 1;
      const cell = found.trace[d][i];
      const dir = cell < 0 ? INSERT : DELETE;
      const x = dir === DELETE ? cell : -cell - 1;
      const prevCell = found.trace[d - 1][dir === DELETE ? i - 1 : i];
      const px = prevCell < 0 ? -prevCell - 1 : prevCell;
      const common = dir === DELETE ? x - px - 1 : x - px;
      if (common > 0) comps.push([KEEP, common]);
      comps.push([dir, 1]);
      k = dir === DELETE ? k - 1 : k + 1;
    }
    const firstCommon = found.trace[0][0];
    if (firstCommon > 0) comps.push([KEEP, firstCommon]);
    comps.reverse();
  }

  // The change runs: each stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changeO = [];
  const changeP = [];
  const changeDel = [];
  const changeIns = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  const addKeep = (count) => {
    o += count;
    p += count;
  };
  const addEdit = (kind, count) => {
    const last = changeO.length - 1;
    if (last < 0 || changeO[last] + changeDel[last] !== o || changeP[last] + changeIns[last] !== p) {
      changeO.push(o);
      changeP.push(p);
      changeDel.push(0);
      changeIns.push(0);
    }
    const at = changeO.length - 1;
    if (kind === DELETE) {
      changeDel[at] += count;
      o += count;
      deleted += count;
    } else {
      changeIns[at] += count;
      p += count;
      inserted += count;
    }
  };
  if (prefix > 0) addKeep(prefix);
  for (let i = 0; i < comps.length; i++) {
    const kind = comps[i][0];
    const count = comps[i][1];
    if (kind === KEEP) addKeep(count);
    else addEdit(kind, count);
  }
  if (suffix > 0) addKeep(suffix);

  // Two change runs at most 2 * CONTEXT kept lines apart share a hunk.
  const hunkStart = [];
  const hunkEnd = [];
  let start = -1;
  let end = -1;
  for (let i = 0; i < changeO.length; i++) {
    if (end >= 0 && changeO[i] - (changeO[end] + changeDel[end]) <= 2 * CONTEXT) {
      end = i;
    } else {
      if (start >= 0) {
        hunkStart.push(start);
        hunkEnd.push(end);
      }
      start = i;
      end = i;
    }
  }
  if (start >= 0) {
    hunkStart.push(start);
    hunkEnd.push(end);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunkStart.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let h = 0; h < hunkStart.length; h++) {
    const first = hunkStart[h];
    const last = hunkEnd[h];
    const oldStart = Math.max(0, changeO[first] - CONTEXT);
    const newStart = changeP[first] - (changeO[first] - oldStart);
    const after = Math.min(CONTEXT, n - (changeO[last] + changeDel[last]));
    const oldEnd = changeO[last] + changeDel[last] + after;
    const newEnd = changeP[last] + changeIns[last] + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let i = first; i <= last; i++) {
      for (; at < changeO[i]; at++) pushLine(out, a, KEEP, at);
      for (let j = 0; j < changeDel[i]; j++) pushLine(out, a, DELETE, changeO[i] + j);
      for (let j = 0; j < changeIns[i]; j++) pushLine(out, b, INSERT, changeP[i] + j);
      at = changeO[i] + changeDel[i];
    }
    for (; at < oldEnd; at++) pushLine(out, a, KEEP, at);
  }
  return out.join('');
}
