import { readSettings } from './settings-store.js';

/*
 * Kısa istemde uzun yol yerine yalnızca klasör adı görünür. Kullanıcının profilinde kendi istemi
 * varsa (ör. oh-my-posh) ona dokunulmaz.
 */
const PROMPT = "if ((Get-Command prompt).Definition -match 'ExecutionContext\\.SessionState\\.Path\\.CurrentLocation') " +
    "{ function global:prompt { (Split-Path -Leaf (Get-Location)) + ' ' + [char]0x203A + ' ' } }";

/** Patchway'in açtığı her PowerShell terminalinin ortak ayarı; terminal açılırken okunur. */
export const powershell = () => ({
    env: { COLORFGBG: document.body.classList.contains('vs') ? '0;15' : '15;0' },
    shellPath: 'powershell.exe',
    shellArgs: readSettings().shortPrompt ? ['-NoLogo', '-NoExit', '-Command', PROMPT] : ['-NoLogo'],
    useServerTitle: false,
});
