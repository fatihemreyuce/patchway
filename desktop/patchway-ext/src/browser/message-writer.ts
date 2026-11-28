import { QuickInputService } from '@theia/core/lib/browser';
import { ask, consent } from './dialogs.js';
import { inject, injectable } from '@theia/core/shared/inversify';
import { AGENTS, installedAgents } from '../common/agents.js';
import { WRITERS } from '../common/commit-writer.js';
import { GitFile } from '../common/git.js';
import { CommitWriter, Maintenance, WriterChoice } from '../common/protocol.js';
import { readSettings } from './settings-store.js';
import { tr } from '../common/i18n.js';

const CHOICE = 'patchway.commit.writer';
const AGREED = 'patchway.commit.agreed';
const CUSTOM = tr('Özel komut…');

export interface Selected { choice: WriterChoice; name: string }

/** Commit mesajını yazacak ajanı seçtirir, izin alır ve çalıştırır. */
@injectable()
export class MessageWriter {

    @inject(CommitWriter) protected readonly writer: CommitWriter;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(QuickInputService) protected readonly quickInput: QuickInputService;

    protected id: string | undefined;

    /** Son seçilen ajan veya komut. */
    get selected(): Selected | undefined {
        try {
            const saved = JSON.parse(window.localStorage.getItem(CHOICE) ?? 'null');
            return saved?.name && saved.choice ? saved : undefined;
        } catch {
            return undefined;
        }
    }

    select(selected: Selected): void {
        window.localStorage.setItem(CHOICE, JSON.stringify(selected));
    }

    /** Doğrudan kullanılacak seçim; her seferinde sorulacaksa tanımsız. */
    get preferred(): Selected | undefined {
        return readSettings().askWriter ? undefined : this.selected;
    }

    /** Kurulu ve mesaj yazabilen ajanlar ile özel komut arasından seçtirir. */
    async pick(): Promise<Selected | undefined> {
        const installed = installedAgents(await this.maintenance.commands(AGENTS.flatMap(agent => agent.commands)));
        const items: { label: string; description?: string; agent?: string }[] = AGENTS
            .filter(agent => installed[agent.id] && WRITERS[agent.id])
            .map(agent => ({ label: agent.name, description: installed[agent.id], agent: agent.id }));
        items.push({ label: CUSTOM, description: tr('isteği standart girdiden okuyan herhangi bir komut') });
        const picked = await this.quickInput.showQuickPick(items, { placeholder: tr('Commit mesajını hangi ajan yazsın?') });
        if (!picked) {
            return undefined;
        }
        let selected: Selected;
        if (picked.agent) {
            selected = { choice: { agent: picked.agent }, name: picked.label };
        } else {
            const command = await ask({
                tone: 'privacy', icon: 'terminal', title: tr('Mesaj yazan komut'), placeholder: tr('ör. opencode run'),
                ok: tr('Kullan'), okIcon: 'check', validate: input => !!input.trim(),
            });
            if (!command) {
                return undefined;
            }
            selected = { choice: { command: command.trim() }, name: command.trim().split(' ')[0] };
        }
        this.select(selected);
        return selected;
    }

    /** İlk kullanımda neyin nereye gideceği söylenir. Vazgeçilirse tanımsız döner. */
    async write(root: string, files: GitFile[], selected: Selected): Promise<string | undefined> {
        const key = `${AGREED}:${JSON.stringify(selected.choice)}`;
        if (!window.localStorage.getItem(key)) {
            const agreed = await consent({
                tone: 'privacy', icon: 'sparkle', title: tr('{0} mesajı yazsın mı?', selected.name), lead: tr('Bu işlem aboneliğinden harcar.'),
                facts: [
                    { icon: 'cloud-upload', title: tr('Giden: seçili dosyaların kod farkı'), text: tr('{0} aracılığıyla onun sağlayıcısına.', selected.name) },
                    { icon: 'folder', title: tr('Ajan boş bir klasörde çalışır'), text: tr('Projene dokunmaz.') },
                ],
                files: files.map(file => file.path), note: tr('.env ve anahtarlar gönderilmez'),
                remember: tr('{0} için bir daha sorma', selected.name), ok: tr('Gönder'), okIcon: 'send',
            });
            if (!agreed) {
                return undefined;
            }
            if (agreed.remember) {
                window.localStorage.setItem(key, '1');
            }
        }
        this.id = String(Date.now());
        try {
            return await this.writer.write(root, files, selected.choice, this.id);
        } finally {
            this.id = undefined;
        }
    }

    async cancel(): Promise<void> {
        if (this.id) {
            await this.writer.cancel(this.id);
        }
    }
}
