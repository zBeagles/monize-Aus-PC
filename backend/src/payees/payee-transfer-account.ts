import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { Account, AccountSubType } from "../accounts/entities/account.entity";
import { tr } from "../i18n/translate";

/**
 * A payee's default destination is one of the person's own accounts that can
 * receive an ordinary transfer (never an investment brokerage). Runs inside the
 * transaction that writes the setting, before the first write.
 */
export async function assertPayeeTransferAccount(
  m: EntityManager,
  userId: string,
  accountId: string | null | undefined,
): Promise<void> {
  if (!accountId) return;
  const account = await m
    .getRepository(Account)
    .findOne({ where: { id: accountId, userId } });
  if (
    !account ||
    account.accountSubType === AccountSubType.INVESTMENT_BROKERAGE
  ) {
    throw new BadRequestException(
      tr(
        "errors.payees.transferAccountInvalid",
        "The default transfer account must be one of your accounts that can receive a transfer",
      ),
    );
  }
}
