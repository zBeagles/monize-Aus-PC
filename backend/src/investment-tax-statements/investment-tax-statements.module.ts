import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { InvestmentTaxStatement } from "./entities/investment-tax-statement.entity";
import { InvestmentTaxStatementsController } from "./investment-tax-statements.controller";
import { InvestmentTaxStatementsService } from "./investment-tax-statements.service";
import { SecuritiesModule } from "../securities/securities.module";
import { CurrenciesModule } from "../currencies/currencies.module";
import { ReportCurrencyService } from "../built-in-reports/report-currency.service";

/**
 * End-of-financial-year tax statements per holding
 * (docs/specs/investment-tax-statements.md). The Tax Summary reads the table
 * in its own query, so nothing imports this module back. Saving a statement
 * writes its AMIT cost base adjustment row and rebuilds the holding
 * (docs/specs/amit-cost-base-adjustment.md).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([InvestmentTaxStatement]),
    SecuritiesModule,
    CurrenciesModule,
  ],
  providers: [InvestmentTaxStatementsService, ReportCurrencyService],
  controllers: [InvestmentTaxStatementsController],
})
export class InvestmentTaxStatementsModule {}
