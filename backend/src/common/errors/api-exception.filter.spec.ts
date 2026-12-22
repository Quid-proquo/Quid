import {
  ArgumentsHost,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter';
import { UploadQuotaExceededException } from '../../upload/upload-quota-exceeded.exception';

function run(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const setHeader = jest.fn();
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ url: '/x', headers: {}, requestId: 'rid' }),
      getResponse: () => ({ status, setHeader }),
    }),
  } as unknown as ArgumentsHost;
  new ApiExceptionFilter().catch(exception, host);
  return {
    status: status.mock.calls[0][0],
    body: json.mock.calls[0][0],
    setHeader,
  };
}

describe('ApiExceptionFilter', () => {
  it('maps a Prisma unique violation to 409 without SQL text', () => {
    const out = run({
      code: 'P2002',
      message: 'Unique constraint on INSERT INTO',
    });
    expect(out.status).toBe(409);
    expect(out.body.error).toEqual({
      code: 'CONFLICT',
      message: 'Resource already exists',
      requestId: 'rid',
    });
  });

  it('keeps HttpException status and hides internals on 500', () => {
    expect(run(new ConflictException('dup')).body.error.code).toBe('CONFLICT');
    const out = run(new Error('secret stack'));
    expect(out.status).toBe(500);
    expect(JSON.stringify(out.body)).not.toContain('secret stack');
  });

  it('returns the upload quota code and Retry-After header', () => {
    const out = run(new UploadQuotaExceededException('quota exceeded', 60));

    expect(out.status).toBe(429);
    expect(out.body.error).toMatchObject({
      code: 'UPLOAD_QUOTA_EXCEEDED',
      message: 'quota exceeded',
    });
    expect(out.setHeader).toHaveBeenCalledWith('Retry-After', '60');
  });

  it('maps other 429 responses to a rate-limit error code', () => {
    const out = run(
      new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS),
    );

    expect(out.status).toBe(429);
    expect(out.body.error.code).toBe('RATE_LIMITED');
  });

  it('maps a multer hard file-size rejection to typed 413', () => {
    const out = run({ code: 'LIMIT_FILE_SIZE' });

    expect(out.status).toBe(413);
    expect(out.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
