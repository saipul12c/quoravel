import { Application } from '../packages/core/dist/index.js';
import { RadixRouter } from '../packages/http/dist/index.js';
import { For, h, renderToString, signal } from '../packages/ui/dist/index.js';
import { Grammar } from '../packages/orm/dist/index.js';

/**
 * Micro-benchmarks. Run after `pnpm build`:
 *   node benchmarks/run.mjs
 */

function bench(name, iterations, fn) {
  // warmup
  for (let i = 0; i < Math.min(iterations, 1000); i++) fn(i);

  const start = performance.now();
  for (let i = 0; i < iterations; i++) fn(i);
  const elapsed = performance.now() - start;
  const perOp = elapsed / iterations;

  console.log(
    `${name.padEnd(38)} ${iterations.toString().padStart(8)} iter  ${elapsed.toFixed(1).padStart(9)} ms  (${(perOp * 1000).toFixed(2).padStart(8)} µs/op)`,
  );
  return perOp;
}

console.log('\nQuoravel benchmarks\n');

const coldStart = bench('core: Application cold start', 20_000, () => {
  const app = new Application(process.cwd());
  app.instance('probe', 1);
});
console.log(
  coldStart < 50
    ? `  ✔ cold start ${coldStart.toFixed(3)} ms < 50 ms\n`
    : `  ✘ cold start melebihi anggaran 50 ms\n`,
);

const router = new RadixRouter();
const handler = () => new Response('ok');
for (let i = 0; i < 300; i++) {
  router.add({ method: 'GET', path: `/api/resource-${i}/:id/detail`, handler, middleware: [] });
}
bench('http: radix match (300 routes)', 200_000, (i) =>
  router.match('GET', `/api/resource-${i % 300}/42/detail`),
);

const grammar = new Grammar({ dialect: 'sqlite', placeholder: () => '?' });
const queryState = {
  table: 'users',
  columns: ['id', 'name'],
  wheres: [{ boolean: 'and', type: 'basic', column: 'active', operator: '=', value: 1 }],
  orders: [{ column: 'id', direction: 'desc' }],
  limit: 50,
};
bench('orm: compile select', 200_000, () => grammar.compileSelect(queryState));

const items = signal(Array.from({ length: 1000 }, (_, i) => i));
const view = h('ul', {}, For({ each: () => items.value, children: (n) => h('li', {}, String(n)) }));
bench('ui: SSR render 1000 items', 2_000, () => renderToString(view));

console.log('\nSelesai.\n');
