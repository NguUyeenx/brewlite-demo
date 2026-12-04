import { BadRequestException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { isValidProductImageUrl } from './dto/product-image-url.validator';
import { ProductImage } from './product-image.entity';
import {
  detectImageMimeType,
  MAX_PRODUCT_IMAGE_BYTES,
  ProductImagesService,
} from './product-images.service';

const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const SAMPLE_WEBP = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');

describe('ProductImagesService', () => {
  const imageId = '11111111-2222-4333-8444-555555555555';

  it('detects JPEG, PNG, and WebP magic bytes and rejects SVG/script payloads', () => {
    expect(detectImageMimeType(SAMPLE_JPEG)).toBe('image/jpeg');
    expect(detectImageMimeType(SAMPLE_PNG)).toBe('image/png');
    expect(detectImageMimeType(SAMPLE_WEBP)).toBe('image/webp');
    expect(detectImageMimeType(Buffer.from('<svg onload=alert(1)></svg>'))).toBeNull();
    expect(detectImageMimeType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageMimeType(Buffer.alloc(0))).toBeNull();
  });

  it('stores valid image bytes and returns an internal /products/images/<uuid> URL', async () => {
    const repo = {
      create: jest.fn((value: Partial<ProductImage>) => value),
      save: jest.fn(async (entity: Partial<ProductImage>) => ({
        id: imageId,
        mimeType: entity.mimeType,
        sizeBytes: entity.sizeBytes,
        data: entity.data,
        createdAt: new Date(),
      })),
    } as unknown as Repository<ProductImage>;
    const service = new ProductImagesService(repo);

    const result = await service.store({ buffer: SAMPLE_PNG, originalname: 'latte.png' });

    expect(result).toEqual({
      id: imageId,
      imageUrl: `/products/images/${imageId}`,
      mimeType: 'image/png',
      sizeBytes: SAMPLE_PNG.length,
    });
  });

  it('rejects missing, unsupported, or oversized uploads', async () => {
    const repo = {} as Repository<ProductImage>;
    const service = new ProductImagesService(repo);

    await expect(service.store(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.store({ buffer: Buffer.alloc(0) })).rejects.toMatchObject({
      response: { code: 'IMAGE_FILE_REQUIRED' },
    });
    await expect(
      service.store({ buffer: Buffer.from('<svg></svg>'), mimetype: 'image/png' }),
    ).rejects.toMatchObject({
      response: { code: 'UNSUPPORTED_IMAGE_TYPE' },
    });

    const oversized = Buffer.concat([SAMPLE_PNG, Buffer.alloc(MAX_PRODUCT_IMAGE_BYTES)]);
    await expect(service.store({ buffer: oversized })).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
  });

  it('loads stored images and throws IMAGE_NOT_FOUND when missing', async () => {
    const record = {
      id: imageId,
      mimeType: 'image/png',
      sizeBytes: SAMPLE_PNG.length,
      data: SAMPLE_PNG,
      createdAt: new Date(),
    } as ProductImage;
    const findOne = jest.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(null);
    const service = new ProductImagesService({ findOne } as unknown as Repository<ProductImage>);

    await expect(service.findById(imageId)).resolves.toBe(record);
    await expect(service.findById(imageId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('validates both HTTPS URLs and uploaded /products/images/<uuid> paths', () => {
    expect(isValidProductImageUrl('https://images.unsplash.com/photo-1')).toBe(true);
    expect(isValidProductImageUrl(`/products/images/${imageId}`)).toBe(true);
    expect(isValidProductImageUrl('http://insecure.example.com/a.jpg')).toBe(false);
    expect(isValidProductImageUrl('javascript:alert(1)')).toBe(false);
    expect(isValidProductImageUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isValidProductImageUrl('/products/images/not-a-uuid')).toBe(false);
  });
});
