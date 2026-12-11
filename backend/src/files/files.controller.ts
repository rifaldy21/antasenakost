import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  FileUrlResponse,
  PresignUploadDto,
  PresignUploadResponse,
} from './dto/presign.dto';
import { FilesService } from './files.service';

// TODO(S1-01/S1-02): lindungi dengan JwtAuthGuard dan cek hak akses per tujuan file.
// Sampai Sprint 1 selesai, endpoint ini hanya untuk lingkungan development.
@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('presign')
  @ApiCreatedResponse({ type: PresignUploadResponse })
  presign(@Body() dto: PresignUploadDto) {
    return this.files.presignUpload(dto);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOkResponse({ description: 'File terverifikasi ada di penyimpanan' })
  confirm(@Param('id', ParseUUIDPipe) id: string) {
    return this.files.confirm(id);
  }

  @Get(':id/url')
  @ApiOkResponse({ type: FileUrlResponse })
  url(@Param('id', ParseUUIDPipe) id: string) {
    return this.files.downloadUrl(id);
  }
}
