import { Test } from '@nestjs/testing';
import { WebhooksModule } from './webhooks.module';

describe('WebhooksModule', () => {
  it('compiles on its own', async () => {
    process.env.DATABASE_URL ??=
      'postgresql://quid:quid@localhost:5432/quid_test?schema=public';
    process.env.JWT_SECRET ??=
      'test-jwt-secret-that-is-at-least-32-characters-long';
    const moduleRef = await Test.createTestingModule({
      imports: [WebhooksModule],
    })
      .useMocker(() => ({}))
      .compile();

    expect(moduleRef.get(WebhooksModule)).toBeInstanceOf(WebhooksModule);
  });
});
