import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCodes } from '../common/errors/error-codes';

export class UploadQuotaExceededException extends HttpException {
  constructor(message: string, retryAfterSeconds: number) {
    super(
      {
        code: ErrorCodes.UPLOAD_QUOTA_EXCEEDED,
        message,
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
