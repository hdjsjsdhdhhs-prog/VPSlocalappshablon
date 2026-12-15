import { shortWarehouseName, WAREHOUSE_NAME_SHORT_MAX } from './short-name';

/** The longest warehouse name shown inside the sentence (the server allows 60; the sentence must stay one short paragraph). */
export const EMPTY_NAME_MAX = WAREHOUSE_NAME_SHORT_MAX;

/**
 * The description of an empty catalog at a warehouse (the home page, no search): says WHERE nothing was found and what to do.
 * `inCategory`: the buyer looks at one category — «таких товаров», otherwise «ничего».
 */
export function emptyAtWarehouseText(warehouseName: string, inCategory: boolean): string {
  const name = shortWarehouseName(warehouseName);
  return inCategory
    ? `На складе «${name}» пока нет таких товаров. Выберите другой склад.`
    : `На складе «${name}» пока ничего нет. Выберите другой склад.`;
}
