import { Module } from "@nestjs/common";
import { BuiltInReportsModule } from "../built-in-reports/built-in-reports.module";
import { SuperannuationModule } from "../superannuation/superannuation.module";
import { TaxEstimateController } from "./tax-estimate.controller";
import { TaxEstimateService } from "./tax-estimate.service";

@Module({
  imports: [BuiltInReportsModule, SuperannuationModule],
  providers: [TaxEstimateService],
  controllers: [TaxEstimateController],
})
export class TaxEstimateModule {}
