import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import { OwnerOnly } from "../delegation/decorators/delegate-access.decorator";
import { DismissSuggestionDto } from "./dto/dismiss-suggestion.dto";
import { SuggestionsService } from "./suggestions.service";

/** Owner-only: a suggestion is read from, and saved to, the whole ledger. */
@ApiTags("Suggestions")
@Controller("suggestions")
@UseGuards(AuthGuard("jwt"))
@OwnerOnly()
@ApiBearerAuth()
export class SuggestionsController {
  constructor(private readonly suggestionsService: SuggestionsService) {}

  @Get("bills")
  @ApiOperation({ summary: "Suggested and dismissed Bills & Deposits" })
  getBills(@Request() req: { user: { id: string } }) {
    return this.suggestionsService.getBills(req.user.id);
  }

  @Get("rules")
  @ApiOperation({ summary: "Suggested and dismissed rules" })
  getRules(@Request() req: { user: { id: string } }) {
    return this.suggestionsService.getRules(req.user.id);
  }

  @Post("dismissals")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Dismiss a suggestion for three years" })
  dismiss(
    @Request() req: { user: { id: string } },
    @Body() dto: DismissSuggestionDto,
  ) {
    return this.suggestionsService.dismiss(req.user.id, dto.kind, dto.key);
  }

  @Delete("dismissals/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Forget a dismissal" })
  restore(
    @Request() req: { user: { id: string } },
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.suggestionsService.restore(req.user.id, id);
  }
}
