# Campus Match — основа Telegram Mini App

Рабочее техническое имя, не утверждённый бренд. Версия 0.1.0 — каркас сервера,
а не готовый дейтинг и не публичный запуск.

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

## Границы первой версии

`/api/v1/auth/telegram/verify` только проверяет Telegram-личность: не создаёт аккаунт,
не выдаёт сессию и не подтверждает возраст/статус студента. Интерфейс Mini App,
бот, анкеты, мэтчи, очередь и файловое хранилище — следующие этапы.
Не выставлять этот каркас в публичный production до выполнения docs/roadmap.md.

Архитектура: [docs/architecture.md](docs/architecture.md).
Версии и восстановление: [docs/releasing.md](docs/releasing.md).
