import { CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { copyText } from '../copy-text';

/** `touch`: 44 px tall on a phone and tablet (a page that is checked for touch targets sets it; the others keep their size). */
export function CopyLinkButton({ url, label = 'Копировать ссылку', testId, touch = false }: { url: string; label?: string; testId?: string; touch?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={touch ? 'max-lg:h-11' : undefined}
      data-testid={testId}
      aria-label={`${label}: ${url}`}
      onClick={async () => {
        if (await copyText(url)) {
          setCopied(true);
          toast.success('Ссылка скопирована');
          window.setTimeout(() => setCopied(false), 1500);
        } else {
          toast.error('Не удалось скопировать. Выделите ссылку вручную.');
        }
      }}
    >
      {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      {copied ? 'Скопировано' : label}
    </Button>
  );
}
