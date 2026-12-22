import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { isUUID } from "class-validator";
import {
  AllowDelegate,
  DelegateRequiresSection,
} from "../delegation/decorators/delegate-access.decorator";
import { DelegationService } from "../delegation/delegation.service";
import { tr } from "../i18n/translate";
import {
  SetBalanceMixDto,
  SetTargetAllocationDto,
} from "./dto/target-allocation.dto";
import { AllocationTarget } from "./entities/asset-allocation-target.entity";
import {
  TargetAllocationResult,
  TargetAllocationService,
} from "./target-allocation.service";

// Matches no account, so a delegate with no readable accounts sees nothing
// rather than everything (an empty list means "all" to the service).
const NO_READABLE_ACCOUNT = "00000000-0000-0000-0000-000000000000";
const MAX_ACCOUNT_IDS = 200;

@ApiTags("Portfolio")
@Controller("portfolio/target-allocation")
@UseGuards(AuthGuard("jwt"))
@ApiBearerAuth()
export class TargetAllocationController {
  constructor(
    private readonly service: TargetAllocationService,
    private readonly delegationService: DelegationService,
  ) {}

  @Get()
  @AllowDelegate()
  @DelegateRequiresSection("investments")
  @ApiOperation({
    summary: "Current asset mix against the target mix, with what to trade",
  })
  @ApiResponse({ status: 200, description: "The comparison" })
  async get(
    @Request() req,
    @Query("accountIds") accountIds?: string,
  ): Promise<TargetAllocationResult> {
    let ids = this.parseAccountIds(accountIds);
    if (req.user.isActing && req.user.delegationId) {
      const readable = new Set(
        await this.delegationService.readableAccountIds(req.user.delegationId),
      );
      const scoped = ids ? ids.filter((i) => readable.has(i)) : [...readable];
      ids = scoped.length > 0 ? scoped : [NO_READABLE_ACCOUNT];
    }
    return this.service.getTargetAllocation(req.user.id, ids);
  }

  @Put()
  @ApiOperation({ summary: "Replace the target asset mix" })
  @ApiResponse({ status: 200, description: "The saved mix" })
  @ApiResponse({ status: 400, description: "The mix does not add to 100" })
  set(
    @Request() req,
    @Body() dto: SetTargetAllocationDto,
  ): Promise<AllocationTarget[]> {
    return this.service.setTargets(req.user.id, dto.targets);
  }

  @Put("balances/:accountId")
  @ApiOperation({
    summary: "Say what an investment account's cash balance is invested in",
  })
  @ApiResponse({ status: 200, description: "The saved mix" })
  setBalanceMix(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
    @Body() dto: SetBalanceMixDto,
  ): Promise<AllocationTarget[]> {
    return this.service.setBalanceMix(req.user.id, accountId, dto.slices);
  }

  private parseAccountIds(csv: unknown): string[] | undefined {
    if (csv === undefined || csv === "") return undefined;
    const ids = typeof csv === "string" ? csv.split(",").filter(Boolean) : null;
    if (!ids || ids.length > MAX_ACCOUNT_IDS || !ids.every((i) => isUUID(i))) {
      throw new BadRequestException(
        tr("errors.securities.invalidUuid", "Invalid account UUID", {
          label: "account",
          id: "",
        }),
      );
    }
    return ids.length > 0 ? ids : undefined;
  }
}
