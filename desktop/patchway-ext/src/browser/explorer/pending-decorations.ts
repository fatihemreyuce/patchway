import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Decoration, DecorationsProvider, DecorationsService } from '@theia/core/lib/browser/decorations-service';
import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TasksService } from '../tasks-service.js';
import { ForbiddenService } from '../forbidden-service.js';
import { tr } from '../../common/i18n.js';

/** Ajanın değiştirip henüz karar vermediğin dosyalar (ve klasörleri) ağaçta teyel işareti taşır. */
@injectable()
export class PendingDecorations implements DecorationsProvider, FrontendApplicationContribution {

    @inject(DecorationsService) protected readonly decorations: DecorationsService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ForbiddenService) protected readonly zone: ForbiddenService;

    protected readonly changed = new Emitter<URI[] | undefined>();
    readonly onDidChange = this.changed.event;
    protected pending = new Map<string, URI>();

    onStart(): void {
        this.decorations.registerDecorationsProvider(this);
        this.tasks.onDidChange(() => this.update());
        // Kural değişince ağacın tamamı yeniden süslenir.
        this.zone.onDidChange(() => this.changed.fire(undefined));
        this.update();
    }

    protected update(): void {
        const state = this.tasks.state;
        const next = new Map<string, URI>();
        if (state.kind === 'connected') {
            for (const review of Object.values(state.reviews)) {
                for (const file of review.files.filter(f => !f.decision && f.kind !== 'deleted')) {
                    const uri = this.tasks.root!.resolve(file.path);
                    next.set(uri.toString(), uri);
                }
            }
        }
        const changed = [...new Map([...this.pending, ...next]).entries()]
            .filter(([key]) => this.pending.has(key) !== next.has(key)).map(([, uri]) => uri);
        this.pending = next;
        if (changed.length) {
            this.changed.fire(changed);
        }
    }

    provideDecorations(uri: URI): Decoration | undefined {
        const path = this.zone.root?.relative(uri)?.toString();
        if (path && !this.pending.has(uri.toString()) && this.zone.rules.some(rule => rule.replace(/\/$/, '') === path)) {
            return { letter: '⊘', colorId: 'list.errorForeground', tooltip: tr('Yasak bölgede') };
        }
        return this.pending.has(uri.toString())
            ? { letter: '●', colorId: 'list.warningForeground', tooltip: tr('Ajan değiştirdi, karar bekliyor'), bubble: true }
            : undefined;
    }
}
