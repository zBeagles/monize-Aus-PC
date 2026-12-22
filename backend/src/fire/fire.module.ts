import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { FireScenario } from "./entities/fire-scenario.entity";
import { FireProgress } from "./entities/fire-progress.entity";
import { FireService } from "./fire.service";
import { FireTrackingService } from "./fire-tracking.service";
import { FireController } from "./fire.controller";
import { AccountsModule } from "../accounts/accounts.module";
import { BuiltInReportsModule } from "../built-in-reports/built-in-reports.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([FireScenario, FireProgress]),
    AccountsModule,
    BuiltInReportsModule,
  ],
  providers: [FireService, FireTrackingService],
  controllers: [FireController],
})
export class FireModule {}
