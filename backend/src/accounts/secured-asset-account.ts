import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { tr } from "../i18n/translate";
import { Account, AccountType } from "./entities/account.entity";

/** The account types that can be secured on a property. */
export const SECURABLE_LOAN_TYPES: ReadonlySet<AccountType> = new Set([
  AccountType.LOAN,
  AccountType.MORTGAGE,
  AccountType.LINE_OF_CREDIT,
]);

/** The account types a loan can be secured on: those with the equity panel. */
export const SECURITY_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  AccountType.ASSET,
  AccountType.OTHER,
]);

/**
 * Refuse a security link to anything but an open asset or other account of the
 * caller's own, inside the write's transaction and before anything is written. Many
 * loans may name one account. The currencies need not match: the asset's page
 * converts each balance before summing.
 */
export async function assertSecuredAssetAccount(
  m: EntityManager,
  userId: string,
  assetAccountId: string | null | undefined,
): Promise<void> {
  if (!assetAccountId) return;
  const asset = await m.findOne(Account, {
    where: { id: assetAccountId, userId },
  });
  if (
    !asset ||
    asset.isClosed ||
    !SECURITY_ACCOUNT_TYPES.has(asset.accountType)
  ) {
    throw new BadRequestException(
      tr(
        "errors.accounts.securedAssetInvalid",
        "Choose an open asset or other account for this loan to be secured on",
      ),
    );
  }
}
