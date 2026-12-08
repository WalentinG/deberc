import { useState } from 'react';
import { RULE_PRESETS } from '../domain/rules';
import type { Team, TeamId } from '../domain/types';
import { useStore } from '../store';
import { haptic } from '../telegram';

export function NewMatchScreen() {
  const createMatch = useStore((s) => s.createMatch);
  const reset = useStore((s) => s.reset);

  const [teams, setTeams] = useState<Record<TeamId, Team>>({
    A: { name: 'Мы', players: ['', ''] },
    B: { name: 'Вы', players: ['', ''] },
  });
  const [presetId, setPresetId] = useState(RULE_PRESETS[0]!.id);
  const [firstDealer, setFirstDealer] = useState<TeamId>('A');
  const preset = RULE_PRESETS.find((p) => p.id === presetId) ?? RULE_PRESETS[0]!;

  const setTeam = (id: TeamId, patch: Partial<Team>) => setTeams((t) => ({ ...t, [id]: { ...t[id], ...patch } }));
  const setPlayer = (id: TeamId, i: 0 | 1, name: string) => {
    const players = [...teams[id].players] as [string, string];
    players[i] = name;
    setTeam(id, { players });
  };

  const start = () => {
    const id = createMatch(
      {
        A: { ...teams.A, name: teams.A.name.trim() || 'Мы' },
        B: { ...teams.B, name: teams.B.name.trim() || 'Вы' },
      },
      { ...preset.rules },
      firstDealer,
    );
    haptic.success();
    reset({ name: 'scoresheet', matchId: id });
  };

  return (
    <div>
      <h1>Новая партия</h1>

      {(['A', 'B'] as const).map((id) => (
        <div key={id}>
          <h2 className={id === 'A' ? 'team-a' : 'team-b'}>Команда {id === 'A' ? '1' : '2'}</h2>
          <div className="section">
            <label className="row">
              <span className="hint">Название</span>
              <input
                type="text"
                value={teams[id].name}
                onChange={(e) => setTeam(id, { name: e.target.value })}
                aria-label={`Название команды ${id === 'A' ? '1' : '2'}`}
              />
            </label>
            {([0, 1] as const).map((i) => (
              <label key={i} className="row">
                <span className="hint">Игрок {i + 1}</span>
                <input
                  type="text"
                  value={teams[id].players[i]}
                  placeholder="необязательно"
                  onChange={(e) => setPlayer(id, i, e.target.value)}
                />
              </label>
            ))}
          </div>
        </div>
      ))}

      <h2>Правила</h2>
      <div className="section">
        {RULE_PRESETS.map((p) => (
          <button key={p.id} className="row" aria-pressed={p.id === presetId} onClick={() => setPresetId(p.id)}>
            <span className="grow">
              {p.title}
              <div className="hint">{p.description}</div>
            </span>
            {p.id === presetId && <span aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>

      <h2>Первыми сдают</h2>
      <div className="seg" role="group" aria-label="Первыми сдают">
        {(['A', 'B'] as const).map((id) => (
          <button key={id} aria-pressed={firstDealer === id} onClick={() => setFirstDealer(id)}>
            {teams[id].name || (id === 'A' ? 'Мы' : 'Вы')}
          </button>
        ))}
      </div>

      <div className="spacer" />
      <button className="btn" onClick={start}>
        Начать
      </button>
    </div>
  );
}
