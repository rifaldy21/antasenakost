import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { ApiErrorBody } from './api-response';

/** Kode error yang stabil untuk dipakai frontend (jangan bergantung pada teks pesan). */
const STATUS_CODE: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_FAILED',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
};

/** Lempar error bisnis dengan kode khusus, mis. new AppException(409, 'ROOM_NOT_AVAILABLE', 'Kamar sudah dipesan'). */
export class AppException extends HttpException {
  constructor(
    status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message, status);
  }
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const { status, body } = this.toBody(exception);
    const requestId = req.headers['x-request-id'];
    if (typeof requestId === 'string') body.error.requestId = requestId;
    if (status >= 500)
      this.logger.error(
        `${req.method} ${req.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    res.status(status).json(body);
  }

  private toBody(e: unknown): { status: number; body: ApiErrorBody } {
    if (e instanceof AppException) {
      return {
        status: e.getStatus(),
        body: {
          error: { code: e.code, message: e.message, details: e.details },
        },
      };
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const resp = e.getResponse();
      // ValidationPipe mengembalikan { message: string[] } → jadikan VALIDATION_FAILED dengan detail per field.
      if (
        status === 400 &&
        typeof resp === 'object' &&
        Array.isArray((resp as { message?: unknown }).message)
      ) {
        return {
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          body: {
            error: {
              code: 'VALIDATION_FAILED',
              message: 'Data yang dikirim tidak valid.',
              details: (resp as { message: string[] }).message,
            },
          },
        };
      }
      const message =
        typeof resp === 'string'
          ? resp
          : ((resp as { message?: string }).message ?? e.message);
      return {
        status,
        body: { error: { code: STATUS_CODE[status] ?? 'ERROR', message } },
      };
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') {
        return {
          status: 409,
          body: {
            error: {
              code: 'CONFLICT',
              message: 'Data dengan nilai unik tersebut sudah ada.',
              details: e.meta,
            },
          },
        };
      }
      if (e.code === 'P2025') {
        return {
          status: 404,
          body: {
            error: { code: 'NOT_FOUND', message: 'Data tidak ditemukan.' },
          },
        };
      }
    }
    return {
      status: 500,
      body: {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Terjadi kesalahan pada server.',
        },
      },
    };
  }
}
