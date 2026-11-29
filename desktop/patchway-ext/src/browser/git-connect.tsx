import * as React from '@theia/core/shared/react';
import { validRepositoryName } from '../common/github.js';
import { GitHubRepository } from '../common/protocol.js';
import { tr } from '../common/i18n.js';
import { PLATFORM } from '../common/platform.js';

/** GitHub logosu. */
const MARK = <svg className="pw-github" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 .2a8 8 0 0 0-2.5 15.6c.4.1.5-.2.5-.4v-1.5c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.3 1.9.9 2.4.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.600.8-2.100-.1-.2-.4-1 .1-2.100 0 0 .7-.2 2.200.8a7.500 7.500 0 0 1 4 0c1.500-1 2.200-.8 2.200-.8.4 1.100.2 1.900.1 2.100.5.6.8 1.300.8 2.100 0 3.100-1.900 3.700-3.700 3.900.3.300.6.8.6 1.500v2.200c0 .2.100.5.6.4A8 8 0 0 0 8 .2z" />
</svg>;

export interface ConnectProps {
    /** `undefined` kimlik yöneticisi yoktur; boş liste giriş yapılmamıştır. */
    accounts: string[] | undefined | 'loading';
    account: string | undefined;
    name: string;
    isPrivate: boolean;
    busy: boolean;
    signingIn: boolean;
    onAccount(account: string): void;
    onName(name: string): void;
    onPrivate(value: boolean): void;
    onLogin(): void;
    onCreate(): void;
    onPick(): void;
    onAddress(): void;
}

/** Uzak deposu olmayan projede gösterilen kart: giriş, yeni depo veya var olanı bağlama. */
export function ConnectCard(props: ConnectProps): React.ReactElement {
    const { accounts, account, name, isPrivate, busy, signingIn } = props;
    const signedIn = Array.isArray(accounts) && accounts.length > 0;
    const valid = validRepositoryName(name);
    return <section className="pw-connect" aria-label={tr('GitHub’a bağla')}>
        <header>
            {MARK}
            <div>
                <h3>{tr('GitHub’da yayınla')}</h3>
                {signedIn
                    ? accounts.length > 1
                        ? <select aria-label={tr('GitHub hesabı')} value={account} onChange={event => props.onAccount(event.target.value)}>
                            {accounts.map(item => <option key={item}>{item}</option>)}
                        </select>
                        : <p><i aria-hidden="true" />{account}{' '}{tr('olarak girildi')}</p>
                    : <p>{tr('Bu proje henüz yalnızca bilgisayarında.')}</p>}
            </div>
        </header>
        {accounts === 'loading' ? <p className="pw-connect-note">{tr('Hesap kontrol ediliyor…')}</p>
            : !signedIn ? <React.Fragment>
                {accounts === undefined
                    ? <p className="pw-connect-note">{PLATFORM === 'windows' ? tr('Giriş için Git Credential Manager gerekli; Git for Windows ile birlikte gelir.')
                        : tr('Giriş için Git Credential Manager gerekli; kurduktan sonra yeniden dene.')}</p>
                    : <React.Fragment>
                        <button className="pw-connect-main" disabled={busy || signingIn} onClick={props.onLogin}>
                            {signingIn ? tr('Tarayıcıda girişi tamamla…') : tr('GitHub ile giriş yap')}
                        </button>
                        <p className="pw-connect-note">{tr('Giriş tarayıcında açılır; parolan Patchway’e verilmez.')}</p>
                    </React.Fragment>}
            </React.Fragment> : <React.Fragment>
                <label className="pw-connect-name">
                    <span>{account} /</span>
                    <input value={name} spellCheck={false} aria-label={tr('Depo adı')} aria-invalid={!valid}
                        onChange={event => props.onName(event.target.value)}
                        onKeyDown={event => event.key === 'Enter' && valid && !busy && props.onCreate()} />
                </label>
                <div className="pw-connect-visibility" role="radiogroup" aria-label={tr('Görünürlük')}>
                    {([[true, 'lock', tr('Gizli'), tr('Yalnızca sen')], [false, 'globe', tr('Herkese açık'), tr('Herkes görür')]] as const)
                        .map(([value, icon, title, note]) => <button key={title} role="radio" aria-checked={isPrivate === value}
                            onClick={() => props.onPrivate(value)}>
                            <span className={`codicon codicon-${icon}`} aria-hidden="true" />
                            <b>{title}</b><small>{note}</small>
                        </button>)}
                </div>
                <button className="pw-connect-main" disabled={busy || !valid} onClick={props.onCreate}>
                    {busy ? tr('Oluşturuluyor…') : tr('Depo oluştur ve bağla')}
                </button>
            </React.Fragment>}
        <footer>
            {signedIn && <button onClick={props.onPick} disabled={busy}>{tr('Var olan depoyu seç')}</button>}
            <button onClick={props.onAddress} disabled={busy}>{tr('Adresi elle gir')}</button>
        </footer>
    </section>;
}

export const repositoryItems = (repositories: GitHubRepository[]) => repositories.map(repository =>
    ({ label: repository.name, description: repository.private ? 'gizli' : tr('herkese açık'), url: repository.url }));
