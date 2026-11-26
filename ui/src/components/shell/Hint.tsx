import { Tooltip } from 'radix-ui';
import type { ReactElement } from 'react';

export function Hint({ label, side = 'bottom', children }: { label: string; side?: 'bottom' | 'right'; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="hint" side={side} sideOffset={6}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
