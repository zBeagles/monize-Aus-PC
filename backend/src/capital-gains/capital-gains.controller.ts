import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CapitalGainsService } from "./capital-gains.service";
import {
  SetCpiDto,
  SetOpeningLossDto,
  SetSaleMethodDto,
} from "./dto/capital-gains.dto";

/**
 * Capital gains for tax (docs/specs/capital-gains-tax.md). Owner-only: no
 * route accepts a delegate session.
 */
@ApiTags("Capital gains")
@Controller("capital-gains")
@UseGuards(AuthGuard("jwt"))
@ApiBearerAuth()
export class CapitalGainsController {
  constructor(private readonly service: CapitalGainsService) {}

  @Get()
  @ApiOperation({ summary: "One person's net capital gain for a year" })
  get(
    @Request() req,
    @Query("year", new ParseIntPipe({ optional: true })) year?: number,
    @Query("member", new ParseUUIDPipe({ optional: true })) member?: string,
  ) {
    return this.service.getYear(req.user.id, year, member);
  }

  @Put("opening-losses")
  @HttpCode(204)
  @ApiOperation({ summary: "State the capital losses carried into a year" })
  setOpeningLoss(
    @Request() req,
    @Body() dto: SetOpeningLossDto,
    @Query("member", new ParseUUIDPipe({ optional: true })) member?: string,
  ) {
    return this.service.setOpeningLoss(
      req.user.id,
      dto.financialYear,
      dto.amount,
      member,
    );
  }

  @Put("cpi")
  @HttpCode(204)
  @ApiOperation({ summary: "State a quarter's CPI index number" })
  setCpi(@Request() req, @Body() dto: SetCpiDto) {
    return this.service.setCpi(req.user.id, dto.quarter, dto.value);
  }

  @Put("sales/:transactionId/method")
  @HttpCode(204)
  @ApiOperation({ summary: "Choose which parcels a sale is matched to" })
  setSaleMethod(
    @Request() req,
    @Param("transactionId", ParseUUIDPipe) transactionId: string,
    @Body() dto: SetSaleMethodDto,
  ) {
    return this.service.setSaleMethod(req.user.id, transactionId, dto.method);
  }
}
