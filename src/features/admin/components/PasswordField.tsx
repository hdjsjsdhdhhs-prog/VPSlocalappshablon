import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';
import { useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * A password field: the label above, a 44 px field with a 16 px font (iOS does not zoom), the toggle «Показывать символы» inside it
 * on the right, the error under it. The toggle is a switch button (`aria-pressed`) whose name never changes and never contains the
 * word of the field's own label, so a lookup of the field by its label finds exactly one element.
 *
 * Two fields can share one toggle: the first one keeps it and reports its state (`visible` / `onVisibleChange`), the second takes
 * the state as `visible` and has `showToggle={false}`; `controls` lists the ids the toggle switches.
 */
export function PasswordField({
  id,
  label,
  error,
  showToggle = true,
  visible,
  onVisibleChange,
  controls,
  input,
}: {
  id: string;
  label: string;
  error?: string;
  showToggle?: boolean;
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  /** Ids of every field the toggle shows or hides (default: this one). */
  controls?: readonly string[];
  /** Props of the input itself (`register()` of react-hook-form, `value`/`onChange`, `autoComplete`…); `id` and `type` are the field's. */
  input?: Omit<ComponentProps<'input'>, 'id' | 'type'>;
}) {
  const [ownVisible, setOwnVisible] = useState(false);
  const shown = visible ?? ownVisible;
  const errorId = `${id}-error`;
  const describedBy = [input?.['aria-describedby'], error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          {...input}
          id={id}
          type={shown ? 'text' : 'password'}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className={cn('h-11 text-base md:text-base', showToggle && 'pr-12', input?.className)}
        />
        {showToggle && (
          <Button
            type="button"
            variant="ghost"
            className="absolute top-0 right-0 size-11 px-0 text-muted-foreground hover:text-foreground"
            aria-label="Показывать символы"
            aria-pressed={shown}
            aria-controls={(controls ?? [id]).join(' ')}
            onClick={() => {
              setOwnVisible(!shown);
              onVisibleChange?.(!shown);
            }}
          >
            {shown ? <EyeSlashIcon aria-hidden className="size-5" /> : <EyeIcon aria-hidden className="size-5" />}
          </Button>
        )}
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive-text">
          {error}
        </p>
      )}
    </div>
  );
}
