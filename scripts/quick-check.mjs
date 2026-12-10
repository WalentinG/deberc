// Быстрая проверка перед коммитом: typecheck + тесты, затронутые изменениями относительно origin/main.
// Полный набор (все тесты и e2e) прогоняет CI перед деплоем — локально его гонять не нужно.
//   npm run test:quick            — изменения ветки и рабочей копии против origin/main
//   npm run test:quick -- HEAD~1  — против другого коммита
import { execSync, spawnSync } from 'node:child_process';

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

const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('npx', ['tsc', '-b']);
if (src.length === 0) console.log('\nВ src/ ничего не менялось — юнит-тесты пропущены.');
// Конфиг, setup тестов или зависимости поменялись — прогоняем всё.
else if ([...changed].some((f) => /^(vite\.config\.ts|src\/test\/|package(-lock)?\.json)/.test(f))) run('npx', ['vitest', 'run']);
else run('npx', ['vitest', 'related', '--run', ...src]);
if (e2e.length) console.log(`\nМенялись приёмочные спеки — прогони их: npx playwright test ${e2e.join(' ')}`);
console.log('\nГотово. Полный набор прогонит CI.');
