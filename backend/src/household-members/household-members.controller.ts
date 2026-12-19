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
import {
  CreateHouseholdMemberDto,
  UpdateHouseholdMemberDto,
} from "./dto/household-member.dto";
import {
  HouseholdMembersService,
  HouseholdMemberView,
} from "./household-members.service";

/**
 * The people in the owner's household (docs/specs/household-members.md).
 * Owner-only on every route by the global delegate guard's default; `userId`
 * comes from the JWT and never from the request.
 */
@ApiTags("Household members")
@ApiBearerAuth()
@UseGuards(AuthGuard("jwt"))
@Controller("household-members")
export class HouseholdMembersController {
  constructor(private readonly service: HouseholdMembersService) {}

  @Get()
  @ApiOperation({ summary: "The people in the household, in display order" })
  @ApiResponse({ status: 200, description: "The members" })
  list(@Request() req): Promise<HouseholdMemberView[]> {
    return this.service.list(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: "Add a person to the household" })
  @ApiResponse({ status: 201, description: "The new member" })
  create(
    @Request() req,
    @Body() dto: CreateHouseholdMemberDto,
  ): Promise<HouseholdMemberView> {
    return this.service.create(req.user.id, dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Rename or reorder a household member" })
  @ApiResponse({ status: 200, description: "The member" })
  update(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateHouseholdMemberDto,
  ): Promise<HouseholdMemberView> {
    return this.service.update(req.user.id, id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary: "Remove a household member; their accounts become joint",
  })
  @ApiResponse({ status: 204, description: "Removed" })
  remove(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.remove(req.user.id, id);
  }
}
