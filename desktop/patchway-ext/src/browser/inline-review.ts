import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager, EditorWidget } from '@theia/editor/lib/browser';
import { MonacoEditor } from '@theia/monaco/lib/browser/monaco-editor';
import { Task } from '../common/events.js';
import { Hunk } from '../common/hunks.js';
import { labelFor } from '../common/shortcuts.js';
import { Located, locateHunks, nearest, neighbour } from '../common/inline.js';
import { ReviewActions } from './review-actions.js';
import { ReviewedFile, ReviewService } from './review-service.js';
import { SendToAgent } from './send-to-agent.js';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';

const LINE = 19;
const TOOLBAR = 28;

/** Karar bekleyen bölümleri editördeki kodun üstünde gösterir: eski satırlar, Geri al ve Tut. */
@injectable()
export class InlineReview implements FrontendApplicationContribution {

    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(ReviewActions) protected readonly actions: ReviewActions;
    @inject(SendToAgent) protected readonly agent: SendToAgent;

    /** Her editöre eklenen bölgeleri kaldıran işlev. */
    protected readonly shown = new Map<EditorWidget, () => void>();
    protected readonly versions = new WeakMap<EditorWidget, number>();
    /** Her editörde şu an gösterilen değişiklikler. */
    protected readonly places = new WeakMap<EditorWidget, { task: Task; file: ReviewedFile; hunks: Hunk[]; located: Located[] }>();

    /** Odaktaki editörün değişiklikleri ve imlecin satırı. */
    protected cursor() {
        const widget = this.editors.currentEditor;
        const place = widget && this.places.get(widget);
        const control = widget?.editor instanceof MonacoEditor ? widget.editor.getControl() : undefined;
        return place && control ? { ...place, control, line: control.getPosition()?.lineNumber ?? 1 } : undefined;
    }

    /** İmleci sıradaki veya önceki değişikliğe götürür. */
    step(direction: 1 | -1): void {
        const at = this.cursor();
        const target = at && neighbour(at.located, at.line, direction);
        if (target) {
            at.control.setPosition({ lineNumber: target.line, column: 1 });
            at.control.revealLineInCenter(target.line);
        }
    }

    /** İmleçteki değişikliği tutar veya geri alır. */
    async decide(action: 'keep' | 'revert'): Promise<void> {
        const at = this.cursor();
        const target = at && nearest(at.located, at.line);
        if (!target) {
            return;
        }
        const root = this.tasks.root!;
        await this.actions.act(() => action === 'keep'
            ? this.review.keepHunk(root, at.task, at.file, target.index)
            : this.review.revertHunk(root, at.task, at.file, target.index, this.actions.ask(at.file.path)));
    }

    async note(): Promise<void> {
        const at = this.cursor();
        const target = at && nearest(at.located, at.line);
        if (target) {
            const added = Math.max(at.hunks[target.index].added.length, 1);
            await this.agent.note(at.file.path, { from: target.line, to: target.line + added - 1 });
        }
    }

    onStart(): void {
        this.editors.all.forEach(widget => this.watch(widget));
        this.editors.onCreated(widget => this.watch(widget));
        this.tasks.onDidChange(() => this.editors.all.forEach(widget => this.render(widget)));
    }

    protected watch(widget: EditorWidget): void {
        const editor = widget.editor;
        if (!(editor instanceof MonacoEditor)) {
            return;
        }
        let timer: number | undefined;
        const change = editor.getControl().onDidChangeModelContent(() => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => this.render(widget), 250);
        });
        widget.disposed.connect(() => {
            change.dispose();
            window.clearTimeout(timer);
            this.shown.delete(widget);
        });
        this.render(widget);
    }

    /** Dosyaya dokunan en yeni görevin karar bekleyen kaydı. */
    protected find(widget: EditorWidget): { task: Task; file: ReviewedFile } | undefined {
        const state = this.tasks.state;
        if (state.kind !== 'connected' || widget.editor.uri.scheme !== 'file') {
            return undefined;
        }
        const path = this.tasks.root!.relative(widget.editor.uri)?.toString();
        for (const task of state.tasks) {
            const file = state.reviews[task.id]?.files.find(candidate => candidate.path === path);
            if (file) {
                return !file.decision && file.kind === 'modified' ? { task, file } : undefined;
            }
        }
        return undefined;
    }

    protected async render(widget: EditorWidget): Promise<void> {
        const version = (this.versions.get(widget) ?? 0) + 1;
        this.versions.set(widget, version);
        const found = this.find(widget);
        const texts = found && await this.review.texts(this.tasks.root!, found.file).catch(() => undefined);
        // Okuma sürerken yeni bir çizim istendiyse bu sonuç eskidir.
        if (widget.isDisposed || this.versions.get(widget) !== version) {
            return;
        }
        this.shown.get(widget)?.();
        this.shown.delete(widget);
        this.places.delete(widget);
        if (!found || !texts) {
            return;
        }
        const control = (widget.editor as MonacoEditor).getControl();
        const decided = found.file.hunks;
        const reverted = new Set(texts.hunks.map((_, i) => i).filter(i => decided[i] === 'reverted'));
        const waiting = texts.hunks.map((_, i) => i).filter(i => !decided[i]);
        const located = locateHunks(control.getValue(), texts.after, texts.hunks, reverted, waiting);

        this.places.set(widget, { task: found.task, file: found.file, hunks: texts.hunks, located });
        const marks = control.createDecorationsCollection(located.flatMap(({ index, line }) => {
            const added = texts.hunks[index].added.length;
            return added ? [{
                range: { startLineNumber: line, startColumn: 1, endLineNumber: line + added - 1, endColumn: 1 },
                options: { isWholeLine: true, className: 'pw-line-added' },
            }] : [];
        }));
        const zones: string[] = [];
        control.changeViewZones(accessor => {
            for (const { index, line } of located) {
                const hunk = texts.hunks[index];
                zones.push(accessor.addZone({
                    afterLineNumber: line - 1,
                    heightInPx: TOOLBAR + hunk.removed.length * LINE,
                    domNode: this.zone(found.task, found.file, hunk, index, line),
                    suppressMouseDown: false,
                }));
            }
        });
        this.shown.set(widget, () => {
            marks.clear();
            control.changeViewZones(accessor => zones.forEach(id => accessor.removeZone(id)));
        });
    }

    protected zone(task: Task, file: ReviewedFile, hunk: Hunk, index: number, line: number): HTMLElement {
        const node = document.createElement('div');
        node.className = 'pw-inline';
        const bar = document.createElement('div');
        bar.className = 'pw-inline-bar';
        const label = document.createElement('span');
        label.textContent = tr('Ajanın değişikliği · satır {0}', line);
        const root = this.tasks.root!;
        const button = (text: string, click: () => void) => {
            const element = document.createElement('button');
            element.type = 'button';
            element.textContent = text;
            const shortcut = { 'Not yaz': 'patchway.review.note', 'Geri al': 'patchway.review.revert', 'Tut': 'patchway.review.keep' } as const;
            element.title = `${text} (${labelFor(shortcut[text as keyof typeof shortcut])})`;
            // Editör tıklamayı imleç taşımaya çevirmesin.
            element.addEventListener('mousedown', event => event.stopPropagation());
            element.addEventListener('click', click);
            return element;
        };
        const lines = { from: line, to: line + Math.max(hunk.added.length, 1) - 1 };
        bar.append(label,
            // Not yazmak karar vermez; diğer düğmeleri kilitlemez.
            button(tr('Not yaz'), () => this.agent.note(file.path, lines)),
            button(tr('Geri al'), () => this.actions.act(() => this.review.revertHunk(root, task, file, index, this.actions.ask(file.path)))),
            button(tr('Tut'), () => this.actions.act(() => this.review.keepHunk(root, task, file, index))));
        const removed = document.createElement('pre');
        removed.style.lineHeight = `${LINE}px`;
        removed.textContent = hunk.removed.map(text => text.replace(/\r?\n$/, '')).join('\n');
        removed.hidden = !hunk.removed.length;
        node.append(bar, removed);
        return node;
    }
}
