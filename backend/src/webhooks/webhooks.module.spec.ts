import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { WebhooksModule } from './webhooks.module';

describe('WebhooksModule', () => {
  it('compiles on its own', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [WebhooksModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(ConfigService)
      .useValue({
        get: jest.fn(),
        getOrThrow: jest.fn().mockReturnValue('test-secret'),
      })
      .useMocker(() => ({}))
      .compile();

    expect(moduleRef.get(WebhooksModule)).toBeInstanceOf(WebhooksModule);
  });
});
