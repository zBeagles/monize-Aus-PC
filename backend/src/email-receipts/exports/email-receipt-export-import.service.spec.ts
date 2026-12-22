import { createScopedDbMocks } from "../../test-helpers/scoped-db-testing";
import { resolveUserDefaultCurrency } from "../../common/default-currency.util";
import type { EmailReceiptMailboxService } from "../mailbox/email-receipt-mailbox.service";
import type { EmailReceiptMailboxView } from "../mailbox/email-receipt-mailbox.view";
import type { EmailReceiptPollService } from "../poll/email-receipt-poll.service";
import { IMPORTED_UID_VALIDITY } from "../import/email-receipt-import.service";
import { EmailReceiptExportImportService } from "./email-receipt-export-import.service";

jest.mock("../../common/db/scoped-db", () =>
  jest
    .requireActual("../../test-helpers/scoped-db-testing")
    .scopedDbMockModule(),
);
jest.mock("../../common/default-currency.util", () => ({
  resolveUserDefaultCurrency: jest.fn(async () => "AUD"),
}));

const USER = "0b9c6b1e-0f3a-4a55-9d57-0c5d3d9f1a11";
const MAILBOX = "mb-1";

const PAYPAL = [
  '"Date","Time","Time zone","Name","Type","Status","Currency","Amount","Transaction ID","Item Title"',
  '"25/07/2026","20:43:32","AEST","Shop","Express Checkout Payment","Completed","AUD","-30.57","PAY1",""',
  '"25/07/2026","20:43:32","AEST","","General Credit Card Deposit","Completed","AUD","30.57","FUND1",""',
  '"26/07/2026","10:00:00","AEST","Shop","Payment Refund","Completed","AUD","30.57","REF1",""',
].join("\n");

const AMAZON = [
  "Order ID,Order Date,Item Title,Item Quantity,Item Price,Charged Amount",
  "111-1,2026-01-07,Cable,1,5.00,5.00",
].join("\n");

function setup(answers: Array<Array<{ id: string }>> = []) {
  const { manager, dataSource } = createScopedDbMocks();
  let call = 0;
  manager.query.mockImplementation(
    async () => answers[call++] ?? [{ id: "new" }],
  );
  const mailbox = {
    getView: jest.fn(
      async () => ({ id: MAILBOX }) as EmailReceiptMailboxView | null,
    ),
    ensureStore: jest.fn(
      async () => ({ id: MAILBOX }) as EmailReceiptMailboxView,
    ),
  } as unknown as jest.Mocked<EmailReceiptMailboxService>;
  const poll = {
    processStoredNow: jest.fn(async () => ({ processed: 1, busy: false })),
  } as unknown as jest.Mocked<EmailReceiptPollService>;
  const service = new EmailReceiptExportImportService(
    dataSource as never,
    mailbox,
    poll,
  );
  return { service, manager, mailbox, poll };
}

describe("EmailReceiptExportImportService", () => {
  beforeEach(() => jest.clearAllMocks());

  it("stores each PayPal purchase with its reading, then processes what is stored", async () => {
    const h = setup();
    const result = await h.service.importExport(
      USER,
      "paypal",
      Buffer.from(PAYPAL),
    );
    expect(result).toEqual({
      source: "paypal",
      receipts: 2,
      stored: 2,
      duplicates: 0,
      held: 1,
      ignoredRows: 1,
      unreadableRows: 0,
      error: null,
      processed: 1,
      busy: false,
    });
    const params = h.manager.query.mock.calls.map((c) => c[1] as unknown[]);
    expect(params).toHaveLength(2);
    expect(params[0].slice(0, 3)).toEqual([
      USER,
      MAILBOX,
      IMPORTED_UID_VALIDITY,
    ]);
    expect(params[0][13]).toBe("pending");
    expect(JSON.parse(params[0][15] as string)).toMatchObject({
      source: "paypal",
      paid: 305_700,
    });
    expect(params[1].slice(13, 15)).toEqual(["ignored", "export_refund"]);
    expect(h.poll.processStoredNow).toHaveBeenCalledWith(USER);
    expect(resolveUserDefaultCurrency).not.toHaveBeenCalled();
  });

  it("counts a purchase stored by an earlier upload as a duplicate", async () => {
    const h = setup([[]]);
    const result = await h.service.importExport(
      USER,
      "amazon",
      Buffer.from(AMAZON),
    );
    expect(result).toMatchObject({ receipts: 1, stored: 0, duplicates: 1 });
    expect(resolveUserDefaultCurrency).toHaveBeenCalledWith(
      expect.anything(),
      USER,
    );
  });

  it("stores nothing for a file that is not the export it was uploaded as", async () => {
    const h = setup();
    const result = await h.service.importExport(
      USER,
      "paypal",
      Buffer.from(AMAZON),
    );
    expect(result).toMatchObject({ error: "not_recognised", stored: 0 });
    expect(h.manager.query).not.toHaveBeenCalled();
    expect(h.poll.processStoredNow).not.toHaveBeenCalled();
  });

  it("needs no mail server: stores into the store ensureStore returns", async () => {
    const h = setup();
    h.mailbox.ensureStore.mockResolvedValue({
      id: "file-store",
    } as EmailReceiptMailboxView);
    await h.service.importExport(USER, "paypal", Buffer.from(PAYPAL));
    expect(h.mailbox.ensureStore).toHaveBeenCalledWith(USER);
    expect((h.manager.query.mock.calls[0][1] as unknown[])[1]).toBe(
      "file-store",
    );
  });
});
