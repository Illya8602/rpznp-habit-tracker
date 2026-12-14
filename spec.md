# Specification — Habit Tracker API

## 1. Domain Entities & ER Model

- Habit: id (UUID), userId (UUID), title (string), frequency (daily/weekly), createdAt (datetime)
- HabitLog: id (UUID), habitId (UUID), completedAt (datetime), notes (string)

Habit (1:N) -> HabitLog

## 2. API Scenarios & Behavior

1. POST /habits — Створення нової звички (201 Created)
2. GET /habits — Отримання списку звичок користувача (200 OK)
3. POST /habits/:id/logs — Відмітка виконання звички з перевіркою повторів за день (201 Created / 409 Conflict)
4. GET /habits/:id/analytics — Розрахунок поточного streak (послідовних днів) та загальної статистики (200 OK)
5. GET /health — Перевірка готовності сервісу та бази даних (200 OK)
6. GET /version — Повернення SHA задеплоєного коміту та версії сервісу (200 OK)

## 3. Database Schema & SQL Queries

CREATE TABLE habits (
id UUID PRIMARY KEY,
user_id UUID NOT NULL,
title VARCHAR(255) NOT NULL,
frequency VARCHAR(50) NOT NULL,
created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE habit_logs (
id UUID PRIMARY KEY,
habit_id UUID NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
notes TEXT
);

-- Query to fetch habit analytics without N+1
SELECT h.id, h.title, COUNT(l.id) as total_logs, MAX(l.completed_at) as last_completed
FROM habits h
LEFT JOIN habit_logs l ON h.id = l.habit_id
WHERE h.id = $1
GROUP BY h.id, h.title;

## 4. Acceptance Criteria

- Усі API сценарії працюють через In-Memory сховище та через PostgreSQL.
- Кожен лог запиту містить processId без його передачі через параметри функцій (використовується AsyncLocalStorage).
- Виникнення помилки обробляється єдиним глобальним setErrorHandler.

## Task 3 — Testing & Mutation Testing Specification

### 1. Unit Testing Target & Coverage

- Target module: src/domain/streak-calculator.ts (pure streak and weekly progress calculation).
- Pure logic: no DB, network, filesystem, or Date.now() / new Date() inside pure functions; now: Date is passed explicitly.
- Target: 100% branch coverage and mutation testing with @stryker-mutator/core.

### 2. Integration & E2E Testing

- Integration (tests/integration): tests PostgresHabitRepository and HabitService against real PostgreSQL initialized via repo.init(), truncating habit_logs, habits between tests.
- E2E (tests/e2e): tests HTTP routes (POST /habits, GET /habits, POST /habits/:id/logs, GET /habits/:id/analytics, plus 404 / 409) via Fastify inject() backed by real PostgreSQL.

### 3. Acceptance Criteria

- Isolated test PostgreSQL on port 5436 (habit_tracker_test).
- Single command make test starts test DB, waits for readiness, and runs unit + integration + e2e tests.
- Running make test twice consecutively passes without failures or state leakage.
- Single command make mutation runs Stryker scoped strictly to src/domain/streak-calculator.ts.

## Task 4 — CI/CD і розгортання

### 1. Перевірки в CI та політика мерджу

- Обов'язкові перевірки перед мерджем у `main`: форматування коду, лінтер, перевірка типів, валідація повідомлень комітів і назви PR, усі тести, збірка проєкту та базова перевірка безпеки (`npm audit`).
- Якщо хоча б один крок падає — мердж у `main` блокується.

### 2. Деплой на стейдж (CD)

- Деплой на Render.com як Web Service через Docker-образ, база — керована Render PostgreSQL.
- Після того як у GitHub Actions успішно проходять усі перевірки на гілці `main`, деплой на стейдж тригериться автоматично через Deploy Hook — без SSH-доступу на сервер і без підключення CI-раннера напряму до БД.

### 3. Міграції без простою

- Швидкі зміни схеми накатуються в entrypoint-скрипті при старті контейнера перед запуском сервера.
- Створення індексів (`CONCURRENTLY`) та оновлення даних виносяться в окремий неблокуючий крок, щоб не тримати таблиці.
- Початкове заповнення даних (`seed`) винесено в окремий скрипт.
- Нова версія отримує трафік лише після успішної відповіді `GET /health`.

### 4. Ендпоінт /version

- `GET /version` повертає SHA задеплоєного коміту (`GIT_SHA`) та версію застосунку.

## Task 5 — Перформанс і винесення бібліотеки

Для оцінки продуктивності бекенду ми тестуємо виключно API-ендпоінти, оскільки фронтенд у цьому проєкті відсутній і перевірки інтерфейсу не потрібні. Команда `make load` проганяє два основні сценарії: інтенсивне читання аналітики та змішаний трафік, де читання комбінується із записом нових логів. Під час тестів ми знімаємо пропускну здатність (`RPS`), затримки відповідей (`p50`, `p95`, `p99`), навантаження на процесор (`CPU`), споживання оперативної пам'яті (`RSS`), а також аналізуємо плани виконання SQL-запитів через `EXPLAIN ANALYZE`.

Уся логіка обчислення поточного стріку, тижневого прогресу та загальної статистики виноситься в окремий пакет `packages/habit-analytics`. Головна вимога до цієї бібліотеки полягає в повній ізоляції від фреймворків і драйверів бази даних, тому всередині не має бути жодного імпорту `fastify`, `kysely` чи `pg`. Усі зовнішні залежності, як-от доступ до даних, логування та отримання поточного часу (`now`), прокидаються ззовні через прості контракти-інтерфейси.

Завдання вважається виконаним, коли локально працюють команди `make load` і `make profile`, а в документації зафіксовані чіткі метрики продуктивності «до» і «після» оптимізації. Бізнес-логіка в `packages/habit-analytics` має бути покрита швидкими unit-тестами без підключення до реальної БД, архітектурні зміни описані в ADR-0007, а задеплоєний на Render сервіс на запит `GET /version` повертає хеш останнього коміту.
