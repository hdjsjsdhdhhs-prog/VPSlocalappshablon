# Edge Runtime: роутер `main/` и import map

Три файла, которые контейнер `vpslocalappshablon-functions` читает из `volumes/functions/`:

| Файл | Назначение |
| --- | --- |
| `main/index.ts` | главный сервис Edge Runtime (`--main-service /home/deno/functions/main`): принимает запрос, по первому сегменту пути находит каталог функции, проверяет JWT (только при `VERIFY_JWT=true`; здесь `false`, функции проверяют вызывающего сами), создаёт user worker (256 МБ, таймаут 400 с), приводит ошибки к формату Supabase |
| `main/memory-pressure.ts` | цикл раз в 1 с читает cgroup (`memory.max/current/stat`); при рабочем наборе ≥ 80 % лимита контейнера просит Edge Runtime завершить простаивающие worker'ы. Без конечного лимита памяти отключается |
| `deno.jsonc` | общий import map всех функций (`importMapPath` в `main/index.ts`): `@supabase/functions-js`, `@supabase/server` |

## Происхождение

Файлы **не самописные**: побайтно совпадают с официальным self-hosted Supabase, тег `self-hosted/v0.8.5`
(коммит `0ee83da5e5c5c406747ffc35d293c81c144ba61f`, каталог `docker/volumes/functions/`, лицензия Apache-2.0).
Git-blob совпадают с деревом этого коммита (`e26686ce…`, `ceb1149b…`, `db206e8f…`). Прикладная логика не менялась.
`01-bootstrap.sh` и раньше копировал их из этого тега, но только при наличии доступа к GitHub и без проверки содержимого;
теперь они лежат в Git и проверяются по `SHA256SUMS`.

Образ: `supabase/edge-runtime:v1.79.2` (`sha256:24e7dcf98a5da18ee8bbb2f7ed9de8852bdc482a276d07a4a28312fc12b91deb`),
см. `../VERSIONS.md`. Файлы рассчитаны на API этой версии (`EdgeRuntime.userWorkers`, `miCollect`, `applySupabaseTag`).

## Как подключаются

Bind mount в `infra/supabase/docker-compose.yml`: `./volumes/functions:/home/deno/functions`. Каталог шаблона копируется в
`/opt/vpslocalappshablon/supabase/volumes/functions/` (`main/…`, `deno.jsonc`) скриптом `01-bootstrap.sh`; шесть функций
приложения и `_shared` кладёт рядом `deploy-functions.sh`, который `main/` и `deno.jsonc` не трогает.

## Установка с нуля

1. Загрузить каталог на сервер вместе с остальными файлами: `scp -r infra/supabase/edge-runtime root@<vps>:/opt/vpslocalappshablon/incoming/`.
2. `01-bootstrap.sh` проверяет `SHA256SUMS` (при расхождении останавливается), устанавливает файлы, если их ещё нет, и не
   перезаписывает существующие; расхождение с репозиторием на живом сервере только выводится как предупреждение.

Установка не зависит от upstream-клона и от живого `volumes/functions`: файлы ставятся до клона upstream. CI-стек
(`ci-stack.sh`) берёт их из `incoming/edge-runtime/` (его загружает `ci-sync-src.sh`) с той же проверкой SHA-256, а не с
рабочей платформы.

Файлы хранятся с LF (`.gitattributes`); при CRLF-чекауте проверка SHA-256 не пройдёт — это намеренно.

## Порядок обновления

1. Обновление образа Edge Runtime и/или тега upstream — по процедуре из `../VERSIONS.md`, одним компонентом, после бэкапа.
2. Взять файлы из нового тега `self-hosted/vX.Y.Z` (`docker/volumes/functions/`), сравнить diff с текущими, убедиться, что
   нет секретов и что они совместимы с тегом образа.
3. Заменить файлы в этом каталоге, пересчитать `SHA256SUMS` (`sha256sum deno.jsonc main/*.ts`), обновить `UPSTREAM_TAG`/`UPSTREAM_COMMIT`
   в `01-bootstrap.sh` и этот README.
4. Проверить на CI-стеке (`ci-stack.sh`), затем на рабочем: заменить файлы в `volumes/functions`, `docker compose -p vpslocalappshablon restart functions`, `smoke.sh`.

## Контрольные SHA-256

```
a9a29da36c2576f755dd868b9f553a02afdf7d7bccf52e97e65c7f68cf36bfef  deno.jsonc
239b2dac871ec05baa2648196240ad3027ae0f6b5da71f4b45ff17df0f360fa2  main/index.ts
d4b193f43f81abc006a5aca1abc5a41f850800ad6b95370ddac39abef840c269  main/memory-pressure.ts
```

Проверка: `cd infra/supabase/edge-runtime && sha256sum -c SHA256SUMS` (на сервере — в `volumes/functions`).

## Известные особенности (не изменялись)

* `deno.jsonc` и `jsr:@panva/jose@6` используют диапазоны версий (`^1`, `^2`, `@6`): зависимости разрешаются и кэшируются
  при первом запуске (том `deno-cache`), поэтому первый старт требует доступа к jsr.io/npm. Закрепление версий — только
  отдельным решением (изменит upstream-файл).
* `main/index.ts` передаёт в worker весь env контейнера (в т.ч. ключи) — штатное поведение upstream; допустимо, пока
  выполняются только функции этого приложения.
* Каталог `main` вне allow-list Caddy и недоступен снаружи (`smoke.sh`: `/functions/v1/main` → 404).
