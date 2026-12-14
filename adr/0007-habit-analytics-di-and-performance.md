# 0007. Винесення аналітики звичок у бібліотеку з DI та оптимізація гарячого шляху

Date: 2026-12-14

## Status

Accepted

## Context and Problem Statement

Навантажувальне тестування (`make load`) та CPU-профілювання V8 (`make profile`) на наборі з 25 000 записів `habit_logs` показали, що ендпоінт `GET /habits/:id/analytics` є CPU-bound вузьким місцем застосунку:

- При `I/O & DB wait: 0.0ms` витрачалося `2155.9ms` CPU time на 400 запитів (`Event Loop Delay p99 = 41.78ms`, `RSS = 341.3MB`).
- Головними хотспотами V8 були `parseDate` (`293` хіти), збирач сміття `GC` (`126` хітів) та `slice`/`utf8Slice` (`127` хітів), спричинені повним вичитуванням усіх рядків `habit_logs` (`SELECT *`), парсингом тисяч міток часу в `Date` та повторним мапінгом/сортуванням у `calculateHabitStreak`.
- Крім того, логіка розрахунку стріків та аналітики була тісно зв'язана з доменним сервісом основного застосунку.

## Decision Drivers

- Зменшити навантаження на CPU, тиск на Garbage Collector та затримки `p50`/`p95`/`p99` для `GET /habits/:id/analytics`.
- Ізолювати розрахунок стріків та аналітики в незалежний пакет `packages/habit-analytics` на чистому TypeScript без прив'язки до Fastify, Kysely, `pg` чи `pino`.
- Забезпечити передачу джерела даних, логера та годинника (`now`) через типізовані інтерфейси у фабрику (`createHabitAnalyticsService`).
- Зберегти повну зворотну сумісність із наявними unit-, integration-, e2e- та mutation-тестами (`stryker`).

## Considered Options

1. **Залишити аналітику в `src/domain` і додати in-memory кеш у Node.js** — прискорює повторні читання, але ускладнює інвалідацію кешу при мутаціях у багатопроцесному середовищі та не вирішує проблему зв'язаності коду.
2. **Винести пакет `packages/habit-analytics` із DI та перенести агрегацію унікальних днів на рівень SQL-запиту (`getHabitCompletionSnapshot`)** — усуває передачу й парсинг тисяч рядків у драйвері `pg`, прибирає алокації в циклі та створює чисту архітектурну межу модуля.

## Decision Outcome

Обрано **варіант 2**:

- Створено незалежний модуль `packages/habit-analytics`, який експортує фабрику `createHabitAnalyticsService`, чисту функцію `calculateHabitStreak` та контракти `HabitAnalyticsDataSource`, `AnalyticsLogger` і `HabitCompletionSnapshot`.
- `PostgresHabitRepository` реалізує `getHabitCompletionSnapshot` одним SQL-запитом із використанням індексу `idx_habit_logs_unique_daily`, повертаючи лише `total_completions`, `last_completed_at` та відсортований за спаданням масив цілочисельних індексів унікальних днів (`int[]`).
- `HabitService.logCompletion` позбувся попереднього `SELECT` (`findLogToday`), покладаючись на унікальний індекс БД (`23505` -> `ConflictError`).

### Consequences

- **Позитивні:** усунуто тисячі викликів `parseDate` і проміжних алокацій масивів на кожен запит аналітики; бібліотека `packages/habit-analytics` не має зовнішніх runtime-залежностей і легко тестується через стаб-реалізації інтерфейсів.
- **Негативні:** з'явився додатковий контрактний метод `getHabitCompletionSnapshot` у `IHabitRepository`, який потрібно підтримувати в усіх реалізаціях репозиторію (PostgreSQL та InMemory).
