// Entry driver for the diff-speed-01-run-20261126 bounty (Node 22 runs `node main.ts`).
// hello: each batch of orders fills one answer slot, following the cases' own order.
// It reads every case from /input/cases.json, answers it alone with run() from solve.js,
// and writes /output/answers.json; MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR stand in outside a container.
// V8 incremental marking is disabled before solve.js is imported, matching the house baseline.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

setFlagsFromString('--no-incremental-marking');

const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8')) as { id: string; input: unknown }[];
const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));
writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));
