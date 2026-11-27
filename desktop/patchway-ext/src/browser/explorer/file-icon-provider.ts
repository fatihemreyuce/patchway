import { FrontendApplicationContribution, LabelProviderContribution } from '@theia/core/lib/browser';
import URI from '@theia/core/lib/common/uri';
import { injectable } from '@theia/core/shared/inversify';
import { FileStatNode } from '@theia/filesystem/lib/browser/file-tree';
import { FileStat } from '@theia/filesystem/lib/common/files';
import { iconFor, ICONS } from '../../common/file-icons.js';
import { Logo, LOGOS } from '../../common/language-logos.js';

/** Ağaçta, sekmelerde ve hızlı aramada Patchway simgelerini kullanır. */
@injectable()
export class FileIconProvider implements LabelProviderContribution, FrontendApplicationContribution {

    initialize(): void {
        const style = document.createElement('style');
        const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
        const glyphs = Object.entries(ICONS).map(([key, body]) =>
            `.pw-icon-${key}{background-image:${url(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`)}}`);
        const logos = Object.entries<Logo>(LOGOS).map(([key, logo]) => logo.mono
            ? `.pw-icon-${key}{background-color:var(--theia-foreground);mask:${url(logo.svg)} center/contain no-repeat}`
            : `.pw-icon-${key}{background-image:${url(logo.svg)}}`);
        style.textContent = [...glyphs, ...logos].join('\n');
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
