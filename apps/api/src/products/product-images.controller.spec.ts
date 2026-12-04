import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import { ProductImagesController } from './product-images.controller';
import { ProductImagesService } from './product-images.service';

describe('ProductImagesController HTTP routes', () => {
  let app: INestApplication;
  let findById: jest.Mock;
  const imageId = '11111111-2222-4333-8444-555555555555';
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  beforeAll(async () => {
    findById = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductImagesController],
      providers: [
        {
          provide: ProductImagesService,
          useValue: { findById },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    findById.mockReset();
  });

  it('GET /products/images/:id streams binary image bytes with immutable cache headers', async () => {
    findById.mockResolvedValue({
      id: imageId,
      mimeType: 'image/png',
      sizeBytes: pngBytes.length,
      data: pngBytes,
    });

    const response = await request(app.getHttpServer())
      .get(`/products/images/${imageId}`)
      .expect(200);

    expect(response.headers['content-type']).toContain('image/png');
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.from(response.body as Buffer)).toEqual(pngBytes);
  });

  it('returns 404 when the image does not exist and 400 for an invalid UUID', async () => {
    findById.mockRejectedValue(
      new NotFoundException({ code: 'IMAGE_NOT_FOUND', message: 'Not found.' }),
    );

    const missing = await request(app.getHttpServer())
      .get(`/products/images/${imageId}`)
      .expect(404);
    expect(missing.body).toMatchObject({ code: 'IMAGE_NOT_FOUND' });

    await request(app.getHttpServer()).get('/products/images/not-a-uuid').expect(400);
  });
});
