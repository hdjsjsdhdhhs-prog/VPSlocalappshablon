import { Badge } from '@/components/ui/badge';

export function ShopModeBadge({ mode }: { mode: string }) {
  return <Badge variant={mode === 'live' ? 'default' : 'secondary'}>{mode === 'live' ? 'Опубликован' : 'Предпросмотр'}</Badge>;
}
