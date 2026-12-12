// Состояние приложения — один zustand-стор из срезов (каждый срез — свой файл со своими типами и действиями).
import type { StateCreator } from 'zustand';
import type { CloudSlice } from './cloud';
import type { MatchesSlice } from './matches';
import type { NavigationSlice } from './navigation';
import type { SettingsSlice } from './settings';

export type State = NavigationSlice & MatchesSlice & SettingsSlice & CloudSlice;

/** Срез стора: видит весь стор (set/get), отдаёт свою часть. */
export type Slice<T> = StateCreator<State, [], [], T>;
