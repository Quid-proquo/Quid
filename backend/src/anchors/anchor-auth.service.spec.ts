import { Keypair, Networks, StrKey, WebAuth } from '@stellar/stellar-sdk';
import { UnauthorizedException } from '@nestjs/common';
import { AnchorAuthService } from './anchor-auth.service';

describe('AnchorAuthService', () => {
  let prisma: any;
  let config: any;
  let service: AnchorAuthService;

  beforeEach(() => {
    prisma = { anchorSession: { upsert: jest.fn().mockResolvedValue({}) } };
    config = {
      get: jest.fn((key: string, fallback?: string) =>
        key === 'ANCHOR_TOKEN_KEY'
          ? '11'.repeat(32)
          : key === 'STELLAR_NETWORK'
            ? Networks.TESTNET
            : fallback,
      ),
    };
    service = new AnchorAuthService(prisma, config);
  });

  it('validates and returns an anchor-signed challenge', async () => {
    const signer = Keypair.random();
    const challenge = WebAuth.buildChallengeTx(
      signer,
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      'testanchor',
      300,
      Networks.TESTNET,
      'testanchor',
    );
    jest.spyOn(service as any, 'fetchToml').mockResolvedValue({
      SIGNING_KEY: signer.publicKey(),
      WEB_AUTH_ENDPOINT: 'https://testanchor/auth',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ transaction: challenge }),
    } as any);
    await expect(
      service.challenge(
        'testanchor',
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      ),
    ).resolves.toMatchObject({ transaction: challenge });
  });

  it('rejects a challenge signed by the wrong anchor key', async () => {
    const wrong = Keypair.random();
    const challenge = WebAuth.buildChallengeTx(
      wrong,
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      'testanchor',
      300,
      Networks.TESTNET,
      'testanchor',
    );
    jest.spyOn(service as any, 'fetchToml').mockResolvedValue({
      SIGNING_KEY: Keypair.random().publicKey(),
      WEB_AUTH_ENDPOINT: 'https://testanchor/auth',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ transaction: challenge }),
    } as any);
    await expect(
      service.challenge(
        'testanchor',
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('encrypts tokens at rest and decrypts them in the spec', async () => {
    jest
      .spyOn(service as any, 'fetchToml')
      .mockResolvedValue({ WEB_AUTH_ENDPOINT: 'https://testanchor/auth' });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ token: 'anchor.jwt', expires_in: 3600 }),
    } as any);
    await service.exchangeToken(
      'testanchor',
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      'signed-xdr',
    );
    const stored =
      prisma.anchorSession.upsert.mock.calls[0][0].create.jwtEncrypted;
    expect(stored).not.toContain('anchor.jwt');
    expect(service.decrypt(stored)).toBe('anchor.jwt');
  });

  it('returns unsupported for SEP-45 contract accounts', async () => {
    jest.spyOn(service as any, 'fetchToml').mockResolvedValue({
      SIGNING_KEY: Keypair.random().publicKey(),
      WEB_AUTH_ENDPOINT: 'https://testanchor/auth',
      SEP45: 'false',
    });
    await expect(
      service.challenge('testanchor', StrKey.encodeContract(Buffer.alloc(32))),
    ).rejects.toThrow('SEP-45');
  });

  it('rejects missing challenge transactions', async () => {
    jest.spyOn(service as any, 'fetchToml').mockResolvedValue({
      SIGNING_KEY: Keypair.random().publicKey(),
      WEB_AUTH_ENDPOINT: 'https://testanchor/auth',
    });
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: () => Promise.resolve({}) } as any);
    await expect(
      service.challenge(
        'testanchor',
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      ),
    ).rejects.toThrow('Anchor returned no challenge');
  });
});
