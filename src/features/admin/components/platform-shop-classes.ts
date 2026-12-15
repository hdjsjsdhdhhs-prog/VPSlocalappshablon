/**
 * The shell of «Все магазины платформы» (one markup, two looks). Below 1024 the list is a column of separate cards
 * (the frame and the inner highlight of a tile of «Мои магазины»); from 1024 — rows inside one frame with a line between
 * them, as it always was. The card and its skeleton share these classes, so the loading state has the card's shape.
 */
export const PLATFORM_LIST = 'flex flex-col gap-3 lg:gap-0 lg:rounded-lg lg:border lg:bg-card';

export const PLATFORM_ROW =
  'flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 shadow-[inset_0_1px_0_var(--tile-highlight)] ' +
  'lg:flex-row lg:items-center lg:gap-3 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:bg-transparent lg:shadow-none lg:last:border-b-0';
 
/** Dialog of the platform page on a phone: never taller than the window, scrolls inside itself; the actions stay reachable above the home indicator. */ 
export const DIALOG_SCROLL = 'max-h-[calc(100dvh-2rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]'; 
