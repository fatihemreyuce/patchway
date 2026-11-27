/*
 * Telif yazısı olmadan açılır ve uzun yol yerine yalnızca klasör adı görünür. Kullanıcının
 * profilinde kendi istemi varsa (ör. oh-my-posh) ona dokunulmaz.
 */
const PROMPT = "if ((Get-Command prompt).Definition -match 'ExecutionContext\\.SessionState\\.Path\\.CurrentLocation') " +
    "{ function global:prompt { (Split-Path -Leaf (Get-Location)) + ' ' + [char]0x203A + ' ' } }";

/** Patchway'in açtığı her PowerShell terminalinin ortak ayarı. */
export const POWERSHELL = {
    shellPath: 'powershell.exe',
    shellArgs: ['-NoLogo', '-NoExit', '-Command', PROMPT],
    useServerTitle: false,
};
