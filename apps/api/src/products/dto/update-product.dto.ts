import { ApiPropertyOptional } from '@nestjs/swagger';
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

export class UpdateProductDto {
  @ApiPropertyOptional({ example: 'Cà phê sữa đá', maxLength: 120 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 35000, minimum: 0, maximum: 10000000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  basePrice?: number;

  @ApiPropertyOptional({ example: 100, minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  stock?: number;

  @ApiPropertyOptional({
    example: 'https://images.unsplash.com/photo-1664515725366-e8328e9dc834?auto=format&fit=crop&w=800&q=80',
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
