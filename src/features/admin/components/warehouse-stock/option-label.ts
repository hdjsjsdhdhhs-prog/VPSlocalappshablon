import type { Warehouse } from '@/domain/warehouses';

/** A line of the warehouse pickers in the «Пополнить» and «Перенести» windows: «Название · N шт.», a disabled one is marked. */
export const warehouseOptionLabel = (w: Pick<Warehouse, 'name' | 'isActive'>, quantity: number): string =>
  `${w.name} · ${quantity} шт.${w.isActive ? '' : ' · отключён'}`;
