# Defense — Task 3: Testing & Mutation Testing (`rpznp-habit-tracker`)

## 1. Що я просив у AI

Зафіксувати специфікацію тестування у `spec.md`, винести детерміновану логіку підрахунку стріку в `src/domain/streak-calculator.ts` (без прихованого `new Date()` та I/O), побудувати 3 рівні тестів у Vitest проти ізольованого PostgreSQL у Docker (`docker-compose.test.yml`, `TRUNCATE`) і провести мутаційний аналіз через Stryker (`ai/03-testing-and-mutation.md`).

## 2. Топ-3 розбіжності (spec ↔ вихід AI / початкова реалізація)

1. **Підрахунок стріку та майбутні дати не були підключені в `HabitService` (`src/domain/streak-calculator.ts`, `src/domain/habit.service.ts`):** у коміті `0fac1f8` `getAnalytics` рахував лише `totalCompletions` і брав `lastCompletedAt` з невпорядкованої вибірки без розрахунку `streak`, а перша версія `streak-calculator.ts` помилково зараховувала майбутні дати (`completedAt > now`) до серії. Виправлено фільтрацією майбутніх дат у `259949a` та підключенням `calculateHabitStreak` і максимуму `lastCompletedAt` у `HabitService.getAnalytics` в коміті `2a6ee37` (`ai/03-testing-and-mutation.md`, Phase 1, 3, 4).
2. **Прогалина тестування невідсортованих записів (`tests/unit/streak-calculator.test.ts`):** початкові unit-тести передавали вже відсортовані дати, через що 3 мутанти на `.sort((a, b) => b - a)` виживали в Stryker (87.27%). Додано тест із невідсортованим входом, що підняло мутаційний бал до 94.64% у коміті `259949a` (`ai/03-testing-and-mutation.md`, Phase 3).
3. **Запуск сервера при імпорті `src/index.ts` у `smoke.test.ts` та гонки тестової БД (`src/index.ts`, `docker-compose.test.yml`, `Makefile`):** у коміті `0fac1f8` імпорт `src/index.ts` під час `smoke.test.ts` відкривав порт `3000`. У комітах `259949a` → `2a6ee37` виділено `buildApp()` у `src/app.ts`, додано перевірку `isDirectRun` у `src/index.ts`, окремий Docker Compose проєкт на порту `5436` і `--fileParallelism=false` (`ai/03-testing-and-mutation.md`, Phase 2, 4).

## 3. Ключове рішення

Ізоляція тестового PostgreSQL у окремому контейнері (`port 5436`, `habit_tracker_test`) із детермінованим очищенням бізнес-таблиць через `TRUNCATE TABLE habit_logs, habits RESTART IDENTITY CASCADE` перед кожним тестом зафіксована в `adr/0005-test-database-isolation-and-truncation.md`.

## 4. Перевірка

- **Команди:** `make check`, подвійний послідовний прогін `make test && make test` (4 файли, 13 тестів — 100% pass без витоків стану) та `make mutation`.
- **Мутаційний аналіз (`src/domain/streak-calculator.ts`):** 56 мутантів, **53 убито (94.64%)**, **3 вижило** — усі 3 класифіковані як **еквівалентні**:
  - `if (uniqueDayIndices.length > 0)` → `>= 0` та `true` (ряд. 41): при порожньому масиві `latestDay === undefined`, і `todayIndex - undefined <= 1` (`NaN <= 1`) завжди `false`.
  - `for (let i = 1; i < uniqueDayIndices.length; ...)` → `i <= uniqueDayIndices.length` (ряд. 45): на межі `uniqueDayIndices[i] === undefined`, `NaN === 1` дає `false` і цикл миттєво переривається.

# Defense — Task 4: CI/CD & Deployment (`rpznp-habit-tracker`)

## 1. Що саме робив у завданні

У четвертій лабі я налаштував CI/CD і задеплоїв наш бекенд на Render. Для початку додав у API два ендпоінти: `/health`, щоб бачити, чи працює сервер і чи є конект до бази, та `/version` — віддає версію та SHA коміту поточної збірки. Потім розділив міграції бази, написав `Dockerfile`, щоб пакувати бекенд у контейнер, і налаштував GitHub Actions. Тепер перед кожним мерджем запускаються лінтери, тести на реальному Postgres і тестова збірка Docker-образу, а коли код потрапляє в `main` — усе автоматично летить на Render.

## 2. Які три проблеми виникли під час роботи

Під час налаштування вилізло три нюанси. Перший: у п'ятому PR збірка Docker впала з помилкою `husky: not found`. Виявилося, що `npm ci --omit=dev` намагався запустити скрипт `prepare`, а самого `husky` у продакшн-залежностях немає — пофіксив це прапорцем `--ignore-scripts`. Другий момент — міграції: довелося розбити їх на два скрипти. Тепер при старті контейнера через `migrate-schema.ts` швидко накатуються тільки таблиці, а індекси створюються окремо через `CREATE INDEX CONCURRENTLY`, щоб база не блокувалася під час оновлення сервісу. І третє: я вимкнув стандартний Auto-Deploy на самому Render, бо він би викатував код одразу після пушу в обхід тестів. Замість цього підв'язав у GitHub Actions секретний `RENDER_DEPLOY_HOOK_URL`, щоб деплой стартував тільки після того, як усе позеленіє в `main`.

## 3. Головне рішення

Головна ідея була в тому, щоб закрити гілку `main` через GitHub Ruleset (`protect-main`) і напряму зав'язати деплой на тести. Тепер пушити прямо в `main` не можна. Щоб влити PR, треба, щоб його назва відповідала правилам, пройшли всі тести і зібрався Docker-образ. І тільки після цього Deploy Hook сам оновлює стенд.

## 4. Як перевіряв, що все працює

Тестував у кілька кроків. Спочатку переконався, що захист працює: коли в PR #5 впав білд через `husky`, GitHub заблокував кнопку мерджу. Після фіксу все позеленіло, PR змерджився в `main`, і сервіс сам розгорнувся на Render за посиланням `https://rpznp-habit-tracker.onrender.com`. Далі я перевірив сервер запитами через `curl`: `/health` віддав 200 і `{"status":"ok","db":"ok"}`, `/version` теж повернув 200 з версією 0.1.0, а через `POST` і `GET /habits` я створив тестовий запис і переконався, що він коректно зберігається в базу на Render та повертається назад.

# Defense — Task 5: Performance & DI Library Extraction (`rpznp-habit-tracker`)

## 1. Що саме робив у завданні

У п'ятій лабі я провів навантажувальне тестування та CPU-профілювання нашого API на 25 000 записів у `habit_logs`, знайшов головне вузьке місце в обчисленні аналітики звичок, виніс модуль аналітики в окрему незалежну бібліотеку `packages/habit-analytics` із Dependency Injection та оптимізував роботу з датами й SQL-агрегацією.

## 2. Які три проблеми виявили заміри та що було виправлено

1. **Масовий парсинг дат у Node.js (`parseDate` + тиск на Garbage Collector):** попри те, що PostgreSQL віддавав 1 500 записів по індексу `idx_habit_logs_unique_daily` за `0.197 ms`, драйвер `pg` та репозиторій на кожен запит `GET /habits/:id/analytics` парсили 1 500 таймстемпів у `Date` (`parseDate` — 293 хіти у V8) і створювали проміжні масиви (`GC` — 126 хітів, `Event Loop Delay p99 = 41.78ms`). Перенесення агрегації унікальних днів (`COUNT`, `MAX`, `ARRAY_AGG(DISTINCT ... DESC)`) у `getHabitCompletionSnapshot` повністю прибрало `parseDate` з топу хотспотів і зменшило споживання пам'яті в профілі з `341.3MB` до `137.5MB`.
2. **Зайвий `SELECT` при відмітці виконання (`HabitService.logCompletion`):** перед вставкою запису сервіс робив додатковий запит `findLogToday`, хоча в БД уже є унікальний індекс `idx_habit_logs_unique_daily`, який повертає код `23505` і мапиться в `409 ConflictError`. Видалення зайвого запиту прискорило змішаний трафік до `2213.4 RPS` (`p95 = 16ms`).
3. **Тісна зв'язаність аналітики з інфраструктурою:** розрахунок стріків та аналітики був прив'язаний до доменного сервісу застосунку. Ми виділили чистий пакет `packages/habit-analytics` із фабрикою `createHabitAnalyticsService` та інтерфейсами `HabitAnalyticsDataSource`, `AnalyticsLogger` і `now`, що дозволило тестувати сервіс аналітики ізольовано без БД і Fastify.

## 3. Ключове рішення

Винесення бібліотеки `packages/habit-analytics` на чистому TypeScript з інверсією залежностей через фабрику `createHabitAnalyticsService` та перенесенням агрегації унікальних днів на рівень PostgreSQL зафіксовано в `adr/0007-habit-analytics-di-and-performance.md`.

## 4. Перевірка («ДО» vs «ПІСЛЯ»)

- **Read-Heavy (`make load`):** пропускна здатність зросла з `577.6–594.0 RPS` до `1878.0–2070.0 RPS` (**×3.5**), затримка `p95` знизилася з `57–62ms` до `17–20ms`.
- **Mixed Traffic (`make load`):** зростання з `627.2 RPS` (`p95 = 56ms`) до `2213.4 RPS` (`p95 = 16ms`) при `0` помилок.
- **V8 CPU Profile (`make profile`):** `CPU time` скоротився з `2155.9ms` до `604.1ms` (−72%), `Event Loop Delay p99` — з `41.78ms` до `19.96ms`.
- **Якість та інженерія:** `make check`, `make test` та `make mutation` (Stryker по `packages/habit-analytics/src/streak-calculator.ts`) проходять успішно.
