import { decode } from "he";

import { NotificationDispatchService } from "./notification-dispatch.service";
import {
  Notification,
  NotificationCategory,
  NotificationSeverity,
  NotificationType,
} from "../notification-center/entities/notification.entity";
import { User } from "../users/entities/user.entity";
import * as scopedDb from "../common/db/scoped-db";

jest.mock("../common/db/scoped-db");

describe("NotificationDispatchService", () => {
  let service: NotificationDispatchService;
  let create: jest.Mock;
  let resolveDelivery: jest.Mock;
  let translate: jest.Mock;
  let sendMail: jest.Mock;
  let getStatus: jest.Mock;
  let query: jest.Mock;
  let userRepo: Record<string, jest.Mock>;
  let prefRepo: Record<string, jest.Mock>;

  const row = (over: Partial<Notification> = {}): Notification =>
    ({
      id: "n1",
      userId: "u1",
      type: NotificationType.OVER_BUDGET, // -> BUDGETS
      severity: NotificationSeverity.WARNING,
      title: "Groceries over budget",
      message: "You have spent 105% of Groceries.",
      target: "/budgets/b1",
      data: {},
      dedupeKey: null,
      createdAt: new Date("2026-09-02T10:00:00Z"),
      ...over,
    }) as Notification;

  beforeEach(() => {
    create = jest.fn().mockResolvedValue(row());
    resolveDelivery = jest.fn().mockResolvedValue({
      emailNotification: false,
      throttleMinutes: 0,
    });
    sendMail = jest.fn().mockResolvedValue(undefined);
    getStatus = jest.fn().mockReturnValue({ configured: true });
    query = jest.fn().mockResolvedValue([{ suppress: false }]);
    userRepo = {
      findOne: jest.fn().mockResolvedValue({ email: "u1@example.com" }),
    };
    prefRepo = { findOne: jest.fn().mockResolvedValue({ language: "en" }) };
    translate = jest.fn(
      (_k: string, o?: { defaultValue?: string }) => o?.defaultValue,
    );

    const manager = {
      query,
      getRepository: (entity: unknown) =>
        entity === User ? userRepo : (prefRepo as unknown),
    };
    (scopedDb.withScopedDb as jest.Mock).mockImplementation(
      (_ds: unknown, fn: (m: unknown) => unknown) => fn(manager),
    );

    service = new NotificationDispatchService(
      {} as never,
      { create } as never,
      { resolveNotificationDelivery: resolveDelivery } as never,
      { getStatus, sendMail } as never,
      { get: (_k: string, d: string) => d } as never,
      { translate } as never,
    );
  });

  it.each([false, true])(
    "localizes immediate email and reminder re-emits in the recipient locale (%s)",
    async (reminder) => {
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 0,
      });
      prefRepo.findOne.mockResolvedValue({ language: "xx" });
      const stored = row({
        type: NotificationType.BALANCE_BELOW_THRESHOLD,
        data: {
          accountName: "Current",
          balance: -25,
          threshold: 0,
          currencyCode: "PLN",
          ...(reminder ? { reminderId: "rem-1" } : {}),
        },
      });
      create.mockResolvedValue(stored);
      translate.mockImplementation(
        (
          key: string,
          options: {
            lang: string;
            defaultValue: string;
            args?: Record<string, unknown>;
          },
        ) => {
          if (key === "emails.notificationCopy.balanceThreshold.titleLow")
            return `Saldo: ${options.args?.account}`;
          if (key === "emails.notificationCopy.balanceThreshold.messageLow")
            return `Poniżej progu: ${options.args?.balance}`;
          return options.defaultValue;
        },
      );
      await service.notify("u1", {} as never);
      const html = decode(sendMail.mock.calls[0][2]);
      expect(html).toContain("Saldo: Current");
      // English is the one shipped language, so the figure keeps English
      // grouping while the copy still comes from the recipient's catalogue.
      expect(html).toMatch(/Poniżej progu: -zł\s25\.00/);
      expect(html).not.toContain(stored.title);
      expect(stored.title).toBe("Groceries over budget");
      for (const [, options] of translate.mock.calls)
        expect(options.lang).toBe("xx");
    },
  );

  it("formats the email's figures by the recipient's numberFormat, not their language", async () => {
    // The two preferences are independent (INV-DISPLAY-001): an English UI with
    // Polish grouping is a supported choice. The test above proves only that
    // `language` travels -- with the two AGREEING, dropping the number
    // preference anywhere between the preferences read and the composer still
    // renders Polish. Here they disagree, so this is the case that fails if
    // `resolveUserEmailFormats` stops reporting `numberFormat`, or if
    // `sendEmail` stops passing it on.
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 0,
    });
    prefRepo.findOne.mockResolvedValue({
      language: "en",
      numberFormat: "pl-PL",
    });
    create.mockResolvedValue(
      row({
        type: NotificationType.BALANCE_BELOW_THRESHOLD,
        data: {
          accountName: "Current",
          balance: -25,
          threshold: 0,
          currencyCode: "PLN",
        },
      }),
    );
    await service.notify("u1", {} as never);
    const html = decode(sendMail.mock.calls[0][2]);
    // English prose around a Polish figure is the point, not an accident.
    expect(html).toContain("dropped to");
    expect(html).toContain("-25,00");
    expect(html).not.toContain("-25.00");
  });

  it("writes through the one write door and returns the row (INV-DISPATCH-001)", async () => {
    const result = await service.notify("u1", {
      type: NotificationType.OVER_BUDGET,
    } as never);
    expect(create).toHaveBeenCalledWith("u1", {
      type: NotificationType.OVER_BUDGET,
    });
    expect(result?.id).toBe("n1");
  });

  it("does not fan out when create lost the conflict race (null)", async () => {
    create.mockResolvedValue(null);
    expect(await service.notify("u1", {} as never)).toBeNull();
    expect(sendMail).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("always writes the in-app row even with email off (INV-DISPATCH-002)", async () => {
    resolveDelivery.mockResolvedValue({
      emailNotification: false,
      throttleMinutes: 0,
    });
    await service.notify("u1", {} as never);
    expect(create).toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("resolves delivery against the row's own category (SCHEDULED_POST_FAILED is PAYMENTS)", async () => {
    // A scheduled-post failure is about a scheduled payment, so it shares the
    // PAYMENTS row -- the matrix decision must be read for PAYMENTS, not SYSTEM.
    create.mockResolvedValue(
      row({
        type: NotificationType.SCHEDULED_POST_FAILED,
        dedupeKey: "SCHEDULED_POST_FAILED:st-1:2026-09-02",
      }),
    );
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 0,
    });
    // The category is derived from the INPUT's type (it is what the row is
    // written with), before the write, so the D7 lock can be keyed on it.
    await service.notify("u1", {
      type: NotificationType.SCHEDULED_POST_FAILED,
    } as never);
    expect(resolveDelivery).toHaveBeenCalledWith(
      "u1",
      NotificationCategory.PAYMENTS,
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("runs the caller's onWritten follow-up AFTER the throttle decision, in the same transaction", async () => {
    // The reminder cron dismisses the previous nag in the hook, and a dismissed
    // row is not a prior -- so a hook that ran first would exempt every repeat
    // from its own predecessor. The decision reads the live rows first.
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 15,
    });
    const order: string[] = [];
    query.mockImplementation(async (sql: string) => {
      order.push(
        String(sql).includes("pg_advisory_xact_lock") ? "lock" : "decide",
      );
      return [{ suppress: false }];
    });
    create.mockImplementation(async () => {
      order.push("create");
      return row();
    });
    const onWritten = jest.fn(async () => {
      order.push("onWritten");
    });
    await service.notify("u1", {} as never, { onWritten });
    expect(order).toEqual(["lock", "create", "decide", "onWritten"]);
    expect(onWritten).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "n1" }),
    );
  });

  it("never runs onWritten when the write door refused the row", async () => {
    create.mockResolvedValue(null);
    const onWritten = jest.fn();
    await expect(
      service.notify("u1", {} as never, { onWritten }),
    ).resolves.toBeNull();
    expect(onWritten).not.toHaveBeenCalled();
  });

  it("excludes its own row by id, never by created_at ordering (D7 across replicas)", async () => {
    // created_at is the transaction's BEGIN time, and the later lock-holder can
    // have begun earlier, so `created_at < mine` let both replicas send.
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 15,
    });
    await service.notify("u1", {} as never);
    const existsCall = query.mock.calls.find((c) =>
      String(c[0]).includes("SELECT EXISTS"),
    );
    expect(String(existsCall?.[0])).toContain("id <> $4");
    expect(String(existsCall?.[0])).not.toContain("created_at <");
    expect(existsCall?.[1]?.[3]).toBe("n1");
  });

  it("keeps a reminder's re-emit OUTSIDE the cooldown: no lock, no decision, always delivered", async () => {
    // A 15-minute reminder under a 30-minute cooldown would otherwise never
    // send: its source or its own previous nag is always a prior in the window,
    // which makes the interval a control that changes nothing.
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 30,
    });
    create.mockResolvedValue(row({ data: { reminderId: "rem-1" } }));
    await service.notify("u1", {
      type: NotificationType.OVER_BUDGET,
      data: { reminderId: "rem-1" },
    } as never);
    expect(query).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("never counts a reminder's nag as a prior for other interruptions", async () => {
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 30,
    });
    await service.notify("u1", {} as never);
    const existsCall = query.mock.calls.find((c) =>
      String(c[0]).includes("SELECT EXISTS"),
    );
    expect(String(existsCall?.[0])).toContain(
      "COALESCE(data->>'reminderId', '') = ''",
    );
  });

  it("sends an immediate email in the recipient's locale when email is on", async () => {
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 0,
    });
    await service.notify("u1", {} as never);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const [to, , html] = sendMail.mock.calls[0];
    expect(to).toBe("u1@example.com");
    expect(html).toContain("Groceries over budget");
  });

  it("skips email when SMTP is not configured, without throwing", async () => {
    getStatus.mockReturnValue({ configured: false });
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 0,
    });
    await expect(service.notify("u1", {} as never)).resolves.toBeTruthy();
    expect(sendMail).not.toHaveBeenCalled();
  });

  describe("throttle (INV-DISPATCH-003)", () => {
    it("suppresses the fan-out when the window says so", async () => {
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 15,
      });
      query.mockResolvedValue([{ suppress: true }]);
      await service.notify("u1", {} as never);
      expect(sendMail).not.toHaveBeenCalled();
    });

    it("does not throttle when the window is 0 (no throttle read)", async () => {
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 0,
      });
      await service.notify("u1", {} as never);
      expect(query).not.toHaveBeenCalled();
      expect(sendMail).toHaveBeenCalled();
    });

    it("takes the advisory lock on every throttled path (D7)", async () => {
      // email path -> lock taken
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 15,
      });
      await service.notify("u1", {} as never);
      expect(
        query.mock.calls.filter((c) =>
          String(c[0]).includes("pg_advisory_xact_lock"),
        ),
      ).toHaveLength(1);
    });

    it("takes the lock BEFORE the row is written and decides AFTER it, in one transaction (D7)", async () => {
      // Taken after create() had committed, the lock serialised nothing: B could
      // commit and decide before A's row was visible, then A decided against
      // B's later created_at, and both sent. So the order is the claim.
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 15,
      });
      const order: string[] = [];
      query.mockImplementation(async (sql: string) => {
        order.push(
          String(sql).includes("pg_advisory_xact_lock") ? "lock" : "decide",
        );
        return [{ suppress: false }];
      });
      create.mockImplementation(async () => {
        order.push("create");
        return row();
      });
      await service.notify("u1", {} as never);
      expect(order).toEqual(["lock", "create", "decide"]);
    });

    it("runs the caller's onWritten follow-up inside the write transaction, and never for a refused row", async () => {
      resolveDelivery.mockResolvedValue({
        emailNotification: false,
        throttleMinutes: 0,
      });
      const onWritten = jest.fn().mockResolvedValue(undefined);
      const stored = row();
      create.mockResolvedValue(stored);
      await service.notify("u1", {} as never, { onWritten });
      expect(onWritten).toHaveBeenCalledTimes(1);
      const [manager, written] = onWritten.mock.calls[0];
      expect(written).toBe(stored);
      expect(manager).toHaveProperty("query");

      onWritten.mockClear();
      create.mockResolvedValue(null);
      await expect(
        service.notify("u1", {} as never, { onWritten }),
      ).resolves.toBeNull();
      expect(onWritten).not.toHaveBeenCalled();
    });

    it("passes the escalation set: only priors at or above this severity suppress", async () => {
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 30,
      });
      create.mockResolvedValue(
        row({ severity: NotificationSeverity.CRITICAL }),
      );
      await service.notify("u1", {} as never);
      const existsCall = query.mock.calls.find((c) =>
        String(c[0]).includes("SELECT EXISTS"),
      );
      // A CRITICAL notification's "at or above" set is just [critical] -- a prior
      // WARNING must NOT suppress it (escalation always goes).
      expect(existsCall?.[1]?.[4]).toEqual(["critical"]);
    });
  });

  it("never lets a fan-out failure escape notify (INV-DISPATCH-004)", async () => {
    resolveDelivery.mockResolvedValue({
      emailNotification: true,
      throttleMinutes: 0,
    });
    sendMail.mockRejectedValue(new Error("mail exploded"));
    const spy = jest
      .spyOn(service["logger"], "error")
      .mockImplementation(() => undefined);
    await expect(service.notify("u1", {} as never)).resolves.toBeTruthy();
    expect(spy).toHaveBeenCalled();
  });

  describe("fanOut option (a read-path producer must not wait on a stalled mail server)", () => {
    const emailOn = () =>
      resolveDelivery.mockResolvedValue({
        emailNotification: true,
        throttleMinutes: 0,
      });
    const flush = () => new Promise<void>((r) => setImmediate(r));

    it("awaits the fan-out by default, so a cron attempts its emails before moving on", async () => {
      emailOn();
      let settle!: () => void;
      sendMail.mockReturnValue(
        new Promise<void>((resolve) => {
          settle = () => resolve();
        }),
      );
      let resolved = false;
      const pending = service.notify("u1", {} as never).then((row) => {
        resolved = true;
        return row;
      });
      await flush();
      // The email was started and notify is still waiting on it.
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(resolved).toBe(false);
      settle();
      await expect(pending).resolves.toEqual(
        expect.objectContaining({ id: "n1" }),
      );
    });

    it("detached: resolves with the committed row while the email is still in flight", async () => {
      emailOn();
      let settle!: () => void;
      sendMail.mockReturnValue(
        new Promise<void>((resolve) => {
          settle = () => resolve();
        }),
      );
      const row = await service.notify("u1", {} as never, {
        fanOut: "detached",
      });
      // Resolved with the row before the email settled -- the caller's response
      // is not held by the delivery -- and the email is still started: the
      // fan-out's own reads (preferences, recipient locale) run on the
      // detached promise, so give the event loop one turn before looking.
      expect(row?.id).toBe("n1");
      await flush();
      expect(sendMail).toHaveBeenCalledTimes(1);
      settle();
      await flush();
    });

    it("detached: a fan-out failure is still logged, never surfaced to the caller", async () => {
      emailOn();
      let fail!: (error: Error) => void;
      sendMail.mockReturnValue(
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
      );
      const spy = jest
        .spyOn(service["logger"], "error")
        .mockImplementation(() => undefined);
      await expect(
        service.notify("u1", {} as never, { fanOut: "detached" }),
      ).resolves.toBeTruthy();
      fail(new Error("mail stalled"));
      await flush();
      expect(spy).toHaveBeenCalledWith(
        "Fan-out failed for notification n1",
        expect.any(String),
      );
    });
  });
});
