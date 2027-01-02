import {
  BadRequestException,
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import { memoryStorage } from "multer";
import { extractPdfRows } from "../common/pdf-text";
import { tr } from "../i18n/translate";
import { readStatementRows, StatementReading } from "./statement-pdf.parser";
import {
  CreateInvestmentTaxStatementDto,
  UpdateInvestmentTaxStatementDto,
} from "./dto/investment-tax-statement.dto";
import { HoldingPair } from "./holding-years";
import {
  InvestmentTaxStatementsService,
  InvestmentTaxStatementView,
  SecurityCostBaseView,
} from "./investment-tax-statements.service";

const STATEMENT_PDF_MAX_BYTES = 5 * 1024 * 1024;
const STATEMENT_PDF_MAX_PAGES = 40;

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

  @Get("holding-pairs")
  @ApiOperation({ summary: "The years each account held each security" })
  @ApiResponse({ status: 200, description: "Account, security and years" })
  @ApiQuery({ name: "through", required: false, type: Number })
  holdingPairs(
    @Request() req,
    @Query("through", new ParseIntPipe({ optional: true })) through?: number,
  ): Promise<HoldingPair[]> {
    return this.service.holdingPairs(req.user.id, through);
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

  @Post("read-pdf")
  @HttpCode(200)
  @ApiOperation({ summary: "Read a statement PDF's figures; saves nothing" })
  @ApiConsumes("multipart/form-data")
  @ApiResponse({ status: 200, description: "The figures found" })
  @ApiResponse({ status: 400, description: "Not a readable text PDF" })
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: STATEMENT_PDF_MAX_BYTES, files: 1 },
    }),
  )
  async readPdf(
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<StatementReading> {
    let rows: string[] = [];
    try {
      if (file)
        rows = await extractPdfRows(file.buffer, STATEMENT_PDF_MAX_PAGES);
    } catch {
      rows = [];
    }
    if (rows.length === 0) {
      throw new BadRequestException(
        tr(
          "errors.investmentTaxStatements.unreadablePdf",
          "No text could be read from that file. Choose the statement PDF from the registry or fund, not a scan or photo.",
        ),
      );
    }
    return readStatementRows(rows);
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
