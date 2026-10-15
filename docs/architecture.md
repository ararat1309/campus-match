# Архитектурные решения — 2026-10-03

## Решение

Модульный монолит на Python/FastAPI, PostgreSQL 17, SQLAlchemy и Alembic.
Начальные модули: identity/auth, universities; далее profiles, discovery,
interactions, moderation, notifications. HTTP API версионирован `/api/v1`.
React/TypeScript Mini App находится в web/ и обращается к /api/v1; Telegram-бот — адаптером
уведомлений. Их интерфейс не связывается напрямую с таблицами БД.

Python выбран для зрелой экосистемы Telegram и удобства разработки пользователя.
Supabase допустим как управляемый PostgreSQL, но поставщик не зафиксирован.
В приложении нет обязательной зависимости от его Auth/API.

## Путь роста

API без локальных сессий и файлов пользователей; несколько экземпляров за балансировщиком.
Лимит соединений: экземпляры × процессы × (pool_size + max_overflow), сейчас по 10
на процесс. При росте — пулер соединений и измерение очереди ожидания.
PostgreSQL остаётся источником истины. Redis добавлять для общих лимитов/кеша,
а не для единственной копии лайков и мэтчей. Фото — в S3-совместимом хранилище/CDN.
Уведомления — очередь и transactional outbox, идемпотентность и повторные попытки.
Мэтч: уникальная нормализованная пара, транзакция и тесты одновременных лайков.
Лента: индексы по реальным фильтрам и cursor pagination, без OFFSET на глубокой выдаче
и без ORDER BY random() по всей базе. Read replicas/разделение сервисов — по измерениям.

Миллион зарегистрированных пользователей не равен миллиону одновременных запросов.
Перед масштабированием определить DAU, одновременность, запросы/сек, объём фото,
пики и допустимый бюджет. Цели пилота: измерять p95, ошибки, DB waits и длину очереди;
конкретные SLO утвердить после первого нагрузочного профиля.

## Данные и безопасность

Внутренние UUID отделены от Telegram ID; Telegram ID хранится в 64 битах.
Членство в вузе не означает верификацию. Способ проверки студенческого статуса
и запуск для аудитории 18+ должны быть реализованы до открытия анкет.
В 0.2.0 реализованы одноразовый обмен initData, часовая bearer-сессия, отзыв/выход
и серверная изоляция личного черновика. Распределённые лимиты и подтверждение
вузов ещё предстоит реализовать. Не логировать initData и токены.
Внешний ingress обязан ограничить размер тела до разбора JSON и частоту запросов.

## Источники решений

- https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
- https://fastapi.tiangolo.com/deployment/concepts/
- https://www.postgresql.org/support/versioning/

## Интерфейс регистрации

Возраст вводится напрямую и сохраняется как самоотчёт на момент изменения анкеты;
он не увеличивается автоматически и не доказывает совершеннолетие. Старые даты
рождения остаются совместимым входным форматом. Каталог вузов — клиентская подборка
с поисковыми синонимами и ручным вводом; не реестр подтверждённых членств.
В демо фотографии представлены object URL и освобождаются при удалении/выходе.
В локальном API с 0005 используются закрытое файловое хранилище и таблица
метаданных, с 0006 — отдельное защищённое чтение фотографий для знакомств.
Для deployment заменить адаптер на S3; не сохранять фото в Git или строках профиля.

## Проверка студентов (схема 0004)

Проверка отделена от анкеты и не управляется клиентским флагом. Заявка содержит
снимок имени/вуза, тип документа и результат ручного решения. Изменение имени/вуза
атомарно отзывает подтверждение под блокировкой пользователя. Запросы загрузки
и решения используют ту же блокировку; одновременная отправка не создаёт дубликаты.
Новые защищённые API должны проверять status_for на сервере, как /discovery.

LocalDocumentStore — адаптер только для development/test; не подключать его к
публичному deployment. Изображения не доступны через StaticFiles. Размер ограничен
при чтении потока и повторно при декодировании; EXIF удаляется. Перед масштабированием
заменить адаптер на private S3, вынести очистку в worker, добавить reviewer RBAC и
распределённые лимиты. Подробности: docs/student-verification.md.


## Знакомства (0006)

`dating` — самостоятельный модуль поверх профиля и подтверждения студента.
Все операции проверяют права на сервере. Выдача использует только последнюю
одобренную заявку со сроком не более 180 дней, завершённую анкету и наличие фото.
В ответах нет Telegram ID, даты рождения или документов верификации.

Уникальный swipe задаётся парой actor/target. Положительные взаимные реакции
создают conversation с канонически упорядоченной уникальной парой пользователей.
Блокировки строк User всегда берутся по возрастанию UUID; это сериализует
одновременные реакции и защищает от дублирования мэтча. Суперлайк — отдельный
вид положительной реакции, отображаемый получателю. Возврат удаляет только
последний пропуск. Лайк в ответ может заменить прежний пропуск.

Моментальный чат — запрос с одним сообщением до согласия получателя. Повторная
отправка сообщения с тем же client_id идемпотентна; другой текст с тем же ID
отклоняется. Взаимный лайк также открывает уже существующий запрос. При удалении
анкеты удаляются реакции и связанные диалоги/сообщения. Блокировки остаются
привязаны к User, чтобы пересоздание анкеты не обходило блокировку.

Это локальный функциональный этап, не подтверждение готовности к большой нагрузке.
Опрос чата заменяется push-каналом перед масштабированием. Следующие работы:
пакетная загрузка карточек вместо ограниченного N+1, индексы под реальные фильтры
и порядок последних диалогов, abuse rate limits и система жалоб/модерации.

## Club (0007)

Права отделены от провайдера в billing/service; Telegram webhook — адаптер.
club_grants содержит оплаченные периоды/расходуемые остатки, club_orders — снимок
серверного заказа, club_styles — уникальную идентичность, club_uses — идемпотентные
возвраты. Изменения сериализуются существующей блокировкой User, расходы входят
в транзакцию действия. Доступ не зависит от клиентского состояния. Подробнее и
границы отключённых продаж — [club.md](club.md).

## Reuse and request lifecycle — 2026-10-08

`web/src/main.tsx` only boots the app. `App.tsx` renders registration/profile UI;
`profile/useRegistration` coordinates the steps using `useProfileEditor`,
`useProfilePhotos`, and `useTelegramSession`. `shared` owns image validation,
search normalization, async action guards, object URL lifecycle, and polling.

Dating uses typed `DatingGateway` contracts. `apiDatingGateway` calls the server;
`createDemoGateway` owns isolated in-memory preview state. Domain types no longer
come from the demo module. `useDiscovery`, `useChatMessages`,
`useClubEntitlements`, `useSwipeGesture`, and `usePhotoCarousel` separate state
from rendering. Portrait and Dialog remain shared UI components.

Requests have bounded timeouts and support cancellation, including private image
reads. Chat polling runs five seconds after the previous poll completes, pauses
in hidden tabs, backs off on errors, and aborts on conversation changes. Message
and rewind retry IDs survive failed requests. An unknown Club status is distinct
from a confirmed unpaid subscription; the server still decides access.

Profile photo metadata loads before discovery, while image downloads wait until
the photo editor/profile is visible and run at most two at a time. The new additive
`PUT /profile/photos` endpoint atomically removes/reorders photos and rejects a
stale `expected_ids` set. A lost response triggers metadata reconciliation. Legacy
photo endpoints remain compatible. File deletion follows DB commit; the local
cleanup loop reclaims unreferenced photo files older than 48 hours after crashes.
This is a local adapter recovery mechanism, not a production outbox.

Backend authentication dependencies live in `auth/dependencies.py`; profile routes
live in `profiles/routes.py`. Verification validity constants have one source.
`dating.service.people` loads authorized cards in three queries per non-empty
page, projecting only active public Club styles. Chat lists retrieve last-message
text in their page query. Eligibility, blocking, locks and credit consumption
remain server-side. No schema migration is required for these changes.

Hashed public assets use immutable caching; private API responses and photos
retain `no-store`. Frontend tests run locally; the prepared CI/snapshot workflow patch requires
GitHub workflow write permission before publishing. Git snapshots still exclude
user data, secrets and database backups. Production storage/reviewer workflows,
checkout, push delivery and load testing remain separate release work.
