import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { DEFAULT_TELEGRAM_CHANNEL_LABEL, normalizeTelegramChannelUrl, TELEGRAM_CHANNEL_LABEL_MAX } from '@/domain/telegram-link';
import { useAdminShop } from '../admin-context';
import { updateShopSettings } from '../api';
import { ImagePicker } from '../components/ImagePicker';
import { refreshShopQueries, settingsSaveHint } from '../form-utils';
import { removeImageIfUnused, uploadShopImage } from '../media';
import { useSaveBar } from '../save-bar';
import { buildStorePatch, isStoreFormDirty, storeFormFromShop, type StoreFormState } from '../store-form';

const INFO_LABELS = { address: 'Адрес', hours: 'Часы работы', delivery: 'Получение', payment: 'Оплата', phone: 'Телефон', telegram: 'Telegram' } as const;
// `settings.showFeatured` is still stored (strict schema, existing data) but the storefront has no featured block anymore.
const SETTINGS_LABELS = { showCategories: 'Показывать категории', showInfo: 'Показывать блок «О магазине»' } as const;

/**
 * «Магазин и контакты»: name, description, logo and cover (those upload at once), the information fields, the Telegram
 * channel and the block switches. Saves `name`, `description`, `info` and `settings` — merged into the stored JSON.
 */
export function StorePage() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  // The first values come from the stored row; «dirty» is always judged against the CURRENT stored row (below).
  const [initial] = useState(() => storeFormFromShop(shop));
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [info, setInfo] = useState(initial.info);
  const [settings, setSettings] = useState(initial.settings);
  // An empty stored label means "default text", so the owner sees (and can edit) the actual button text.
  const [channelLabel, setChannelLabel] = useState(initial.channelLabel);
  const channelUrl = info.telegramChannelUrl;
  const channelUrlInvalid = !!channelUrl.trim() && !normalizeTelegramChannelUrl(channelUrl);
  const nameInvalid = !name.trim();

  const saved = useMemo(() => storeFormFromShop(shop), [shop]);
  const dirty = isStoreFormDirty({ name, description, info, settings, channelLabel }, saved);

  const applyForm = (f: StoreFormState) => {
    setName(f.name);
    setDescription(f.description);
    setInfo(f.info);
    setSettings(f.settings);
    setChannelLabel(f.channelLabel);
  };

  // Validation and its messages are `buildStorePatch`'s; the save bar shows the message of a rejected save.
  const saveStore = async () => {
    const patch = buildStorePatch({ name, description, info, settings, channelLabel }, shop);
    const stored = await updateShopSettings(shop.id, patch);
    // Show what was actually stored (the canonical link, a trimmed name), so the page is clean again.
    applyForm(storeFormFromShop(stored));
    await refreshShopQueries(qc, shop.slug);
  };

  useSaveBar({
    dirty,
    onSave: saveStore,
    onReset: () => applyForm(saved),
    saveLabel: 'Сохранить',
    hint: settingsSaveHint(shop.mode),
  });

  const imageHandlers = (field: 'logo_path' | 'cover_path', entity: 'logo' | 'cover') => ({
    onUpload: async (file: File) => {
      const old = shop[field];
      const path = await uploadShopImage(shop.id, entity, shop.id, file);
      await updateShopSettings(shop.id, { [field]: path });
      await removeImageIfUnused(shop.id, old);
      await refreshShopQueries(qc, shop.slug);
    },
    onRemove: async () => {
      const old = shop[field];
      await updateShopSettings(shop.id, { [field]: null });
      await removeImageIfUnused(shop.id, old);
      await refreshShopQueries(qc, shop.slug);
    },
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Магазин</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Название</Label>
            <Input
              id="s-name"
              className="max-lg:h-11"
              value={name}
              maxLength={80}
              aria-invalid={nameInvalid || undefined}
              aria-describedby={nameInvalid ? 's-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
              data-testid="settings-name"
            />
            {nameInvalid && (
              <p id="s-name-error" className="text-xs text-destructive-text">
                Название обязательно
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-desc">Описание</Label>
            <Textarea id="s-desc" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Логотип</Label>
            <p className="text-xs text-muted-foreground">Загружается сразу</p>
            <ImagePicker className="max-lg:[&_button]:h-11" path={shop.logo_path} kind="logo" label="Логотип" {...imageHandlers('logo_path', 'logo')} />
          </div>
          <div className="space-y-2">
            <Label>Обложка</Label>
            <p className="text-xs text-muted-foreground">Загружается сразу</p>
            <ImagePicker className="max-lg:[&_button]:h-11" path={shop.cover_path} kind="cover" label="Обложка" {...imageHandlers('cover_path', 'cover')} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Информация и блоки</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(INFO_LABELS) as Array<keyof typeof INFO_LABELS>).map((k) => (
              <div key={k} className="space-y-1.5">
                <Label htmlFor={`i-${k}`}>{INFO_LABELS[k]}</Label>
                <Input id={`i-${k}`} className="max-lg:h-11" value={info[k]} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <fieldset className="space-y-3 rounded-lg border p-3" data-testid="settings-channel">
            <legend className="px-1 text-sm font-medium">Telegram-канал магазина</legend>
            <p className="text-xs text-muted-foreground">
              Кнопка под названием магазина на витрине. Без ссылки кнопка не показывается.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="i-channel-label">Название кнопки</Label>
                <Input
                  id="i-channel-label"
                  className="max-lg:h-11"
                  value={channelLabel}
                  maxLength={TELEGRAM_CHANNEL_LABEL_MAX}
                  placeholder={DEFAULT_TELEGRAM_CHANNEL_LABEL}
                  onChange={(e) => setChannelLabel(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="i-channel-url">Ссылка на канал</Label>
                <Input
                  id="i-channel-url"
                  className="max-lg:h-11"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://t.me/your_channel"
                  maxLength={200}
                  value={channelUrl}
                  aria-invalid={channelUrlInvalid || undefined}
                  aria-describedby="i-channel-url-hint"
                  onChange={(e) => setInfo({ ...info, telegramChannelUrl: e.target.value })}
                />
                <p id="i-channel-url-hint" className={channelUrlInvalid ? 'text-xs text-destructive-text' : 'text-xs text-muted-foreground'}>
                  {channelUrlInvalid
                    ? 'Нужна ссылка Telegram: https://t.me/канал, @канал или приглашение https://t.me/+…'
                    : 'Публичный канал https://t.me/канал или приватное приглашение https://t.me/+…'}
                </p>
              </div>
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-4">
            {(Object.keys(SETTINGS_LABELS) as Array<keyof typeof SETTINGS_LABELS>).map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm max-lg:min-h-11">
                <Switch checked={settings[k]} onCheckedChange={(v) => setSettings({ ...settings, [k]: v })} /> {SETTINGS_LABELS[k]}
              </label>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
