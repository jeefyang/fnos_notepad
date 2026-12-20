import type { AppApi } from '../state';
import { ICON_PACK_IDS } from '../icons';

/** Switch the file icon theme and notify; centralised so state.ts and pickers stay in sync. */
export function switchIconTheme(app: AppApi, id: string): void {
  const cur = app.S.settings.fileIconTheme;
  const next = (ICON_PACK_IDS as readonly string[]).includes(id) || id === 'none' ? id : 'material';
  if (next === cur) return;
  app.applySettings({ fileIconTheme: next as AppApi['S']['settings']['fileIconTheme'] }, { persist: true });
}
