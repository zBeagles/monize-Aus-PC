import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import {
  CreateInvestmentTaxStatementDto,
  UpdateInvestmentTaxStatementDto,
} from "./dto/investment-tax-statement.dto";
import {
  InvestmentTaxStatementsService,
  InvestmentTaxStatementView,
  SecurityCostBaseView,
} from "./investment-tax-statements.service";

/**
 * End-of-financial-year tax statements per holding
 * (docs/specs/investment-tax-statements.md). Owner-only on every route by the
 * global delegate guard's default; `userId` comes from the JWT and never from
 * the request.
 */
@ApiTags("Investment tax statements")
@ApiBearerAuth()
@UseGuards(AuthGuard("jwt"))
@Controller("investment-tax-statements")
export class InvestmentTaxStatementsController {
  constructor(private readonly service: InvestmentTaxStatementsService) {}

  @Get()
  @ApiOperation({ summary: "Tax statements, optionally for one year" })
  @ApiQuery({ name: "year", required: false, type: Number })
  @ApiResponse({ status: 200, description: "The statements" })
  list(
    @Request() req,
    @Query("year", new ParseIntPipe({ optional: true })) year?: number,
  ): Promise<InvestmentTaxStatementView[]> {
    return this.service.list(req.user.id, year);
  }

  @Get("securities/:securityId/cost-base")
  @ApiOperation({
    summary: "A security's statements and their effect on its cost base",
  })
  @ApiResponse({
    status: 200,
    description: "Statements and per-account effect",
  })
  securityCostBase(
    @Request() req,
    @Param("securityId", ParseUUIDPipe) securityId: string,
  ): Promise<SecurityCostBaseView> {
    return this.service.securityCostBase(req.user.id, securityId);
  }

  @Post()
  @ApiOperation({ summary: "Record a holding's tax statement for a year" })
  @ApiResponse({ status: 201, description: "The new statement" })
  create(
    @Request() req,
    @Body() dto: CreateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    return this.service.create(req.user.id, dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Change a tax statement's figures" })
  @ApiResponse({ status: 200, description: "The statement" })
  update(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    return this.service.update(req.user.id, id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Delete a tax statement" })
  @ApiResponse({ status: 204, description: "Deleted" })
  remove(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.remove(req.user.id, id);
  }
}
