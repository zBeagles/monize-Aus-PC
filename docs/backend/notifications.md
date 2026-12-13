# Backend: notifications and recipient-locale copy

The one transport boundary, the one writer of the notifications table, collapse keys, and copy composed outside a request. Read this before producing a notification, touching `src/notification-center/`, or composing an email body.

Paths beginning with `src/`, `test/` or `scripts/`, and layer configuration filenames, are relative to `backend/`; other source paths are relative to `backend/src/`. Explicit repository prefixes are preserved. `backend/CLAUDE.md` is the short index; this document is where the reasoning lives.

## A business feature asks for a notification; it never imports a transport

Budgets, bills, backups and imports call the notification layer and let it
decide the wire: the in-app row is always written, the immediate email follows
the user's matrix cell and throttle (`NotificationDispatchService`), and the
Windows desktop app raises a native notification from the unread rows the page
already reads (`desktop/src/notifications.ts`, `notification_preferences.desktop`,
`desktop_notification_config`). There is no server-side push: monizeAUD runs only
as the Windows desktop app, so Web Push, UnifiedPush and the browser service
worker were removed, along with their tables, VAPID key pair and settings.

## The notifications table has one writer

`NotificationService.create` (`src/notification-center/notification.service.ts`)
is the only producer write door. Backup restore preserves archive IDs and
timestamps through its own insert, using the same `notification-bounds.ts`
helpers via `boundRestoredNotification`. For producer writes,
`notification-write-door.spec.ts` fails on a second door. A producer decides
*what* to say; the row's shape is not its decision. There were three writers
with three opinions -- a raw `INSERT` for budget alerts with its own conflict
target and no title bound, an entity `save` for bill reminders with no conflict
handling at all, and a second raw `INSERT` for system alerts with its own
truncation helpers -- so every rule the row must obey held on one path and not
the others.

Two consequences worth knowing before you add a producer. The insert is
`ON CONFLICT DO NOTHING` with **no conflict target**, which covers both unique
indexes at once (the fingerprint for a budget notification, the dedupe key for a
system one) -- a producer does not know which applies to it, and does not have
to; `null` back means somebody else holds this notification, so it is not yours
to email about, and that is the normal case rather than an error. And **reads
are deliberately not centralized**: a producer's own de-duplication query is
about its candidates, not about the reader's list.

A row's `period_start`, when the producer passes none, is the recipient's own
day (`userTodayYMD`), never the UTC day. The read of the recipient's preference
row runs under the ambient context: the owner's `withUserContext` or a
`withSystemContext` bypass sees it. A producer that groups or de-duplicates by
day passes its own `periodStart` from the same user day.

`category` is derived (`notificationCategoryOf`), never stored -- see migration
179's header for why, and `notification-category.spec.ts` asserts the column's
absence against `schema.sql`.

The HTTP surface lives in its own module (`notification-api.module.ts`) because
it needs producers: bill reminders and shared-expense delivery backlogs are
materialized on the owner's full-list read, never on a delegate or unread-only
read. Put those edges on `NotificationCenterModule` and every producer
of a notification lands on a require cycle with budgets.

## A movement alert is written before its baseline

**Do the thing, then write down what happened (A26-L28).** `PortfolioMovementAlertService` calls `notify` first and stores the new baseline after it returns. A failed `notify` leaves the old baseline, so the next run measures the same movement; the per-day dedupe key (`portmove:<currency>:<day>`) makes the retry harmless. A `null` from `notify` means another replica wrote today's alert, and the baseline still moves.

## Copy composed outside a request is rendered in the recipient's locale

`emailTranslator(i18n, lang)` with `resolveUserEmailLocale` composes an email in
a cron or a background write with no request locale to inherit, so it resolves
the recipient's stored `user_preferences.language`. Reuse those two; a second
locale resolver is how the answers drift.

Notification email bodies and dynamic subjects go through `notificationEmailCopy`
(`src/notifications/notification-email-copy.ts`) at delivery time, including
immediate dispatch, admin alerts and budget digests. Supply the snapshot's currency
in `data`; missing facts on legacy rows retain the stored copy rather than inventing
amounts or currency. HTML templates escape the composed strings once.
