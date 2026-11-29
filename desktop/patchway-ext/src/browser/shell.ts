import { PLATFORM } from '../common/platform.js';
import { tr } from '../common/i18n.js';
import { readSettings } from './settings-store.js';

/*
 * Kısa istemde uzun yol yerine yalnızca klasör adı görünür. Kullanıcının profilinde kendi istemi
 * varsa (ör. oh-my-posh) ona dokunulmaz. Yalnızca PowerShell'de uygulanır.
 */
const PROMPT = "if ((Get-Command prompt).Definition -match 'ExecutionContext\\.SessionState\\.Path\\.CurrentLocation') " +
    "{ function global:prompt { (Split-Path -Leaf (Get-Location)) + ' ' + [char]0x203A + ' ' } }";

/** Sekmelerde görünen kabuk adı. */
export const SHELL_NAME = PLATFORM === 'windows' ? 'PowerShell' : tr('Terminal');

/**
 * Patchway'in açtığı her terminalin ortak ayarı; terminal açılırken okunur. macOS ve Linux'ta
 * kullanıcının kendi kabuğu (`SHELL`) açılır.
 */
export const shellOptions = () => ({
    env: { COLORFGBG: document.body.classList.contains('vs') ? '0;15' : '15;0' },
    ...PLATFORM === 'windows' ? {
        shellPath: 'powershell.exe',
        shellArgs: readSettings().shortPrompt ? ['-NoLogo', '-NoExit', '-Command', PROMPT] : ['-NoLogo'],
    } : {},
    useServerTitle: false,
});
