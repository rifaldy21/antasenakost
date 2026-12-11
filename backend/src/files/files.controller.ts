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
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/decorators';
import { FilesService } from './files.service';

// Wajib login (guard global, S1-01). Pembatasan akses file privat (KTP) per properti menyusul di S3-01.
@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('presign')
  @ApiCreatedResponse({ type: PresignUploadResponse })
  presign(@Body() dto: PresignUploadDto, @CurrentUser() user: AuthUser) {
    return this.files.presignUpload(dto, user.id);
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
