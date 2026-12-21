import type { AppApi } from '../state';
import { isIconThemeId } from '../icons';

/** Switch the file icon theme and notify; centralised so state.ts and pickers stay in sync. */
export function switchIconTheme(app: AppApi, id: string): void {
  const cur = app.S.settings.fileIconTheme;
  const next = isIconThemeId(id) ? id : 'material';
  if (next === cur) return;
  app.applySettings({ fileIconTheme: next }, { persist: true });
}
