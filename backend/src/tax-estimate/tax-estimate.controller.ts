import {
  Body,
  Controller,
  Get,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import { TaxEstimateService } from "./tax-estimate.service";
import { TaxEstimateInputsDto } from "./dto/tax-estimate-inputs.dto";

/**
 * The tax bill estimate (docs/specs/tax-estimate.md). Owner-only: no route
 * accepts a delegate session.
 */
@ApiTags("Tax estimate")
@Controller("tax-estimate")
@UseGuards(AuthGuard("jwt"))
@ApiBearerAuth()
export class TaxEstimateController {
  constructor(private readonly service: TaxEstimateService) {}

  @Get()
  @ApiOperation({ summary: "Estimate one person's tax bill or refund" })
  get(
    @Request() req,
    @Query("year", new ParseIntPipe({ optional: true })) year?: number,
    @Query("member", new ParseUUIDPipe({ optional: true })) member?: string,
  ) {
    return this.service.getEstimate(req.user.id, year, member);
  }

  @Put("inputs")
  @ApiOperation({ summary: "Save the estimate's answers for a year" })
  save(
    @Request() req,
    @Body() inputs: TaxEstimateInputsDto,
    @Query("year", ParseIntPipe) year: number,
    @Query("member", new ParseUUIDPipe({ optional: true })) member?: string,
  ) {
    return this.service.saveInputs(req.user.id, inputs, year, member);
  }
}
