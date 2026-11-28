import { ApplicationShell } from '@theia/core/lib/browser';
import { AGENTS, installedAgents } from '../common/agents.js';
import { Maintenance } from '../common/protocol.js';
import { AgentPanel, Target } from './agent-panel.js';
import { tr } from '../common/i18n.js';

/** İstek verilebilecek hedefler: kurulu ajanlar ve boş terminal. */
export async function targets(maintenance: Maintenance): Promise<Target[]> {
    const installed = installedAgents(await maintenance.commands(AGENTS.flatMap(agent => agent.commands)));
    return [
        ...AGENTS.filter(agent => installed[agent.id]).map(agent => ({ command: installed[agent.id], name: agent.name, logo: agent.id })),
        { name: tr('Boş terminal') },
    ];
}

/** Sağdaki ajan panelini açıp verir. */
export async function agentPanel(shell: ApplicationShell): Promise<AgentPanel> {
    const panel = shell.getWidgets('right').find((widget): widget is AgentPanel => widget instanceof AgentPanel);
    if (!panel) {
        throw new Error(tr('Ajan paneli bulunamadı.'));
    }
    await shell.revealWidget(AgentPanel.ID);
    return panel;
}
