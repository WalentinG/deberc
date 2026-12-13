// Быстрая проверка перед коммитом: typecheck + тесты, затронутые изменениями относительно origin/main.
// Полный набор (все тесты и e2e) прогоняет CI перед деплоем — локально его гонять не нужно.
//   npm run test:quick            — изменения ветки и рабочей копии против origin/main
//   npm run test:quick -- HEAD~1  — против другого коммита
import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'origin/main';
const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
const changed = new Set(
  [sh(`git diff --name-only ${base}...HEAD`), sh('git diff --name-only HEAD'), sh('git ls-files --others --exclude-standard')]
    .join('\n')
    .split('\n')
    .filter(Boolean),
);
const src = [...changed].filter((f) => /^src\/.*\.(ts|tsx)$/.test(f));
const e2e = [...changed].filter((f) => /^e2e\/.*\.spec\.ts$/.test(f));

/** package.json / package-lock.json без номера версии приложения — чтобы релиз не выглядел сменой зависимостей. */
const withoutVersion = (text) => {
  const json = JSON.parse(text);
  delete json.version;
  if (json.packages?.['']) delete json.packages[''].version;
  return JSON.stringify(json);
};
/** Менялось ли в package.json / package-lock.json что-то, кроме версии приложения. */
function depsChanged() {
  return ['package.json', 'package-lock.json']
    .filter((f) => changed.has(f))
    .some((f) => {
      try {
        return withoutVersion(sh(`git show ${base}:${f}`)) !== withoutVersion(readFileSync(f, 'utf8'));
      } catch {
        return true; // не смогли сравнить — считаем, что менялось
      }
    });
}

const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) fail(r.status ?? 1);
};

// Проверка типов идёт одновременно с тестами (ядер два) — её вывод и итог печатаются в конце.
console.log('\n$ npx tsc -b   (параллельно с тестами)');
const tsc = spawn('npx', ['tsc', '-b'], { stdio: ['ignore', 'pipe', 'pipe'] });
let tscOut = '';
tsc.stdout.on('data', (d) => (tscOut += d));
tsc.stderr.on('data', (d) => (tscOut += d));
const tscDone = new Promise((resolve) => tsc.on('close', resolve));
const fail = (status) => {
  tsc.kill();
  process.exit(status);
};
if (src.length === 0) console.log('\nВ src/ ничего не менялось — юнит-тесты пропущены.');
// Конфиг, setup тестов или зависимости поменялись — прогоняем всё.
// Смена одной только версии в package.json (она меняется в каждом релизе) полным прогоном НЕ считается.
else if ([...changed].some((f) => /^(vite\.config\.ts|src\/test\/)/.test(f)) || depsChanged()) run('npx', ['vitest', 'run']);
else {
  // Файлы-данные, от которых зависит почти всё приложение (история релизов, словарь перевода): по `related`
  // они тянут сотни тестов, хотя проверяют их свои собственные. Гоняем для них только эти тесты.
  const DATA_FILES = {
    'src/changelog.ts': ['src/changelog.test.ts'],
    'src/changelogArchive.ts': ['src/changelog.test.ts'],
  };
    // Папки со своими тестами: по `related` правка блока ввода сдачи тянет все тесты экранов (каждый рендерит всё
  // приложение) — 700+ тестов вместо 130. Гоняем тесты самой папки; остальное прогонит CI.
  const SCOPED = [
    ['src/i18n/uk/', ['src/i18n', 'src/screens/language.test.tsx']],
    ['src/screens/hand/', ['src/screens/hand']],
    ['src/screens/HandScreen.tsx', ['src/screens/hand']],
  ];
  // Карта «файл интерфейса → тесты, которые его реально исполняют» (scripts/test-map.json, собирает `npm run test:map`):
  // правка экрана гоняет только тесты, которые этот экран проверяют, а не все тесты экранов. Тест-файлы, которых карта
  // ещё не знает (добавлены после её сборки), гоняются всегда; файла нет в карте — как раньше, по `related`.
  const map = existsSync('scripts/test-map.json') ? JSON.parse(readFileSync('scripts/test-map.json', 'utf8')) : null;
  const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [p.replaceAll('\\', '/')];
    });
  const unknownTests = map ? walk('src').filter((f) => /\.test\.tsx?$/.test(f) && !map.tests.includes(f)) : [];
  const mapped = (f) => {
    const hits = !/\.test\.tsx?$/.test(f) && map?.files[f];
    if (!hits) return null;
    // [тест, % функций файла, которые он исполнил]. Тест, который лишь проходит через экран (открыл и ушёл дальше),
    // исполняет в нём мало; берём те, что нагружают файл хотя бы вполовину от лучшего. Остальные прогонит CI.
    const best = Math.max(...hits.map(([, pct]) => pct));
    const own = hits.filter(([, pct]) => pct * 2 >= best).map(([i]) => map.tests[i]);
    return [...own.filter((t) => existsSync(t)), ...unknownTests];
  };
  const dataTests = (f) => DATA_FILES[f] ?? SCOPED.find(([prefix]) => f.startsWith(prefix))?.[1] ?? mapped(f);
  const own = [...new Set(src.flatMap((f) => dataTests(f) ?? []))];
  const code = src.filter((f) => !dataTests(f));
  if (code.length) run('npx', ['vitest', 'related', '--run', ...code]);
  if (own.length) run('npx', ['vitest', 'run', ...own]);
}
const tscStatus = await tscDone;
if (tscStatus !== 0) {
  console.log(`\nОшибки типов (tsc -b):\n${tscOut}`);
  process.exit(tscStatus ?? 1);
}
console.log('\nТипы в порядке.');
if (e2e.length) console.log(`\nМенялись приёмочные спеки — прогони их: npx playwright test ${e2e.join(' ')}`);
console.log('\nГотово. Полный набор прогонит CI.');
