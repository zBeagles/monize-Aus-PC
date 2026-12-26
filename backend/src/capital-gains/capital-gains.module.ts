import { Module } from "@nestjs/common";
import { BuiltInReportsModule } from "../built-in-reports/built-in-reports.module";
import { CurrenciesModule } from "../currencies/currencies.module";
import { SecuritiesModule } from "../securities/securities.module";
import { CapitalGainsController } from "./capital-gains.controller";
import { CapitalGainsService } from "./capital-gains.service";

@Module({
  imports: [BuiltInReportsModule, SecuritiesModule, CurrenciesModule],
  providers: [CapitalGainsService],
  controllers: [CapitalGainsController],
})
export class CapitalGainsModule {}
