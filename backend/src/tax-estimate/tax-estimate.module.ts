import { Module } from "@nestjs/common";
import { BuiltInReportsModule } from "../built-in-reports/built-in-reports.module";
import { TaxEstimateController } from "./tax-estimate.controller";
import { TaxEstimateService } from "./tax-estimate.service";

@Module({
  imports: [BuiltInReportsModule],
  providers: [TaxEstimateService],
  controllers: [TaxEstimateController],
})
export class TaxEstimateModule {}
