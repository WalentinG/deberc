// Карта «файл интерфейса → тесты, которые его реально исполняют» для `npm run test:quick`.
// Зачем: каждый тест экрана рендерит всё приложение, поэтому по импортам (`vitest related`) правка одного экрана
// тянет все тесты экранов (700+). Здесь каждый тест-файл прогоняется отдельно с покрытием, и для файлов из
// src/screens и src/components записывается, какие тесты и какую долю его функций выполнили.
//   npm run test:map   — пересобрать scripts/test-map.json (~2–3 мин). Нужно после добавления тест-файла экрана
//                        или переноса тестов; до тех пор quick-check сам гоняет неизвестные карте тесты целиком.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const root = process.cwd();
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const tests = walk('src')
  .filter((f) => /\.test\.tsx?$/.test(f))
  .map((f) => f.replaceAll('\\', '/'))
  .sort();
const isUi = (f) => /^src\/(screens|components)\//.test(f) && !/\.test\.tsx?$/.test(f);

const tmp = mkdtempSync(join(tmpdir(), 'test-map-'));
const files = {};
let failed = false;

function runOne(test, i) {
  const dir = join(tmp, String(i));
  const args = ['vitest', 'run', test, '--coverage', '--coverage.provider=v8', '--coverage.reporter=json'];
  args.push(`--coverage.reportsDirectory=${dir}`, '--coverage.include=src/screens/**', '--coverage.include=src/components/**');
  return new Promise((resolve) => {
    execFile('npx', args, { maxBuffer: 64 * 1024 * 1024 }, (err) => {
      if (err) {
        failed = true;
        console.error(`✗ ${test}`);
        return resolve();
      }
      const report = JSON.parse(readFileSync(join(dir, 'coverage-final.json'), 'utf8'));
      for (const [abs, cov] of Object.entries(report)) {
        const file = relative(root, abs).replaceAll('\\', '/');
        const fns = Object.values(cov.f);
        const hit = fns.filter((hits) => hits > 0).length;
        if (isUi(file) && hit > 0) (files[file] ??= []).push([i, Math.round((100 * hit) / fns.length)]);
      }
      console.log(`✓ ${test}`);
      resolve();
    });
  });
}

let next = 0;
const worker = async () => {
  while (next < tests.length) {
    const i = next++;
    await runOne(tests[i], i);
  }
};
await Promise.all(Array.from({ length: availableParallelism() }, worker));
rmSync(tmp, { recursive: true, force: true });
if (failed) {
  console.error('\nЕсть упавшие тесты — карта не записана.');
  process.exit(1);
}
const sorted = Object.fromEntries(
  Object.keys(files)
    .sort()
    .map((f) => [f, files[f].sort((a, b) => a[0] - b[0])]),
);
// tests — все тест-файлы на момент сборки карты; files — пары [номер теста из этого списка, % исполненных функций файла].
writeFileSync('scripts/test-map.json', JSON.stringify({ tests, files: sorted }) + '\n');
console.log(`\nscripts/test-map.json: ${Object.keys(sorted).length} файлов интерфейса, ${tests.length} тест-файлов.`);
