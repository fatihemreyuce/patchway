import { QuickInputService } from '@theia/core/lib/browser';
import { ask, consent } from './dialogs.js';
import { inject, injectable } from '@theia/core/shared/inversify';
import { AGENTS, installedAgents } from '../common/agents.js';
import { WRITERS } from '../common/commit-writer.js';
import { CommitWriter, Maintenance, WriterChoice } from '../common/protocol.js';
import { Selected } from './message-writer.js';

const CUSTOM = 'Özel komut…';

/** Terminal açmadan, tek seferlik ve yazma yetkisi olmadan ajana soru sorar. */
@injectable()
export class Headless {

    @inject(CommitWriter) protected readonly writer: CommitWriter;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(QuickInputService) protected readonly quickInput: QuickInputService;

    /** Bu bilgisayarda kurulu ve arka planda çalışabilen ajanlar. */
    async agents(): Promise<Selected[]> {
        const installed = installedAgents(await this.maintenance.commands(AGENTS.flatMap(agent => agent.commands)));
        return AGENTS.filter(agent => installed[agent.id] && WRITERS[agent.id])
            .map(agent => ({ choice: { agent: agent.id }, name: agent.name }));
    }

    custom(command: string): Selected {
        const choice: WriterChoice = { command: command.trim() };
        return { choice, name: command.trim().split(' ')[0] };
    }

    async pick(placeholder: string): Promise<Selected | undefined> {
        const items: { label: string; selected?: Selected }[] = (await this.agents()).map(selected => ({ label: selected.name, selected }));
        items.push({ label: CUSTOM });
        const picked = await this.quickInput.showQuickPick(items, { placeholder });
        if (!picked || picked.selected) {
            return picked?.selected;
        }
        const command = await ask({
            tone: 'privacy', icon: 'terminal', title: 'Kendi komutun', lead: 'İsteği standart girdiden okuyan bir komut yaz.',
            placeholder: 'ör. opencode run', ok: 'Kullan', okIcon: 'check', validate: input => !!input.trim(),
        });
        return command ? this.custom(command) : undefined;
    }

    /** Her ajan ve amaç için, "bir daha sorma" seçilene kadar neyin nereye gideceği söylenir. */
    async consent(selected: Selected, purpose: string, shared: string, files?: string[]): Promise<boolean> {
        const key = `patchway.headless.agreed:${purpose}:${JSON.stringify(selected.choice)}`;
        if (window.localStorage.getItem(key)) {
            return true;
        }
        const own = 'command' in selected.choice;
        const agreed = await consent({
            tone: 'privacy', icon: 'sparkle', title: `${selected.name} çalışsın mı?`,
            lead: own ? 'Kendi komutun çalışacak.' : 'Bu işlem aboneliğinden harcar.',
            facts: [
                { icon: 'cloud-upload', title: `Giden: ${shared}`, text: `${selected.name} aracılığıyla onun sağlayıcısına.` },
                own ? { icon: 'warning', title: 'Komutun sınırlanamaz', text: 'Ne yapacağını Patchway denetleyemez.' }
                    : { icon: 'folder', title: 'Ajan boş bir klasörde çalışır', text: 'Projene dokunmaz.' },
            ],
            files, note: '.env ve anahtarlar gönderilmez', remember: `${selected.name} için bir daha sorma`, ok: 'Gönder', okIcon: 'send',
        });
        if (agreed?.remember) {
            window.localStorage.setItem(key, '1');
        }
        return !!agreed;
    }

    ask(prompt: string, selected: Selected, id: string): Promise<string> {
        return this.writer.ask(prompt, selected.choice, id);
    }

    cancel(id: string): Promise<void> {
        return this.writer.cancel(id);
    }
}
