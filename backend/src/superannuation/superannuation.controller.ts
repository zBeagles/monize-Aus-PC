import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import {
  SuperStatementResult,
  SuperStatementService,
} from "./super-statement.service";
import {
  SuperTransactionResult,
  SuperTransactionService,
} from "./super-transaction.service";
import {
  SuperCarryForwardResponse,
  SuperCarryForwardService,
} from "./super-carry-forward.service";
import {
  RecordSuperBalanceDto,
  SaveSuperTransactionDto,
  SetSuperCarryForwardDto,
  SuperannuationSummaryQueryDto,
  UpdateSuperannuationSettingsDto,
  UpsertSuperannuationFundDto,
} from "./dto/superannuation.dto";
import {
  SuperannuationFundView,
  SuperannuationService,
  SuperannuationSettingsView,
} from "./superannuation.service";
import { SuperannuationSummary } from "./superannuation-summary";

/**
 * Australian superannuation (docs/specs/superannuation.md section 6).
 * Owner-only on every route by the global delegate guard's default; `userId`
 * comes from the JWT and never from the request.
 */
@ApiTags("Superannuation")
@ApiBearerAuth()
@UseGuards(AuthGuard("jwt"))
@Controller("superannuation")
export class SuperannuationController {
  constructor(
    private readonly service: SuperannuationService,
    private readonly statements: SuperStatementService,
    private readonly transactions: SuperTransactionService,
    private readonly carry: SuperCarryForwardService,
  ) {}

  @Get("carry-forward")
  @ApiOperation({ summary: "Each person's unused concessional cap" })
  @ApiResponse({ status: 200, description: "The unused amounts" })
  carryForward(
    @Request() req,
    @Query() query: SuperannuationSummaryQueryDto,
  ): Promise<SuperCarryForwardResponse> {
    return this.carry.getYear(req.user.id, query.financialYear);
  }

  @Put("carry-forward")
  @HttpCode(204)
  @ApiOperation({ summary: "State a super balance or an unused amount" })
  @ApiResponse({ status: 204, description: "Saved" })
  setCarryForward(
    @Request() req,
    @Body() dto: SetSuperCarryForwardDto,
  ): Promise<void> {
    return this.carry.setInput(
      req.user.id,
      dto.kind,
      dto.financialYear,
      dto.amount,
      dto.householdMemberId ?? null,
    );
  }

  @Get("settings")
  @ApiOperation({ summary: "The contribution caps and role categories" })
  @ApiResponse({ status: 200, description: "The settings" })
  getSettings(@Request() req): Promise<SuperannuationSettingsView> {
    return this.service.getSettings(req.user.id);
  }

  @Put("settings")
  @ApiOperation({ summary: "Save the contribution caps and role categories" })
  @ApiResponse({ status: 200, description: "The saved settings" })
  updateSettings(
    @Request() req,
    @Body() dto: UpdateSuperannuationSettingsDto,
  ): Promise<SuperannuationSettingsView> {
    return this.service.updateSettings(req.user.id, dto);
  }

  @Get("funds")
  @ApiOperation({ summary: "The investment accounts marked as super funds" })
  @ApiResponse({ status: 200, description: "The funds" })
  listFunds(@Request() req): Promise<SuperannuationFundView[]> {
    return this.service.listFunds(req.user.id);
  }

  @Put("funds/:accountId")
  @ApiOperation({ summary: "Mark an investment account as a super fund" })
  @ApiResponse({ status: 200, description: "The fund" })
  upsertFund(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
    @Body() dto: UpsertSuperannuationFundDto,
  ): Promise<SuperannuationFundView> {
    return this.service.upsertFund(req.user.id, accountId, dto);
  }

  @Post("funds/:accountId/balance")
  @ApiOperation({ summary: "Record a balance-tracked investment's statement" })
  @ApiResponse({ status: 201, description: "The earnings recorded" })
  recordBalance(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
    @Body() dto: RecordSuperBalanceDto,
  ): Promise<SuperStatementResult> {
    return this.statements.recordBalance(req.user.id, accountId, dto);
  }

  @Post("funds/:accountId/transactions")
  @ApiOperation({ summary: "Record a contribution, deduction or earnings" })
  @ApiResponse({ status: 201, description: "The transaction written" })
  createTransaction(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
    @Body() dto: SaveSuperTransactionDto,
  ): Promise<SuperTransactionResult> {
    return this.transactions.create(req.user.id, accountId, dto);
  }

  @Put("funds/:accountId/transactions/:transactionId")
  @ApiOperation({ summary: "Change a row of a super fund" })
  @ApiResponse({ status: 200, description: "The transaction written" })
  updateTransaction(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
    @Param("transactionId", ParseUUIDPipe) transactionId: string,
    @Body() dto: SaveSuperTransactionDto,
  ): Promise<SuperTransactionResult> {
    return this.transactions.update(req.user.id, accountId, transactionId, dto);
  }

  @Delete("funds/:accountId")
  @HttpCode(204)
  @ApiOperation({ summary: "Stop treating an account as a super fund" })
  @ApiResponse({ status: 204, description: "Removed" })
  removeFund(
    @Request() req,
    @Param("accountId", ParseUUIDPipe) accountId: string,
  ): Promise<void> {
    return this.service.removeFund(req.user.id, accountId);
  }

  @Get("summary")
  @ApiOperation({
    summary: "A superannuation year's contributions, deductions and caps",
  })
  @ApiResponse({ status: 200, description: "The summary" })
  summary(
    @Request() req,
    @Query() query: SuperannuationSummaryQueryDto,
  ): Promise<SuperannuationSummary> {
    return this.service.summary(req.user.id, query.financialYear);
  }
}
