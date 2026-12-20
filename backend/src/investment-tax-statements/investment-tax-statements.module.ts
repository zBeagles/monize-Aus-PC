import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { InvestmentTaxStatement } from "./entities/investment-tax-statement.entity";
import { InvestmentTaxStatementsController } from "./investment-tax-statements.controller";
import { InvestmentTaxStatementsService } from "./investment-tax-statements.service";

/**
 * End-of-financial-year tax statements per holding
 * (docs/specs/investment-tax-statements.md). The Tax Summary reads the table
 * in its own query, so nothing imports this module back.
 */
@Module({
  imports: [TypeOrmModule.forFeature([InvestmentTaxStatement])],
  providers: [InvestmentTaxStatementsService],
  controllers: [InvestmentTaxStatementsController],
})
export class InvestmentTaxStatementsModule {}
