import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager, EditorWidget } from '@theia/editor/lib/browser';
import { MonacoEditor } from '@theia/monaco/lib/browser/monaco-editor';
import { Task } from '../common/events.js';
import { Hunk } from '../common/hunks.js';
import { locateHunks } from '../common/inline.js';
import { ReviewActions } from './review-actions.js';
import { ReviewedFile, ReviewService } from './review-service.js';
import { TasksService } from './tasks-service.js';

const LINE = 19;
const TOOLBAR = 28;

/** Karar bekleyen bölümleri editördeki kodun üstünde gösterir: eski satırlar, Geri al ve Tut. */
@injectable()
export class InlineReview implements FrontendApplicationContribution {

    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(ReviewActions) protected readonly actions: ReviewActions;

    /** Her editöre eklenen bölgeleri kaldıran işlev. */
    protected readonly shown = new Map<EditorWidget, () => void>();
    protected readonly versions = new WeakMap<EditorWidget, number>();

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
        if (!found || !texts) {
            return;
        }
        const control = (widget.editor as MonacoEditor).getControl();
        const decided = found.file.hunks;
        const reverted = new Set(texts.hunks.map((_, i) => i).filter(i => decided[i] === 'reverted'));
        const waiting = texts.hunks.map((_, i) => i).filter(i => !decided[i]);
        const located = locateHunks(control.getValue(), texts.after, texts.hunks, reverted, waiting);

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
        label.textContent = `Ajanın değişikliği · satır ${line}`;
        const root = this.tasks.root!;
        const button = (text: string, run: () => Promise<unknown>) => {
            const element = document.createElement('button');
            element.type = 'button';
            element.textContent = text;
            // Editör tıklamayı imleç taşımaya çevirmesin.
            element.addEventListener('mousedown', event => event.stopPropagation());
            element.addEventListener('click', () => this.actions.act(run));
            return element;
        };
        bar.append(label,
            button('Geri al', () => this.review.revertHunk(root, task, file, index, this.actions.ask(file.path))),
            button('Tut', () => this.review.keepHunk(root, task, file, index)));
        const removed = document.createElement('pre');
        removed.style.lineHeight = `${LINE}px`;
        removed.textContent = hunk.removed.map(text => text.replace(/\r?\n$/, '')).join('\n');
        removed.hidden = !hunk.removed.length;
        node.append(bar, removed);
        return node;
    }
}
