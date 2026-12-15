import { ArrowUpRightIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { sectionHref, type AdminSection } from '../shell/sections';
import type { SectionStatusState } from './hub-status';
import { StatusChipFor } from './StatusChip';

/**
 * A tile of the hub (design spec §4.1): the whole tile is one link, read as «Название. Статус». «Заказы» and «Товары»
 * are the dominant ones. The arrow's place is reserved, so showing it on hover moves nothing.
 */
export function HubTile({ slug, section, state, dominant }: { slug: string; section: AdminSection; state: SectionStatusState; dominant: boolean }) {
  const Icon = section.icon;
  const secondary = state.kind === 'ready' ? state.status.secondary : undefined;
  return (
    <Link
      to={sectionHref(slug, section)}
      data-testid={`hub-tile-${section.key}`}
      data-dominant={dominant}
      className={cn(
        'group flex min-w-0 flex-col justify-between gap-4 rounded-xl border bg-card p-4 shadow-[inset_0_1px_0_var(--tile-highlight)] md:p-5',
        'transition-[border-color,transform,background-color] duration-150 ease-out hover:-translate-y-px hover:border-foreground/30 active:translate-y-0 active:bg-accent',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden',
        // Two columns up to 1024, four from it. The dominant tiles always take two columns (the whole row on a phone). The
        // regular ones take one; on two columns an odd one out (the last child, when it sits in an odd place) takes both.
        dominant ? 'col-span-2 min-h-[168px] bg-[image:var(--tile-sheen)]' : 'col-span-1 min-h-[132px] max-lg:[&:last-child:nth-child(odd)]:col-span-2',
      )}
    >
      <span className="flex items-start justify-between">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-lg border bg-muted">
          <Icon weight="duotone" className="size-6" />
        </span>
        <ArrowUpRightIcon aria-hidden className="size-4 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className="block min-w-0 space-y-1">
        <span className={cn('block font-semibold break-words', dominant ? 'text-xl' : 'text-lg')}>
          {section.label}
          <span className="sr-only">. </span>
        </span>
        <span className="line-clamp-2 block text-[13px] text-muted-foreground">{section.description}</span>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <StatusChipFor state={state} />
        {secondary && <span className="text-[13px] text-muted-foreground">{secondary}</span>}
      </span>
    </Link>
  );
}
