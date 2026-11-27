import { FrontendApplicationContribution, LabelProviderContribution } from '@theia/core/lib/browser';
import URI from '@theia/core/lib/common/uri';
import { injectable } from '@theia/core/shared/inversify';
import { FileStatNode } from '@theia/filesystem/lib/browser/file-tree';
import { FileStat } from '@theia/filesystem/lib/common/files';
import { iconFor, ICONS } from '../../common/file-icons.js';

/** Ağaçta, sekmelerde ve hızlı aramada Patchway simgelerini kullanır. */
@injectable()
export class FileIconProvider implements LabelProviderContribution, FrontendApplicationContribution {

    initialize(): void {
        const style = document.createElement('style');
        style.textContent = Object.entries(ICONS).map(([key, body]) => {
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
            return `.pw-icon-${key}{background-image:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;
        }).join('\n');
        document.head.appendChild(style);
    }

    /** Theia'nın etkin simge teması her öğeyi sahiplenir; Patchway'inki onun üzerinde olmalı. */
    canHandle(element: object): number {
        return this.target(element) ? Number.MAX_SAFE_INTEGER - 512 : 0;
    }

    getIcon(element: object): string {
        const { uri, folder } = this.target(element)!;
        return `pw-icon pw-icon-${iconFor(uri.path.base, folder)}`;
    }

    /** Ağaç satırı, dosya bilgisi veya dosya adresi. */
    protected target(element: object): { uri: URI; folder: boolean } | undefined {
        const stat = FileStatNode.is(element) ? element.fileStat : element;
        if (FileStat.is(stat)) {
            return { uri: stat.resource, folder: stat.isDirectory };
        }
        return element instanceof URI && element.scheme === 'file' ? { uri: element, folder: false } : undefined;
    }
}
