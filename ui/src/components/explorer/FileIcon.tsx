import { File, FlaskConical, Folder, FolderOpen, Image } from 'lucide-react';
import { SiNpm, SiReact, SiTypescript, SiVite } from 'react-icons/si';
import { VscJson } from 'react-icons/vsc';

export function FileIcon({ name, folder, open }: { name: string; folder?: boolean; open?: boolean }) {
  const props = { size: 15, className: 'file-icon', 'aria-hidden': true } as const;
  if (folder) {
    const Icon = open ? FolderOpen : Folder;
    return <Icon {...props} data-tone={name === 'src' ? 'source' : 'folder'} />;
  }
  if (name === 'package.json') return <SiNpm {...props} data-tone="npm" />;
  if (name.startsWith('vite.config')) return <SiVite {...props} data-tone="vite" />;
  if (/\.test\.tsx?$/.test(name)) return <FlaskConical {...props} data-tone="test" />;
  if (name.endsWith('.tsx')) return <SiReact {...props} data-tone="react" />;
  if (name.endsWith('.ts')) return <SiTypescript {...props} data-tone="ts" />;
  if (name.endsWith('.json')) return <VscJson {...props} data-tone="json" />;
  if (/\.(svg|png|jpe?g)$/.test(name)) return <Image {...props} data-tone="folder" />;
  return <File {...props} data-tone="folder" />;
}
