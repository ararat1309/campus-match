# MSMA — Moscow State Meet App

Версия 0.2.0 — первый тестовый путь: Telegram → вход → личный черновик анкеты.
Репозиторий campus-match и внутренний Python-пакет campus сохраняют прежние имена.
Это закрытая разработка, не публичный дейтинг.

## Что уже есть

- FastAPI: liveness, readiness с проверкой БД и версии схемы, OpenAPI.
- Проверка подписи Telegram initData, срока действия, дубликатов и структуры пользователя.
- PostgreSQL: пользователи, университеты, членство и отдельный признак подтверждения обучения.
- Миграции Alembic, фиксированные зависимости с хешами, контейнер без root.
- Тесты безопасности, PostgreSQL integration tests, GitHub Actions и правила изменения кода.

## Запуск

Нужны Python 3.11 и Docker Compose. Из корня репозитория:

```sh
cp .env.example .env
docker compose up --build
```

API: http://localhost:8000/docs. `/health/live` проверяет процесс,
`/health/ready` — доступность мигрированной БД. При пустом токене проверка Telegram
возвращает 503. Реальный токен хранить только в `.env` или менеджере секретов.

Без Docker можно запустить API (readiness останется 503 до подключения PostgreSQL):

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install --require-hashes -r requirements-dev.lock
PYTHONPATH=src uvicorn campus.main:create_app --factory --host 127.0.0.1
```

## Проверки

```sh
ruff check .
ruff format --check .
pytest -q
# Только на отдельной тестовой PostgreSQL:
export CAMPUS_DATABASE_URL=postgresql+psycopg://campus:campus@localhost:5432/campus_test
export TEST_DATABASE_URL="$CAMPUS_DATABASE_URL"
alembic upgrade head
alembic check
pytest -q
```

Обновление зависимостей: `uv lock`, затем `uv export --no-dev --no-emit-project -o requirements.lock`
и `uv export --no-emit-project -o requirements-dev.lock`. Все три файла включать в один PR.

## Mini App

```sh
cd web
npm ci
npm run dev
```

Открыть http://127.0.0.1:5173/?preview=1 для демонстрации без Telegram.
Демо хранит данные только в памяти страницы и не отправляет их на сервер.
В production-сборке деморежим отсутствует. `npm run build` создаёт web/dist,
который FastAPI отдаёт с `/`. Docker собирает интерфейс вместе с сервером.

## Telegram и границы версии

Подключение: [docs/telegram-setup.md](docs/telegram-setup.md).
`POST /api/v1/auth/telegram/session` проверяет initData, однократно обменивает его
на часовую отзываемую сессию и создаёт внутреннего пользователя. Токен сессии хранится
в памяти клиента; в БД — только SHA-256. Перезагрузка может потребовать повторного
открытия Mini App из бота. `DELETE /api/v1/auth/session` отзывает текущую сессию.
`GET/PUT/DELETE /api/v1/profile` работают только с личным черновиком владельца.
В интерфейсе доступны поиск по 24 вузам Москвы, возраст и примерка до 6 фото.
Фото хранятся только в памяти браузера до обновления страницы; серверного хранения
фото, публичной ленты и мэтчей пока нет.
Добавлены светлая/тёмная темы и уровни обучения: бакалавриат (4 курса),
специалитет (5), магистратура (2). Галочка 18+ убрана; возраст проверяется сервером.
Проверка студентов доступна локально: загрузка документа, ручное решение оператора,
серверный запрет доступа до одобрения. [Инструкция проверяющего](docs/student-verification.md).
Источники каталога: [docs/universities.md](docs/universities.md).
Старый `/auth/telegram/verify` сохранён для совместимости; он не выдаёт сессию.

До публичного запуска нужны ingress rate limiting, лимит тела запроса, политики
обработки данных, подтверждение вуза, модерация и производственная инфраструктура.
Часовая очистка истёкших сессий: `PYTHONPATH=src python scripts/cleanup_sessions.py`.

Архитектура: [docs/architecture.md](docs/architecture.md).
Версии и восстановление: [docs/releasing.md](docs/releasing.md).


### Расширенная анкета (локальная разработка)

8 шагов: имя/возраст → вуз → проверка → фото → о себе → языки/зодиак/питомцы
→ параметры/привычки → места. Минимум одно фото обязательно. Остальные новые
поля можно пропустить. Каталоги языков и заведений общие для интерфейса и API;
источники мест — docs/venues.md, филиалов — docs/universities.md.

В Telegram-режиме фотографии сохраняются в закрытом локальном каталоге
`.private-profile-photos` (CAMPUS_PROFILE_PHOTO_DIRECTORY), читаются только
владельцем с действующей сессией и удаляются при удалении анкеты. Снимки
перекодируются в JPEG без EXIF; до 6 штук, 5 МБ и 24 мегапикселей на входе.
`POST /api/v1/profile/complete` проверяет подтверждение студента и наличие фото.
Удаление последнего фото отзывает завершённость анкеты. Лента пока заглушка.

В `?preview=1` нет сервера или постоянного сохранения: после обновления
страницы тестовые данные исчезают. Production/staging загрузка отключена до
подключения объектного хранилища, модерации и распределённых лимитов.
