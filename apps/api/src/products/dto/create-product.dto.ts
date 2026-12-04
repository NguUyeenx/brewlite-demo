import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsProductImageUrl } from './product-image-url.validator';

export class CreateProductDto {
  @ApiProperty({ example: 'Cà phê sữa đá', description: 'Tên sản phẩm', maxLength: 120 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 35000, description: 'Giá cơ bản (VND)', minimum: 0, maximum: 10000000 })
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  basePrice: number;

  @ApiProperty({ example: 100, description: 'Số lượng trong kho', minimum: 0, maximum: 100000 })
  @IsInt()
  @Min(0)
  @Max(100_000)
  stock: number;

  @ApiPropertyOptional({
    example: 'https://images.unsplash.com/photo-1664515725366-e8328e9dc834?auto=format&fit=crop&w=800&q=80',
    description: 'Link ảnh HTTPS hoặc đường dẫn ảnh đã tải lên (/products/images/<uuid>)',
    nullable: true,
    maxLength: 2048,
  })
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  @IsOptional()
  @ValidateIf((_object, value: unknown) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(2048)
  @IsProductImageUrl()
  imageUrl?: string | null;
}
