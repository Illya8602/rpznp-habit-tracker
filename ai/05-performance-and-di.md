# Prompt & Decision Log — Task 5 (Performance & DI Library Extraction)

## Phase 1 — Уточнення специфікації (власноручні відповіді автора)

### Питання асистента (дослівно)

1. Які типові сценарії навантаження будемо тестувати в `make load`?
2. Які метрики перформансу фіксуємо як базову лінію і критерій успіху?
3. Який модуль очікувано є найвразливішим і як ми його винесемо в окрему бібліотеку з DI?
4. Чи робимо ми перевірку фронтенду (Lighthouse / web-vitals), чи у нас чистий API-сервіс?

### Відповідь автора (дослівно)

> У make load ми тестуватимемо два основні сценарії: масове читання списку звичок та їхньої статистики через GET /habits і GET /habits/:id/analytics, а також змішаний трафік, де до читання додаються активні відмітки виконання POST /habits/:id/complete. Для оцінки результатів зафіксуємо час відповіді API (p50, p95, p99), пропускну здатність у RPS, навантаження на CPU та пам'ять Node.js, а також реальний час виконання запитів у PostgreSQL і кількість просканованих рядків через EXPLAIN ANALYZE. Найвразливішим місцем очікувано є розрахунок стріків та аналітики, тому ми винесемо його в незалежний пакет packages/habit-analytics на чистому TypeScript, куди доступ до бази, логер і поточний час передаватимуться через інтерфейси у фабрику без жодної прив'язки до Fastify чи Kysely. Оскільки проєкт являє собою чистий бекенд-API без клієнтської частини, перевірки фронтенду на кшталт Lighthouse чи Web Vitals у специфікації фіксуємо як N/A і повністю зосереджуємося на сервері та базі даних.

### Підсумок Phase 1

На основі відповіді автора оформлено розділ `Task 5 — Перформанс і винесення бібліотеки` у `spec.md` (з приведенням роута `/complete` до фактичного `POST /habits/:id/logs` із контракту API).

## Phase 2 — Заміри базової лінії («ДО»)

На наборі даних із 500 звичок та 25 000 записів `habit_logs` (1 500 логів на цільовій звичці):

- **`EXPLAIN ANALYZE` (`SELECT * FROM habit_logs WHERE habit_id = $1`):** `Bitmap Index Scan on idx_habit_logs_unique_daily` + `Bitmap Heap Scan` (`1500 rows`, `Execution Time: 0.197 ms`, `shared hit=30`). База даних працює швидко; вузьке місце знаходиться в Node.js.
- **`make load` (ДО):**
  - Read-Heavy (`GET /habits` + `GET /habits/:id/analytics`): `RPS = 577.6 – 594.0` | `p50 = 41–42ms` | `p95 = 57–62ms` | `p99 = 68–69ms` | `RSS = 336.5MB`.
  - Mixed Traffic (`+ POST /habits/:id/logs`): `RPS = 627.2` | `p50 = 38ms` | `p95 = 56ms` | `p99 = 59ms` | `RSS = 339.5MB`.
- **`make profile` (400 x `GET /habits/:id/analytics`, ДО):**
  - `Wall time: 1495.3ms`, `CPU time: 2155.9ms` vs `I/O & DB wait: 0.0ms` (100% CPU-bound).
  - `Event Loop Delay: p50 = 19.97ms | p99 = 41.78ms`, `RSS = 341.3MB`.
  - Top V8 CPU Hotspots: `parseDate` (`293` хіти), `(garbage collector)` (`126` хітів), `slice`/`utf8Slice` (`127` хітів), `calculateHabitStreak` (`48` хітів).

## Phase 3 — Архітектурний рефакторинг (DI) та оптимізація

1. **Винесення бібліотеки `packages/habit-analytics` (`adr/0007-habit-analytics-di-and-performance.md`):**
   - Створено незалежний пакет `@rpznp/habit-analytics` на чистому TypeScript без жодних імпортів Fastify, Kysely, `pg` чи `pino`.
   - Залежності (`dataSource: HabitAnalyticsDataSource`, `logger: AnalyticsLogger`, `now?: () => Date`) передаються через типізовані інтерфейси у фабрику `createHabitAnalyticsService`.
2. **Оптимізація гарячого шляху:**
   - У `PostgresHabitRepository.getHabitCompletionSnapshot` замість передачі й парсингу 1 500 рядків у `pg` агрегація (`COUNT`, `MAX`, `ARRAY_AGG(DISTINCT ... ORDER BY ... DESC)`) виконується в PostgreSQL і повертає компактний знімок із цілочисельними індексами днів (`int[]`).
   - У `HabitService.logCompletion` прибрано зайвий попередній `SELECT` (`findLogToday`), оскільки композитний унікальний індекс БД (`23505` → `ConflictError`) гарантує захист від дублікатів за день.

## Phase 4 — Заміри після оптимізації («ПІСЛЯ») та перевірка якості

- **`make load` (ПІСЛЯ):**
  - Read-Heavy: `RPS = 1878.0 – 2070.0` (**+248%, ×3.5**) | `p50 = 11–13ms` | `p95 = 17–20ms` | `p99 = 18–23ms` | `RSS = 297.9MB`.
  - Mixed Traffic: `RPS = 2213.4` (**+253%, ×3.5**) | `p50 = 11ms` | `p95 = 16ms` | `p99 = 17ms` | `RSS = 304.1MB`.
- **`make profile` (ПІСЛЯ):**
  - `Wall time: 452.2ms` (−70%), `CPU time: 604.1ms` (−72%), `Event Loop Delay: p50 = 10.40ms | p99 = 19.96ms` (−52%), `RSS = 137.5MB` (−60%).
  - `parseDate` та `calculateHabitStreak` повністю зникли з топу CPU-хотспотів V8.
