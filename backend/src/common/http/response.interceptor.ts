import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';
import { ApiSuccess, Paginated } from './api-response';

/** Membungkus semua respons sukses menjadi `{ data, meta? }`. File/stream dibiarkan apa adanya. */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((body: unknown): unknown => {
        if (body instanceof StreamableFile) return body;
        if (body instanceof Paginated)
          return {
            data: body.items,
            meta: body.meta,
          } satisfies ApiSuccess<unknown>;
        return { data: body ?? null } satisfies ApiSuccess<unknown>;
      }),
    );
  }
}
