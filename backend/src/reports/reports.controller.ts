import {
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser, RequirePerm } from '../auth/decorators';
import { PdfService } from '../pdf/pdf.service';
import { DashboardService } from './dashboard.service';
import {
  agingTable,
  occupancyTable,
  revenueTable,
  tablePdf,
} from './report-export';
import {
  ExportQueryDto,
  PeriodQueryDto,
  PropertyQueryDto,
  REPORT_TYPES,
  SearchQueryDto,
  type ReportType,
} from './reports.dto';
import { ReportsService } from './reports.service';
import { tableXlsx } from './report-xlsx';
import { SearchService } from './search.service';
import { RequireView } from '../auth/view-access';

const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const printedAt = () =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly pdf: PdfService,
    private readonly audit: AuditService,
  ) {}

  /** Pendapatan per komponen per bulan (FR-M9-01). Hanya `report.revenue`. */
  @Get('revenue')
  @RequirePerm('report.revenue')
  revenue(@CurrentUser() user: AuthUser, @Query() q: PeriodQueryDto) {
    return this.reports.revenue(user, q);
  }

  /** Okupansi per bulan (snapshot) dan per properti saat ini (FR-M9-02). */
  @Get('occupancy')
  @RequireView('reports')
  occupancy(@CurrentUser() user: AuthUser, @Query() q: PeriodQueryDto) {
    return this.reports.occupancy(user, q);
  }

  /** Tunggakan dengan umur 1–7, 8–30, 31–60, > 60 hari (FR-M9-03). */
  @Get('aging')
  @RequireView('reports')
  aging(@CurrentUser() user: AuthUser, @Query() q: PropertyQueryDto) {
    return this.reports.aging(user, q);
  }

  /** Ekspor Excel (.xlsx) atau PDF berkop (FR-M9-04/05). */
  @Get(':type/export')
  @RequireView('reports')
  @ApiProduces(XLSX_TYPE, 'application/pdf')
  async export(
    @CurrentUser() user: AuthUser,
    @Param('type', new ParseEnumPipe(REPORT_TYPES)) type: ReportType,
    @Query() q: ExportQueryDto,
    @Req() req: Request,
  ) {
    const table =
      type === 'revenue'
        ? revenueTable(await this.reports.revenue(user, q))
        : type === 'occupancy'
          ? occupancyTable(await this.reports.occupancy(user, q))
          : agingTable(await this.reports.aging(user, q));
    await this.audit.record({
      actor: user,
      action: 'Ekspor laporan',
      entity: 'Report',
      summary: `${table.title} · ${q.format.toUpperCase()} · ${table.meta.slice(0, 2).join(' · ')}`,
      propertyId: q.property ?? null,
      ip: req.ip,
    });
    if (q.format === 'pdf') {
      const buffer = await this.pdf.render(tablePdf(table, printedAt()));
      return new StreamableFile(buffer, {
        type: 'application/pdf',
        disposition: `attachment; filename="${table.fileBase}.pdf"`,
        length: buffer.length,
      });
    }
    const buffer = await tableXlsx(table, printedAt());
    return new StreamableFile(buffer, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="${table.fileBase}.xlsx"`,
      length: buffer.length,
    });
  }
}

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** KPI Owner/Super Admin (FR-M8-01–05). */
  @Get()
  get(@CurrentUser() user: AuthUser, @Query() q: PropertyQueryDto) {
    return this.dashboard.dashboard(user, q.property);
  }

  /** Tugas hari ini untuk staff (FR-M8-06). */
  @Get('agenda')
  agenda(@CurrentUser() user: AuthUser, @Query() q: PropertyQueryDto) {
    return this.dashboard.agenda(user, q.property);
  }

  /** Angka badge menu & topbar. */
  @Get('badges')
  badges(@CurrentUser() user: AuthUser) {
    return this.dashboard.badges(user);
  }
}

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Pencarian global kamar, tenant, kontrak, invoice (T-17). */
  @Get()
  find(@CurrentUser() user: AuthUser, @Query() q: SearchQueryDto) {
    return this.search.search(user, q.q);
  }
}
