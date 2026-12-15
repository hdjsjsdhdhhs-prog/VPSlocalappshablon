import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AuditScreen } from './audit-set.ts';
import { checkHash, isCheckResumable, planChecks } from './audit-checks/plan.ts';
import {
  aggregateTexts,
  buildDumps,
  buildItems,
  buildTextsMarkdown,
  buildTextsRecord,
  classifyText,
  classifyTextDetailed,
  dumpEntries,
  dumpText,
  emptyTextsFile,
  findDupLabels,
  MESSAGE_EXAMPLES,
  normalizeText,
  RULE_IDS,
  summarizeRules,
  TEXT_RULES,
  TEXT_TOO_LONG,
  type TextKind,
  type TextsFile,
  type TextsRecord,
} from './audit-checks/texts-core.ts';

const rules = (s: string, kind: TextKind = 'text', tag?: string) => classifyText(s, kind, { tag });

describe('texts: нормализация', () => {
  it('схлопывает пробелы, но сохраняет неразрывный и помечает его', () => {
    expect(normalizeText('  Всего \n\t товаров  ')).toEqual({ text: 'Всего товаров', nbsp: false });
    expect(normalizeText('1\u00a0250 ₽ за\u00a0шт.')).toEqual({ text: '1\u00a0250 ₽ за\u00a0шт.', nbsp: true });
  });
  it('обрезает по 200 знаков с многоточием', () => {
    const { text } = normalizeText('а'.repeat(500));
    expect([...text]).toHaveLength(200);
    expect(text.endsWith('…')).toBe(true);
    expect(normalizeText('а'.repeat(200)).text).toBe('а'.repeat(200));
  });
  it('не собирает числовые строки и пустые; считает повторы; хранит метку неразрывного пробела', () => {
    const items = buildItems([
      { k: 'text', t: '1 250 ₽', tag: 'span' },
      { k: 'text', t: '12:30', tag: 'span' },
      { k: 'text', t: '50%', tag: 'span' },
      { k: 'text', t: '   ', tag: 'span' },
      { k: 'text', t: 'Корзина', tag: 'a' },
      { k: 'text', t: 'Корзина', tag: 'a' },
      { k: 'aria-label', t: 'Корзина', tag: 'a' },
      { k: 'text', t: 'Итого\u00a0Х', tag: 'p' },
    ]);
    expect(items.map((i) => [i.k, i.t, i.n, i.nb ?? 0])).toEqual([
      ['aria-label', 'Корзина', 1, 0],
      ['text', 'Итого\u00a0Х', 1, 1],
      ['text', 'Корзина', 2, 0],
    ]);
  });
});

describe('texts: правила линта (положительный и отрицательный пример на каждое)', () => {
  it('exclaim', () => {
    expect(rules('Готово!')).toContain('exclaim');
    expect(rules('Готово')).not.toContain('exclaim');
    expect(rules('!!!')).not.toContain('exclaim');
  });

  it.each(['Добро пожаловать', 'Здесь вы можете управлять', 'Вы можете выбрать', 'Пожалуйста, подождите', 'Нажмите кнопку ниже', 'Загрузка с помощью файла', 'Сохранено успешно', 'Что-то пошло не так', 'Произошла ошибка', 'Упс', 'Ура', 'Не волнуйтесь', 'К сожалению, нет', 'В данный момент закрыто', 'Осуществить вход', 'Данный товар'])('filler: «%s»', (s) => {
    expect(rules(s)).toContain('filler');
  });
  it('filler: слова целиком, «данные» — существительное', () => {
    expect(rules('Данные магазина')).not.toContain('filler');
    expect(rules('Тестовые данные для проверки')).not.toContain('filler');
    expect(rules('Пожаловаться')).not.toContain('filler');
    expect(rules('Культура')).not.toContain('filler');
    expect(rules('Выбор успешного')).not.toContain('filler');
  });

  it('emoji', () => {
    expect(rules('Сохранить 😊')).toContain('emoji');
    expect(rules('Сохранить')).not.toContain('emoji');
    expect(rules('Цена → 100 ₽')).not.toContain('emoji');
  });
  // Q4 (0067, T8): пример текста Telegram-сообщения — не значок интерфейса.
  it('emoji, ложное срабатывание уходит: примеры сообщений из MESSAGE_EXAMPLES помечены «пример сообщения», а не дефектом', () => {
    for (const s of ['<tg-emoji emoji-id="ID">🙂</tg-emoji>', '🔥', 'Например: новые поступления уже в каталоге 🔥', 'Новинки недели уже в каталоге Демо-магазин. Загляните за подарками к празднику и успейте забрать их со скидкой 🔥']) {
      const r = classifyTextDetailed(s, 'text');
      expect(r.rules, s).not.toContain('emoji');
      expect(r.suppressed.filter((x) => x.rule === 'emoji'), s).toEqual([expect.objectContaining({ rule: 'emoji', reason: expect.stringMatching(/^пример сообщения:/) })]);
    }
  });
  it('emoji, настоящее ловится: тот же текст с лишним эмодзи, эмодзи в кнопке и в соседней строке — дефект', () => {
    expect(rules('Например: новые поступления уже в каталоге 🔥 😊')).toContain('emoji');
    expect(rules('🔥🔥')).toContain('emoji');
    expect(rules('🔥 Сохранить', 'text', 'button')).toContain('emoji');
    expect(rules('Сохранить 🔥', 'text', 'button')).toContain('emoji');
    expect(rules('Сохранить 😊', 'text', 'button')).toContain('emoji');
  });
  it('MESSAGE_EXAMPLES не разрастается молча: каждая запись есть в исходнике, а каждая строка с эмодзи в BroadcastPage/PremiumEmoji — в списке', () => {
    const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
    for (const e of MESSAGE_EXAMPLES) {
      expect(read(e.file), `${e.id}: «${e.needle}» не найдено в ${e.file}`).toContain(e.needle);
      expect(e.reason).toMatch(/^пример сообщения:/);
    }
    for (const file of ['src/features/admin/pages/BroadcastPage.tsx', 'src/features/admin/components/PremiumEmoji.tsx']) {
      const lines = read(file).split(/\r?\n/);
      const withEmoji = lines.map((text, i) => ({ text, n: i + 1 })).filter((l) => /\p{Extended_Pictographic}/u.test(l.text));
      expect(withEmoji.length, file).toBeGreaterThan(0);
      for (const l of withEmoji) expect(MESSAGE_EXAMPLES.some((e) => e.file === file && l.text.includes(e.needle)), `${file}:${l.n} «${l.text.trim()}» не описано в MESSAGE_EXAMPLES`).toBe(true);
    }
  });

  it('ascii-quotes: только в русском тексте', () => {
    expect(rules('Нажмите "ОК"')).toContain('ascii-quotes');
    expect(rules('Нажмите «ОК»')).not.toContain('ascii-quotes');
    expect(rules('say "hello"')).not.toContain('ascii-quotes');
  });

  it('three-dots', () => {
    expect(rules('Загрузка...')).toContain('three-dots');
    expect(rules('Загрузка…')).not.toContain('three-dots');
  });

  it('hyphen-dash: « - » между словами', () => {
    expect(rules('Цена - низкая')).toContain('hyphen-dash');
    expect(rules('Цена — низкая')).not.toContain('hyphen-dash');
    expect(rules('Кафе-бар')).not.toContain('hyphen-dash');
    expect(rules('10-20')).not.toContain('hyphen-dash');
  });

  it('latin-leak: утечка без кириллицы; допустимое вычитается и показывается', () => {
    expect(rules('Click here to continue')).toContain('latin-leak');
    expect(rules('Notifications alt+T', 'aria-label')).toContain('latin-leak');
    expect(rules('Сохранить')).not.toContain('latin-leak');
    expect(rules('OK')).not.toContain('latin-leak');
    expect(rules('Email')).not.toContain('latin-leak');
    const tg = classifyTextDetailed('Telegram Mini App', 'text');
    expect(tg.rules).not.toContain('latin-leak');
    expect(tg.suppressed.map((x) => x.id)).toContain('telegram');
    expect(tg.suppressed.every((x) => x.reason.length > 0)).toBe(true);
    const font = classifyTextDetailed('Playfair Display', 'text');
    expect(font.rules).toEqual([]);
    expect(font.suppressed).toEqual([expect.objectContaining({ rule: 'latin-leak', id: 'fonts' })]);
    expect(classifyTextDetailed('@demo_shop_bot', 'text').rules).toEqual([]);
    expect(classifyTextDetailed('owner@example.invalid', 'text').suppressed.map((x) => x.id)).toContain('email-address');
  });
  it('latin-leak: допустимый токен рядом с настоящей утечкой не скрывает её', () => {
    expect(rules('Telegram notifications are disabled')).toContain('latin-leak');
  });

  it('tech-leak', () => {
    for (const s of ['Ошибка: undefined', 'Значение null', 'NaN ₽', '[object Object]', 'Привет, {{name}}', 'Ошибка Error: 500', 'id 123e4567-e89b-12d3-a456-426614174000', 'Ошибка idempotency_conflict', 'Режим use_warehouses', 'Адрес http://localhost:3000', 'Хост 127.0.0.1']) {
      expect(rules(s), s).toContain('tech-leak');
    }
    expect(rules('Нет данных')).not.toContain('tech-leak');
    expect(rules('Недоступно')).not.toContain('tech-leak');
    expect(rules('Подробнее')).not.toContain('tech-leak');
  });
  it('tech-leak: имя бота и адрес харнесса подавляются с причиной', () => {
    const bot = classifyTextDetailed('Бот @demo_shop_bot подключён', 'text');
    expect(bot.rules).not.toContain('tech-leak');
    expect(bot.suppressed).toEqual([expect.objectContaining({ rule: 'tech-leak', id: 'handle' })]);
    const link = classifyTextDetailed('Ссылка: http://127.0.0.1:5193/s/demo/', 'text');
    expect(link.rules).not.toContain('tech-leak');
    expect(link.suppressed.map((x) => x.id)).toContain('harness-origin');
    expect(rules('Выбран shop_id для заказа')).toContain('tech-leak');
  });

  it('title-case: два слова с заглавной подряд в середине предложения', () => {
    expect(rules('Выберите Склад Основной')).toContain('title-case');
    expect(rules('Мои магазины')).not.toContain('title-case');
    expect(rules('Иван Петров')).not.toContain('title-case');
    expect(rules('Склад: Склад на Заводской. Сменить')).not.toContain('title-case');
    expect(rules('Это магазин Демо-магазин. Нажмите кнопку')).not.toContain('title-case');
    expect(rules('Выберите склад')).not.toContain('title-case');
    expect(rules('Choose Main Warehouse')).not.toContain('title-case');
  });
  it('title-case: PROPER_NAMES подавляют и показываются', () => {
    const s = 'Получатель Александра-Екатерина Константиновна-Вознесенская Мелентьевская';
    expect(rules('Получатель Анна Иванова Петровна')).toContain('title-case');
    const r = classifyTextDetailed(s, 'text');
    expect(r.rules).not.toContain('title-case');
    expect(r.suppressed).toEqual([expect.objectContaining({ rule: 'title-case', id: 'Александра-Екатерина Константиновна-Вознесенская' })]);
  });

  it('trailing-dot-short: по тегу и виду; сокращения подавляются', () => {
    expect(rules('Сохранить.', 'text', 'button')).toContain('trailing-dot-short');
    expect(rules('Сохранить.', 'aria-label', 'div')).toContain('trailing-dot-short');
    expect(rules('Сохранить', 'text', 'button')).not.toContain('trailing-dot-short');
    expect(rules('Сохраните изменения перед выходом из раздела.', 'text', 'button')).not.toContain('trailing-dot-short');
    expect(rules('Загрузка…', 'text', 'button')).not.toContain('trailing-dot-short');
    expect(rules('Описание.', 'text', 'p')).not.toContain('trailing-dot-short');
    const abbr = classifyTextDetailed('нояб.', 'text', { tag: 'span' });
    expect(abbr.rules).not.toContain('trailing-dot-short');
    const abbrBtn = classifyTextDetailed('нояб.', 'text', { tag: 'button' });
    expect(abbrBtn.rules).not.toContain('trailing-dot-short');
    expect(abbrBtn.suppressed).toEqual([expect.objectContaining({ rule: 'trailing-dot-short', id: 'месяц' })]);
  });

  it('too-long-label: порог 80 знаков у aria-label, title и названия кнопки', () => {
    expect(rules('а'.repeat(TEXT_TOO_LONG + 1), 'aria-label')).toContain('too-long-label');
    expect(rules('а'.repeat(TEXT_TOO_LONG), 'aria-label')).not.toContain('too-long-label');
    expect(rules('а'.repeat(TEXT_TOO_LONG + 1), 'title')).toContain('too-long-label');
    expect(rules('а'.repeat(TEXT_TOO_LONG + 1), 'button-text', 'button')).toContain('too-long-label');
    expect(rules('а'.repeat(TEXT_TOO_LONG + 1), 'text', 'p')).not.toContain('too-long-label');
  });

  it('dup-label: подписи, которые не содержат видимого текста, — замечание; одинаковые метки и одиночные кнопки не считаются', () => {
    expect(findDupLabels([{ text: 'Удалить', label: 'Склад А' }, { text: 'Удалить', label: 'Склад Б' }])).toEqual([{ text: 'Удалить', labels: ['Склад А', 'Склад Б'] }]);
    expect(findDupLabels([{ text: 'Удалить', label: 'Удалить склад' }, { text: 'Удалить', label: 'Удалить склад' }])).toEqual([]);
    expect(findDupLabels([{ text: 'Удалить', label: 'Удалить склад А' }])).toEqual([]);
    expect(findDupLabels([{ text: 'Удалить', label: '' }, { text: 'Удалить', label: '' }])).toEqual([]);
    expect(findDupLabels([{ text: '', label: 'Закрыть' }, { text: '', label: 'Открыть' }])).toEqual([]);
    expect(TEXT_RULES.find((r) => r.id === 'dup-label')!.severity).toBe('note');
  });

  // Q3 (0067): подпись, которая начинается с видимого текста, — не дубль (WCAG 2.5.3); без него — по-прежнему замечание.
  it('dup-label, ложное срабатывание уходит: все подписи начинаются с видимого текста («В корзину — …», «Ссылка: …», «Удалить склад А»)', () => {
    expect(findDupLabels([{ text: 'В корзину', label: 'В корзину — Кофе' }, { text: 'В корзину', label: 'В корзину — Мёд' }])).toEqual([]);
    expect(findDupLabels([{ text: 'Ссылка', label: 'Ссылка: http://127.0.0.1:5193/s/demo/' }, { text: 'Ссылка', label: 'Ссылка: http://127.0.0.1:5193/s/tea/' }])).toEqual([]);
    expect(findDupLabels([{ text: 'Удалить', label: 'Удалить склад А' }, { text: 'Удалить', label: 'Удалить склад Б' }])).toEqual([]);
  });
  it('dup-label, настоящее ловится: хотя бы одна подпись не содержит видимого текста', () => {
    expect(findDupLabels([{ text: 'Удалить', label: 'Удалить склад А' }, { text: 'Удалить', label: 'Корзина' }])).toEqual([{ text: 'Удалить', labels: ['Корзина', 'Удалить склад А'] }]);
    expect(findDupLabels([{ text: 'Удалить', label: 'Склад А' }, { text: 'Удалить', label: 'Склад Б' }])).toHaveLength(1);
    // Подпись, где видимый текст стоит не в начале, тоже не «начинается» с него.
    expect(findDupLabels([{ text: 'Удалить', label: 'Склад А: удалить' }, { text: 'Удалить', label: 'Склад Б: удалить' }])).toHaveLength(1);
  });

  // Q3 (0067): длину подписи задаёт интерфейс, а не данные.
  const own = 'В корзину';
  const longName = 'Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке';
  it('too-long-label, ложное срабатывание уходит: остаток после видимого текста кнопки и части в «…» — данные', () => {
    const label = `${own} — ${longName}`;
    expect([...label].length).toBeGreaterThan(TEXT_TOO_LONG);
    expect(rules(label, 'aria-label', 'button')).toContain('too-long-label'); // без `own` — как в первом прогоне
    const withOwn = classifyTextDetailed(label, 'aria-label', { tag: 'button', own });
    expect(withOwn.rules).not.toContain('too-long-label');
    expect(withOwn.suppressed).toEqual([expect.objectContaining({ rule: 'too-long-label', id: 'entity-name' })]);
    // Только часть в «…»: короткая подпись с длинным названием склада в кавычках.
    const quoted = `Выбрать склад «${'в'.repeat(100)}»`;
    const q = classifyTextDetailed(quoted, 'aria-label', { tag: 'button' });
    expect(q.rules).not.toContain('too-long-label');
    expect(q.suppressed).toEqual([expect.objectContaining({ rule: 'too-long-label', id: 'quoted-data' })]);
  });
  it('too-long-label, настоящее ловится: длинная подпись вне данных, длинный текст до разделителя, чужой видимый текст, название без кавычек', () => {
    expect(rules('а'.repeat(TEXT_TOO_LONG + 1), 'aria-label', 'button')).toContain('too-long-label');
    // Длинный интерфейсный текст, оформленный как «видимый текст — …»: само действие длиннее порога.
    const longOwn = 'в'.repeat(TEXT_TOO_LONG);
    expect(classifyText(`${longOwn} — Кофе`, 'aria-label', { tag: 'button', own: longOwn })).toContain('too-long-label');
    // Видимый текст кнопки другой: остаток не считается данными.
    expect(classifyText(`Дальше — ${'в'.repeat(100)}`, 'aria-label', { tag: 'button', own })).toContain('too-long-label');
    // Вне «…» остаётся длиннее порога.
    expect(classifyText(`${'а'.repeat(TEXT_TOO_LONG + 1)} «Склад»`, 'aria-label', { tag: 'button' })).toContain('too-long-label');
    // `title` без видимого текста кнопки: длинное пояснение остаётся замечанием.
    expect(classifyText('Пользователь заблокировал бота или удалил аккаунт. Больше сообщения ему не отправляются.', 'title', { tag: 'li' })).toContain('too-long-label');
  });
  it('buildTextsRecord: у подписи кнопки «видимый текст — остаток» запоминается видимый текст; у прочих его нет', () => {
    const record = buildTextsRecord(
      { screen: 's', group: 'g', width: 390, theme: null, hash: 'h', notes: [], measuredAt: 'now' },
      {
        items: [
          { k: 'aria-label', t: `В корзину — ${longName}`, tag: 'button' },
          { k: 'aria-label', t: 'Закрыть', tag: 'button' },
        ],
        buttons: [{ text: 'В корзину', label: `В корзину — ${longName}` }, { text: 'Закрыть', label: 'Закрыть' }],
      },
    );
    expect(record.items.find((i) => i.t.startsWith('В корзину'))!.own).toBe('В корзину');
    expect(record.items.find((i) => i.t === 'Закрыть')!.own).toBeUndefined();
    expect(record.dups).toEqual([]);
  });

  it('список правил не сужен: двенадцать идентификаторов из задачи', () => {
    for (const id of ['exclaim', 'filler', 'emoji', 'ascii-quotes', 'three-dots', 'hyphen-dash', 'latin-leak', 'tech-leak', 'title-case', 'trailing-dot-short', 'too-long-label', 'dup-label']) expect(RULE_IDS).toContain(id);
  });
});

const rec = (screen: string, items: Array<[TextKind, string, string?]>, extra: Partial<TextsRecord> = {}): TextsRecord => ({
  screen,
  group: extra.group ?? 'g1',
  width: extra.width ?? 390,
  theme: extra.theme ?? null,
  hash: 'h',
  notes: [],
  measuredAt: '2026-12-11T00:00:00Z',
  items: items.map(([k, t, tag]) => ({ k, t, tag: tag ?? 'span', n: 1 })),
  dups: [],
  total: items.length,
  ...extra,
});

describe('texts: агрегация и дамп', () => {
  const records = [
    rec('screen-a', [['text', 'Готово!'], ['text', 'Корзина'], ['aria-label', 'Корзина']]),
    rec('screen-b', [['text', 'Готово!'], ['text', 'Заказы']], { width: 1280 }),
    rec('screen-b', [['text', 'Готово!']], { width: 390 }),
  ];

  it('одна строка на двух экранах — одна запись и два экрана (ширины и повторы не считаются)', () => {
    const aggs = aggregateTexts(records);
    const ready = aggs.find((a) => a.text === 'Готово!')!;
    expect(ready.screens).toEqual(['screen-a', 'screen-b']);
    expect(ready.frames).toBe(3);
    expect(ready.rules).toEqual(['exclaim']);
    expect(aggs.filter((a) => a.text === 'Готово!')).toHaveLength(1);
    const cart = aggs.find((a) => a.text === 'Корзина')!;
    expect(cart.kinds).toEqual(['aria-label', 'text']);
    expect(aggs[0]!.text).toBe('Готово!'); // больше всего экранов — первым
  });

  it('дамп: «вид ⇥ число экранов ⇥ строка», по виду, затем по алфавиту; неразрывный пробел виден', () => {
    const withNbsp = [...records, rec('screen-a', [['text', 'Итого\u00a0Х']])];
    const text = dumpText(dumpEntries(withNbsp));
    expect(text.split('\n').filter(Boolean)).toEqual(['text\t2\tГотово!', 'text\t1\tЗаказы', 'text\t1\tИтого⍽Х', 'text\t1\tКорзина', 'aria-label\t1\tКорзина']);
    expect(text.endsWith('\n')).toBe(true);
  });

  it('пустые данные — пустой дамп и пустая сводка по правилам', () => {
    expect(dumpText(dumpEntries([]))).toBe('');
    expect(aggregateTexts([])).toEqual([]);
    expect(summarizeRules([]).every((s) => s.strings === 0 && s.screens === 0)).toBe(true);
  });

  it('дамп делится по группам, если больше порога, и остаётся одним файлом, если нет', () => {
    const two = [rec('a', [['text', 'Один']], { group: 'products' }), rec('b', [['text', 'Два']], { group: 'builder' })];
    expect(buildDumps(two).map((d) => d.name)).toEqual(['_texts-dump.txt']);
    const split = buildDumps(two, 0.001);
    expect(split.map((d) => d.name)).toEqual(['_texts-dump-builder.txt', '_texts-dump-products.txt']);
    expect(split[0]!.content).toBe('text\t1\tДва\n');
  });
});

describe('texts: запись кадра из измерения', () => {
  it('длинное название кнопки уходит отдельным видом, дубли кнопок считаются', () => {
    const long = 'в'.repeat(TEXT_TOO_LONG + 5);
    const record = buildTextsRecord(
      { screen: 's', group: 'g', width: 390, theme: null, hash: 'h', notes: [], measuredAt: 'now' },
      {
        items: [{ k: 'text', t: 'Корзина', tag: 'a' }],
        buttons: [
          { text: long, label: '' },
          { text: 'Удалить', label: 'Склад А' },
          { text: 'Удалить', label: 'Склад Б' },
        ],
      },
    );
    expect(record.items.map((i) => i.k)).toEqual(['button-text', 'text']);
    expect(record.dups).toEqual([{ text: 'Удалить', labels: ['Склад А', 'Склад Б'] }]);
    expect(record.total).toBe(2);
  });
});

describe('texts: сводка _texts.md', () => {
  const file = (patch: Partial<TextsFile> = {}): TextsFile => ({ ...emptyTextsFile(), ...patch });

  it('пустой файл: все правила перечислены с нулями, ничего не подавлено', () => {
    const md = buildTextsMarkdown({ file: file(), generatedAt: '2026-12-11T00:00:00Z' });
    expect(md).toContain('кадров: 0');
    for (const r of TEXT_RULES) expect(md).toContain(`\`${r.id}\``);
    expect(md).toContain('Ничего не подавлено.');
    expect(md).toContain('## Не измерено');
    expect(md).toContain('## Правила и пороги');
  });

  it('с данными: дефекты и замечания, подавленное с причиной, неснятые кадры и план', () => {
    const records = [
      rec('screen-a', [['text', 'Готово!'], ['text', 'Playfair Display'], ['text', 'Сохранить.', 'button']], { dups: [{ text: 'Удалить', labels: ['Удалить А', 'Удалить Б'] }] }),
      rec('screen-b', [['text', 'Готово!']], { width: 1280 }),
    ];
    const md = buildTextsMarkdown({
      file: file({ records, failed: [{ screen: 'screen-c', width: 390, theme: null, reason: 'больше 360 с' }] }),
      generatedAt: '2026-12-11T00:00:00Z',
      planned: [
        { screen: 'screen-a', width: 390, theme: null },
        { screen: 'screen-d', width: 390, theme: null },
      ],
      dumpFiles: ['_texts-dump.txt'],
    });
    expect(md).toMatch(/\| `exclaim` — [^|]+\| дефект \| 1 \| 2 \|/);
    expect(md).toMatch(/\| `trailing-dot-short` — [^|]+\| дефект \| 1 \| 1 \|/);
    expect(md).toMatch(/\| `dup-label` — [^|]+\| замечание \| 1 \| 1 \|/);
    expect(md).toContain('| `latin-leak` | `fonts` |');
    expect(md).toContain('screen-c');
    expect(md).toContain('screen-d 390');
    expect(md).toContain('`_texts-dump.txt`');
    expect(md).toContain('«Удалить А»');
  });
});

describe('texts: план и --resume', () => {
  const set: AuditScreen[] = [
    { name: 'admin-dashboard', group: 'shell-hub', tier: 1, themes: ['dark'] },
    { name: 'storefront-home', group: 'storefront', tier: 1, themes: ['dark', 'light'] },
    { name: 'admin-other', group: 'other-admin', tier: 2, themes: ['dark'] },
  ];
  const limits = (name: string) => ({ themed: name.startsWith('storefront') });

  it('texts: уровень 1, ширины 390 и 1280, обе темы у витрины', () => {
    const cells = planChecks(set, ['texts'], limits);
    expect(cells.map((c) => `${c.aud.name}|${c.width}|${c.recTheme ?? '-'}`).sort()).toEqual(['admin-dashboard|1280|-', 'admin-dashboard|390|-', 'storefront-home|1280|dark', 'storefront-home|1280|light', 'storefront-home|390|dark', 'storefront-home|390|light']);
    expect(cells.every((c) => c.modules.join() === 'texts')).toBe(true);
  });
  it('texts объединяется с keys в одну ячейку (одна страница на оба модуля)', () => {
    const cells = planChecks(set, ['texts', 'keys'], limits);
    expect(cells.find((c) => c.aud.name === 'admin-dashboard' && c.width === 390)!.modules).toEqual(['texts', 'keys']);
  });
  it('хеш texts отличается от хеша других модулей и зависит от ширины/темы; resume — только при равном хеше', () => {
    const parts = { fingerprint: 'fp', dataHash: 'dh', width: 390, theme: null };
    const h = checkHash('texts', parts);
    expect(h).toBe(checkHash('texts', parts));
    expect(h).not.toBe(checkHash('keys', parts));
    expect(h).not.toBe(checkHash('texts', { ...parts, width: 1280 }));
    expect(h).not.toBe(checkHash('texts', { ...parts, theme: 'light' }));
    expect(isCheckResumable({ hash: h }, h)).toBe(true);
    expect(isCheckResumable({ hash: 'old' }, h)).toBe(false);
    expect(isCheckResumable(undefined, h)).toBe(false);
  });
});
