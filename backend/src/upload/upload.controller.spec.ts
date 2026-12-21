import { Test, TestingModule } from '@nestjs/testing';
import { UploadController } from './upload.controller';
import { UploadService } from './upload.service';
import { UploadQuotaExceededException } from './upload-quota-exceeded.exception';

describe('UploadController', () => {
  const uploadService = {
    uploadFile: jest.fn(),
    uploadJson: jest.fn(),
  };
  let controller: UploadController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [{ provide: UploadService, useValue: uploadService }],
    }).compile();
    controller = module.get<UploadController>(UploadController);
  });

  it('passes the authenticated wallet address to both upload paths', async () => {
    const request = { user: { userId: 'user-id', address: 'GJWTWALLET' } };
    const file = {
      originalname: 'proof.png',
      mimetype: 'image/png',
      size: 3,
      buffer: Buffer.from('png'),
    };
    uploadService.uploadFile.mockResolvedValue({ cid: 'file-cid' });
    uploadService.uploadJson.mockResolvedValue({ cid: 'json-cid' });

    await controller.uploadFile(file, request);
    await controller.uploadJson({ feedback: 'ok' }, request);

    expect(uploadService.uploadFile).toHaveBeenCalledWith(
      file,
      'GJWTWALLET',
    );
    expect(uploadService.uploadJson).toHaveBeenCalledWith(
      { feedback: 'ok' },
      'GJWTWALLET',
    );
  });

  it('propagates quota errors from JSON uploads', async () => {
    const quotaError = new UploadQuotaExceededException('quota exceeded', 60);
    uploadService.uploadJson.mockRejectedValue(quotaError);

    await expect(
      controller.uploadJson({}, { user: { userId: 'user-id', address: 'G1' } }),
    ).rejects.toBe(quotaError);
  });
});
