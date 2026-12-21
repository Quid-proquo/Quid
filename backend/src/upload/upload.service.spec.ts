import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { ImageProcessor } from './image-processor';
import { IPFS_CLIENT, IpfsClient } from './ipfs.client';
import { UploadService } from './upload.service';
import { UploadQuotaService } from './upload-quota.service';
import { UploadQuotaExceededException } from './upload-quota-exceeded.exception';

const MAIN_CID = 'bafkreiabc';
const THUMB_CID = 'bafkreithumb';
const TEST_ADDRESS = 'GTESTADDRESS';

const mockConfig: Partial<Record<string, string>> = {};

const mockConfigService = {
  get: (key: string, defaultValue?: string | number) =>
    mockConfig[key] ?? defaultValue,
};

const mockPin = jest.fn();
const mockIpfsClient: Partial<IpfsClient> = { pin: mockPin };
const mockQuotaService = {
  reserve: jest.fn().mockResolvedValue(undefined),
};

const createPng = () =>
  sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 12, g: 34, b: 56 },
    },
  })
    .png()
    .toBuffer();

const mockPins = (mainSize = 6, thumbnailSize = 3) => {
  mockPin
    .mockResolvedValueOnce({ cid: MAIN_CID, size: mainSize })
    .mockResolvedValueOnce({ cid: THUMB_CID, size: thumbnailSize });
};

describe('UploadService', () => {
  let service: UploadService;
  let pngBuffer: Buffer;

  beforeEach(async () => {
    Object.keys(mockConfig).forEach((k) => delete mockConfig[k]);
    jest.resetAllMocks();
    mockQuotaService.reserve.mockResolvedValue(undefined);
    pngBuffer = await createPng();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadService,
        ImageProcessor,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: IPFS_CLIENT, useValue: mockIpfsClient },
        { provide: UploadQuotaService, useValue: mockQuotaService },
      ],
    }).compile();

    service = module.get<UploadService>(UploadService);
  });

  describe('uploadFile', () => {
    it('pins the processed file and thumbnail, returning real CIDs and gateway URLs', async () => {
      mockPins(6, 3);

      const result = await service.uploadFile(
        {
          originalname: 'proof.png',
          mimetype: 'image/png',
          size: pngBuffer.byteLength,
          buffer: pngBuffer,
        },
        TEST_ADDRESS,
      );

      expect(mockIpfsClient.pin).toHaveBeenCalledTimes(2);
      expect(mockQuotaService.reserve).toHaveBeenCalledWith(
        TEST_ADDRESS,
        expect.any(Number),
      );
      expect(mockQuotaService.reserve.mock.calls[0][1]).toBe(
        mockPin.mock.calls[0][0].body.byteLength +
          mockPin.mock.calls[1][0].body.byteLength,
      );
      expect(mockQuotaService.reserve.mock.invocationCallOrder[0]).toBeLessThan(
        mockPin.mock.invocationCallOrder[0],
      );
      expect(mockIpfsClient.pin).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          body: expect.any(Buffer),
          filename: 'proof.png',
          mimeType: 'image/png',
        }),
      );
      expect(mockIpfsClient.pin).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          body: expect.any(Buffer),
          filename: 'proof-thumb.webp',
          mimeType: 'image/webp',
        }),
      );
      const pinnedBody = mockPin.mock.calls[0][0].body;
      expect(await sharp(pinnedBody).metadata()).toMatchObject({
        format: 'png',
        width: 8,
        height: 8,
      });
      expect(result).toEqual({
        cid: MAIN_CID,
        filename: 'proof.png',
        mimeType: 'image/png',
        size: 6,
        gatewayUrl: `https://gateway.pinata.cloud/ipfs/${MAIN_CID}`,
        provider: 'pinata',
        thumbnailCid: THUMB_CID,
        thumbnailGatewayUrl: `https://gateway.pinata.cloud/ipfs/${THUMB_CID}`,
      });
    });

    it('strips path components out of the filename recorded in IPFS', async () => {
      mockPins();

      await service.uploadFile(
        {
          // A hostile client can send any originalname; it must not leak into
          // the IPFS DAG as a path.
          originalname: '../../etc/passwd',
          mimetype: 'text/plain',
          size: 3,
          buffer: Buffer.from('abc'),
        },
        TEST_ADDRESS,
      );

      expect(mockIpfsClient.pin).toHaveBeenCalledWith(
        expect.objectContaining({ filename: 'passwd' }),
      );
    });

    it('rejects a missing file body', async () => {
      await expect(service.uploadFile(undefined, TEST_ADDRESS)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
    });

    it('rejects an empty buffer', async () => {
      await expect(
        service.uploadFile(
          {
            originalname: 'empty.png',
            mimetype: 'image/png',
            size: 0,
            buffer: Buffer.alloc(0),
          },
          TEST_ADDRESS,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
      expect(mockQuotaService.reserve).not.toHaveBeenCalled();
    });

    it('enforces the buffer length limit, not the client-declared size', async () => {
      mockConfig.UPLOAD_MAX_BYTES = String(pngBuffer.byteLength - 1);

      await expect(
        service.uploadFile(
          {
            originalname: 'big.png',
            // Declaring a small size must not bypass the limit.
            mimetype: 'image/png',
            size: 1,
            buffer: pngBuffer,
          },
          TEST_ADDRESS,
        ),
      ).rejects.toThrow(PayloadTooLargeException);
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
      expect(mockQuotaService.reserve).not.toHaveBeenCalled();
    });

    it('uses the default size limit when UPLOAD_MAX_BYTES is unset or invalid', async () => {
      mockConfig.UPLOAD_MAX_BYTES = 'not-a-number';
      mockPins(5 * 1024 * 1024);

      const allowed = Buffer.alloc(5 * 1024 * 1024);
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);

      await expect(
        service.uploadFile(
          {
            originalname: 'ok.bin',
            mimetype: 'application/pdf',
            size: allowed.length,
            buffer: allowed,
          },
          TEST_ADDRESS,
        ),
      ).resolves.toMatchObject({ provider: 'pinata' });

      await expect(
        service.uploadFile(
          {
            originalname: 'too-big.bin',
            mimetype: 'application/pdf',
            size: oversized.length,
            buffer: oversized,
          },
          TEST_ADDRESS,
        ),
      ).rejects.toThrow(PayloadTooLargeException);
    });

    it('rejects a disallowed MIME type before it reaches the pin', async () => {
      await expect(
        service.uploadFile(
          {
            originalname: 'virus.exe',
            mimetype: 'application/x-msdownload',
            size: 3,
            buffer: Buffer.from('MZ.'),
          },
          TEST_ADDRESS,
        ),
      ).rejects.toThrow(UnsupportedMediaTypeException);
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
      expect(mockQuotaService.reserve).not.toHaveBeenCalled();
    });

    it('honours a UPLOAD_ALLOWED_MIME_TYPES override', async () => {
      mockConfig.UPLOAD_ALLOWED_MIME_TYPES = 'image/png,application/pdf';
      mockPins(3);

      await expect(
        service.uploadFile(
          {
            originalname: 'proof.png',
            mimetype: 'image/png',
            size: pngBuffer.byteLength,
            buffer: pngBuffer,
          },
          TEST_ADDRESS,
        ),
      ).resolves.toMatchObject({ mimeType: 'image/png' });

      await expect(
        service.uploadFile(
          {
            originalname: 'clip.webm',
            mimetype: 'video/webm',
            size: 3,
            buffer: Buffer.from('web'),
          },
          TEST_ADDRESS,
        ),
      ).rejects.toThrow(UnsupportedMediaTypeException);
    });
  });

  describe('uploadJson', () => {
    it('pins serialized JSON and returns a CID', async () => {
      mockPins(27);

      const result = await service.uploadJson(
        {
          feedback: 'Great dApp UX!',
          rating: 5,
        },
        TEST_ADDRESS,
      );

      expect(mockIpfsClient.pin).toHaveBeenCalledWith({
        body: Buffer.from(
          JSON.stringify({ feedback: 'Great dApp UX!', rating: 5 }),
        ),
        filename: 'feedback.json',
        mimeType: 'application/json',
      });
      expect(result).toEqual({
        cid: MAIN_CID,
        size: 27,
        gatewayUrl: `https://gateway.pinata.cloud/ipfs/${MAIN_CID}`,
        provider: 'pinata',
      });
    });

    it('rejects an oversized JSON body', async () => {
      mockConfig.UPLOAD_MAX_BYTES = '10';

      await expect(
        service.uploadJson({ padding: 'x'.repeat(100) }, TEST_ADDRESS),
      ).rejects.toThrow(PayloadTooLargeException);
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
    });

    it('rejects JSON when the MIME override excludes it', async () => {
      mockConfig.UPLOAD_ALLOWED_MIME_TYPES = 'image/png';

      await expect(service.uploadJson({ a: 1 }, TEST_ADDRESS)).rejects.toThrow(
        UnsupportedMediaTypeException,
      );
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
    });

    it('does not pin when quota reservation fails', async () => {
      const quotaError = new UploadQuotaExceededException(
        'Daily upload count quota exceeded',
        60,
      );
      mockQuotaService.reserve.mockRejectedValue(quotaError);

      await expect(
        service.uploadJson({ feedback: 'hello' }, TEST_ADDRESS),
      ).rejects.toBe(quotaError);

      expect(mockQuotaService.reserve).toHaveBeenCalledWith(
        TEST_ADDRESS,
        Buffer.byteLength(JSON.stringify({ feedback: 'hello' })),
      );
      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
    });

    it('does not pin a multipart upload when quota reservation fails', async () => {
      mockQuotaService.reserve.mockRejectedValue(
        new UploadQuotaExceededException(
          'Daily upload byte quota exceeded',
          60,
        ),
      );

      await expect(
        service.uploadFile(
          {
            originalname: 'proof.png',
            mimetype: 'image/png',
            size: pngBuffer.byteLength,
            buffer: pngBuffer,
          },
          TEST_ADDRESS,
        ),
      ).rejects.toBeInstanceOf(UploadQuotaExceededException);

      expect(mockIpfsClient.pin).not.toHaveBeenCalled();
    });
  });
});
