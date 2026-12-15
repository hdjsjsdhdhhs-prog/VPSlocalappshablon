import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { PublicWarehouse } from '@/domain/warehouses';
import { FullScreen } from './FullScreen';
import { WarehouseRadioGroup } from './WarehouseRadioGroup';

/**
 * The full screen shown INSTEAD of any page of the shop while the buyer has not chosen a warehouse (two or more are active).
 * It is not a window: there is nothing to close, so nobody can stay without a warehouse. The first warehouse is chosen in
 * advance, «Продолжить» is always active, and it stays at the bottom edge (above the safe area) while the list scrolls.
 */
export function WarehouseChoiceScreen({ warehouses, onContinue }: { warehouses: readonly PublicWarehouse[]; onContinue: (id: string) => void }) {
  const [picked, setPicked] = useState(warehouses[0]?.id ?? '');
  return (
    <FullScreen data-testid="warehouse-choice">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 pt-[calc(var(--safe-top)+2rem)] pb-4">
        <h1 id="warehouse-choice-title" className="text-2xl font-semibold tracking-tight">
          Выберите склад
        </h1>
        <p className="mt-2 mb-5 text-sm text-balance text-muted-foreground">Покажем товары, которые есть в наличии именно там.</p>
        <WarehouseRadioGroup
          warehouses={warehouses}
          value={picked}
          onSelect={setPicked}
          onCommit={onContinue}
          commitOn="enter"
          labelledBy="warehouse-choice-title"
        />
      </div>
      <div
        className="sticky bottom-0 z-10 bg-linear-to-t from-background from-65% to-transparent px-4 pt-6 pb-[max(1rem,var(--safe-bottom))]"
        data-testid="warehouse-choice-footer"
      >
        <div className="mx-auto max-w-3xl">
          <Button size="lg" className="h-12 w-full rounded-(--sf-radius-pill) text-base" onClick={() => onContinue(picked)} data-testid="warehouse-continue">
            Продолжить
          </Button>
        </div>
      </div>
    </FullScreen>
  );
}

/** The shape of the choice screen while the warehouses load: the title and three cards of the final height. */
export function WarehouseChoiceSkeleton() {
  return (
    <FullScreen role="status" aria-label="Загрузка складов" data-testid="warehouse-choice-loading">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 pt-[calc(var(--safe-top)+2rem)] pb-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-3 mb-5 h-4 w-3/4" />
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-(--sf-radius-card)" />
          ))}
        </div>
      </div>
    </FullScreen>
  );
}
