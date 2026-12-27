import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AccountsModule } from "../accounts/accounts.module";
import { CategoriesModule } from "../categories/categories.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { SuperCarryForwardService } from "./super-carry-forward.service";
import { SecuritiesModule } from "../securities/securities.module";
import { SuperOptionService } from "./super-option.service";
import {
  SuperFundOption,
  SuperOptionRow,
  SuperOptionSplitRow,
  SuperOptionSwitchRow,
} from "./entities/super-option.entities";
import { SuperStatementService } from "./super-statement.service";
import { SuperTransactionService } from "./super-transaction.service";
import { SuperannuationFund } from "./entities/superannuation-fund.entity";
import { SuperannuationSettings } from "./entities/superannuation-settings.entity";
import { SuperannuationController } from "./superannuation.controller";
import { SuperannuationService } from "./superannuation.service";

/**
 * Australian superannuation (docs/specs/superannuation.md): which investment
 * accounts are super funds, the owner's caps and role categories, a year's
 * summary, and the writes a fund's own form makes: a statement balance and a
 * contribution, deduction or earnings row. The Tax Estimate reads a person's
 * contributions from it.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SuperannuationFund,
      SuperannuationSettings,
      SuperFundOption,
      SuperOptionSplitRow,
      SuperOptionRow,
      SuperOptionSwitchRow,
    ]),
    SecuritiesModule,
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
  ],
  providers: [
    SuperannuationService,
    SuperStatementService,
    SuperTransactionService,
    SuperOptionService,
    SuperCarryForwardService,
  ],
  exports: [SuperCarryForwardService],
  controllers: [SuperannuationController],
})
export class SuperannuationModule {}
