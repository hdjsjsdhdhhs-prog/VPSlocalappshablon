import { CaretRightIcon, CheckCircleIcon, CircleIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { shopBasePath } from '../shell/sections';
import { isGettingStartedVisible, type GettingStarted } from './hub-status';

/**
 * «Начало работы: N из M»: one card, one row per step, only while something is left to do (it closes by itself).
 * Done steps keep their link but are dimmed and ticked.
 */
export function GettingStartedCard({ slug, progress }: { slug: string; progress: GettingStarted }) {
  if (!isGettingStartedVisible(progress)) return null;
  const left = progress.steps.filter((s) => !s.done).map((s) => s.short);
  const base = shopBasePath(slug);
  return (
    <section data-testid="hub-getting-started" aria-labelledby="hub-getting-started-title" className="rounded-xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="hub-getting-started-title" className="text-base font-semibold">
          Начало работы: {progress.done} из {progress.total}
        </h2>
        <p className="text-[13px] text-muted-foreground lg:hidden">Осталось: {left.join(', ')}</p>
        <p className="hidden text-[13px] text-muted-foreground lg:block">Закроется, когда всё готово</p>
      </div>
      <ul className="mt-2">
        {progress.steps.map((step) => (
          <li key={step.key}>
            <Link
              to={`${base}/${step.to}`}
              data-testid={`getting-started-${step.key}`}
              data-done={step.done}
              className="-mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              {step.done ? (
                <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0 text-success" />
              ) : (
                <CircleIcon aria-hidden className="size-5 shrink-0" />
              )}
              <span className={cn('min-w-0 flex-1 text-sm', step.done ? 'text-muted-foreground' : 'font-medium')}>
                {step.label}
                {step.done && <span className="sr-only"> — готово</span>}
              </span>
              {!step.done && <CaretRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
