import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAdminShop } from '../admin-context';
import { updateShopSettings } from '../api';
import {
  buildFulfillmentPatch,
  fulfillmentFormFromShop,
  hasNoFulfillment,
  isFulfillmentFormDirty,
  PICKUP_INSTRUCTIONS_MAX,
  type FulfillmentFormState,
} from '../fulfillment-form';
import { refreshShopQueries, settingsSaveHint } from '../form-utils';
import { useSaveBar } from '../save-bar';
import { WarehousesCard } from '../warehouses/WarehousesCard';

/** «Склады и получение»: how a buyer can receive an order. Saves `delivery_enabled`, `pickup_enabled`, `pickup_instructions`. */
export function FulfillmentPage() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  // The first values come from the stored row; «dirty» is always judged against the CURRENT stored row (below).
  const [initial] = useState(() => fulfillmentFormFromShop(shop));
  const [fulfillment, setFulfillment] = useState(initial);
  const noFulfillment = hasNoFulfillment(fulfillment);

  const saved = useMemo(() => fulfillmentFormFromShop(shop), [shop]);
  const dirty = isFulfillmentFormDirty(fulfillment, saved);

  const applyForm = (f: FulfillmentFormState) => setFulfillment(f);

  // Validation and its message are `buildFulfillmentPatch`'s; both ways off is allowed (the page only warns).
  const saveFulfillment = async () => {
    const stored = await updateShopSettings(shop.id, buildFulfillmentPatch(fulfillment));
    // Show what was actually stored (trimmed instructions), so the page is clean again.
    applyForm(fulfillmentFormFromShop(stored));
    await refreshShopQueries(qc, shop.slug);
  };

  useSaveBar({
    dirty,
    onSave: saveFulfillment,
    onReset: () => applyForm(saved),
    saveLabel: 'Сохранить',
    hint: settingsSaveHint(shop.mode),
  });

  return (
    <div className="space-y-6">
      <Card data-testid="settings-fulfillment">
        <CardHeader><CardTitle>Способы получения</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Что покупатель может выбрать при оформлении заказа. Сервер принимает только включённые способы.
          </p>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm max-lg:min-h-11">
              <Switch
                checked={fulfillment.delivery_enabled}
                onCheckedChange={(v) => setFulfillment({ ...fulfillment, delivery_enabled: v })}
                data-testid="settings-delivery"
              />
              Доставка (покупатель указывает адрес)
            </label>
            <label className="flex items-center gap-2 text-sm max-lg:min-h-11">
              <Switch
                checked={fulfillment.pickup_enabled}
                onCheckedChange={(v) => setFulfillment({ ...fulfillment, pickup_enabled: v })}
                data-testid="settings-pickup"
              />
              Самовывоз
            </label>
          </div>
          {noFulfillment && (
            <Alert variant="destructive" data-testid="settings-fulfillment-warning">
              <AlertDescription>
                Оба способа выключены — покупатели не смогут оформить заказ. Включите доставку или самовывоз.
              </AlertDescription>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="s-pickup">Инструкция по самовывозу</Label>
            <Textarea
              id="s-pickup"
              value={fulfillment.pickup_instructions}
              maxLength={PICKUP_INSTRUCTIONS_MAX}
              rows={3}
              placeholder="Например: ул. Ленина, 1, ежедневно 10:00–20:00. Назовите номер заказа."
              onChange={(e) => setFulfillment({ ...fulfillment, pickup_instructions: e.target.value })}
              data-testid="settings-pickup-instructions"
            />
            <p className="text-xs text-muted-foreground">Показывается покупателю, когда он выбирает самовывоз.</p>
          </div>
        </CardContent>
      </Card>
      {/* Its actions apply at once: not part of the save bar of this page. */}
      <WarehousesCard />
    </div>
  );
}
