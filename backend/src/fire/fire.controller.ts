import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { FireService } from "./fire.service";
import { FireTrackingService } from "./fire-tracking.service";
import { FireInputsDto } from "./dto/fire-inputs.dto";
import { FireAnalysisDto } from "./dto/fire-analysis.dto";
import {
  CreateFireScenarioDto,
  UpdateFireScenarioDto,
} from "./dto/fire-scenario.dto";

/**
 * FIRE (financial independence, retire early) projections and the owner's
 * saved scenarios (docs/specs/fire-projection.md). Owner-only: no route
 * accepts a delegate session.
 */
@ApiTags("FIRE")
@Controller("fire")
@UseGuards(AuthGuard("jwt"))
@ApiBearerAuth()
export class FireController {
  constructor(
    private readonly fireService: FireService,
    private readonly tracking: FireTrackingService,
  ) {}

  @Get("defaults")
  @ApiOperation({ summary: "Starting assumptions for a new FIRE scenario" })
  defaults() {
    return this.fireService.defaults();
  }

  @Post("projection")
  @HttpCode(200)
  @ApiOperation({ summary: "Project when the given assumptions reach FIRE" })
  @ApiResponse({ status: 200, description: "Projection computed" })
  @ApiResponse({ status: 400, description: "Inputs are not coherent" })
  project(@Request() req, @Body() inputs: FireInputsDto) {
    return this.fireService.project(req.user.id, inputs);
  }

  @Post("analysis")
  @HttpCode(200)
  @ApiOperation({
    summary: "Stress-test the given assumptions and what it would take",
  })
  analyse(@Request() req, @Body() dto: FireAnalysisDto) {
    const { inputs, retireYear, ...options } = dto;
    return this.fireService.analyse(req.user.id, inputs, retireYear, options);
  }

  @Get("spending")
  @ApiOperation({ summary: "Actual spending over the last whole months" })
  actualSpending(@Request() req) {
    return this.tracking.actualSpending(req.user.id);
  }

  @Post("progress")
  @HttpCode(200)
  @ApiOperation({
    summary: "Record where each saved scenario stands and list every month",
  })
  recordProgress(@Request() req) {
    return this.tracking.recordProgress(req.user.id);
  }

  @Get("scenarios")
  @ApiOperation({ summary: "List saved FIRE scenarios" })
  findAll(@Request() req) {
    return this.fireService.findAll(req.user.id);
  }

  @Get("scenarios/:id")
  @ApiOperation({ summary: "Get a saved FIRE scenario" })
  @ApiResponse({ status: 404, description: "Scenario not found" })
  findOne(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    return this.fireService.findOne(req.user.id, id);
  }

  @Post("scenarios")
  @ApiOperation({ summary: "Save a FIRE scenario" })
  @ApiResponse({ status: 409, description: "Scenario name already exists" })
  create(@Request() req, @Body() dto: CreateFireScenarioDto) {
    return this.fireService.create(req.user.id, dto);
  }

  @Patch("scenarios/:id")
  @ApiOperation({ summary: "Update a saved FIRE scenario" })
  @ApiResponse({ status: 404, description: "Scenario not found" })
  @ApiResponse({ status: 409, description: "Scenario name already exists" })
  update(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateFireScenarioDto,
  ) {
    return this.fireService.update(req.user.id, id, dto);
  }

  @Delete("scenarios/:id")
  @ApiOperation({ summary: "Delete a saved FIRE scenario" })
  @ApiResponse({ status: 404, description: "Scenario not found" })
  remove(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    return this.fireService.remove(req.user.id, id);
  }
}
