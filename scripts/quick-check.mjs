// Быстрая проверка перед коммитом: typecheck + тесты, затронутые изменениями относительно origin/main.
// Полный набор (все тесты и e2e) прогоняет CI перед деплоем — локально его гонять не нужно.
//   npm run test:quick            — изменения ветки и рабочей копии против origin/main
//   npm run test:quick -- HEAD~1  — против другого коммита
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('npx', ['tsc', '-b']);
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
  const dataTests = (f) => DATA_FILES[f] ?? SCOPED.find(([prefix]) => f.startsWith(prefix))?.[1] ?? null;
  const own = [...new Set(src.flatMap((f) => dataTests(f) ?? []))];
  const code = src.filter((f) => !dataTests(f));
  if (code.length) run('npx', ['vitest', 'related', '--run', ...code]);
  if (own.length) run('npx', ['vitest', 'run', ...own]);
}
if (e2e.length) console.log(`\nМенялись приёмочные спеки — прогони их: npx playwright test ${e2e.join(' ')}`);
console.log('\nГотово. Полный набор прогонит CI.');
