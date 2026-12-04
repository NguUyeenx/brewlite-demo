import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductImage, type SupportedProductImageMime } from './product-image.entity';

export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_UPLOAD_TRANSPORT_BYTES = 3 * 1024 * 1024;

export interface UploadedImageFile {
  buffer?: Buffer;
  mimetype?: string;
  originalname?: string;
  size?: number;
}

export interface StoredProductImageResult {
  id: string;
  imageUrl: string;
  mimeType: SupportedProductImageMime;
  sizeBytes: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectImageMimeType(buffer: Buffer): SupportedProductImageMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

@Injectable()
export class ProductImagesService {
  constructor(
    @InjectRepository(ProductImage)
    private readonly imagesRepository: Repository<ProductImage>,
  ) {}

  async store(file: UploadedImageFile | undefined): Promise<StoredProductImageResult> {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'IMAGE_FILE_REQUIRED',
        message: 'Hãy chọn tệp ảnh hợp lệ để tải lên.',
      });
    }

    if (file.buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
      throw new PayloadTooLargeException({
        code: 'IMAGE_FILE_TOO_LARGE',
        message: 'Ảnh vượt quá giới hạn 2 MB.',
      });
    }

    const mimeType = detectImageMimeType(file.buffer);
    if (!mimeType) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_IMAGE_TYPE',
        message: 'Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.',
      });
    }

    const entity = this.imagesRepository.create({
      mimeType,
      sizeBytes: file.buffer.length,
      data: file.buffer,
    });
    const saved = await this.imagesRepository.save(entity);

    return {
      id: saved.id,
      imageUrl: `/products/images/${saved.id}`,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
    };
  }

  async findById(id: string): Promise<ProductImage> {
    const image = await this.imagesRepository.findOne({ where: { id } });
    if (!image) {
      throw new NotFoundException({
        code: 'IMAGE_NOT_FOUND',
        message: 'Không tìm thấy ảnh sản phẩm.',
      });
    }
    return image;
  }
}
