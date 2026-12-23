import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AccountsModule } from "../accounts/accounts.module";
import { CategoriesModule } from "../categories/categories.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { SuperStatementService } from "./super-statement.service";
import { SuperannuationFund } from "./entities/superannuation-fund.entity";
import { SuperannuationSettings } from "./entities/superannuation-settings.entity";
import { SuperannuationController } from "./superannuation.controller";
import { SuperannuationService } from "./superannuation.service";

/**
 * Australian superannuation (docs/specs/superannuation.md): which investment
 * accounts are super funds, the owner's caps and role categories, a year's
 * summary, and the statement balance of a balance-tracked investment, which
 * writes one transaction. Nothing imports this module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([SuperannuationFund, SuperannuationSettings]),
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
  ],
  providers: [SuperannuationService, SuperStatementService],
  controllers: [SuperannuationController],
})
export class SuperannuationModule {}
