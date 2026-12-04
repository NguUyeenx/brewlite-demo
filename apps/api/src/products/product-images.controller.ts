import { Controller, Get, Param, ParseUUIDPipe, Res, StreamableFile } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ProductImagesService } from './product-images.service';

@ApiTags('Products')
@Controller('products/images')
export class ProductImagesController {
  constructor(private readonly productImagesService: ProductImagesService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Stream an uploaded product image by UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Binary image bytes (JPEG, PNG, or WebP).' })
  @ApiBadRequestResponse({ description: 'The image id must be a UUID.' })
  @ApiNotFoundResponse({ description: 'The image does not exist.' })
  async getImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const image = await this.productImagesService.findById(id);
    response.setHeader('Content-Type', image.mimeType);
    response.setHeader('Content-Length', String(image.data.length));
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return new StreamableFile(image.data, {
      type: image.mimeType,
      length: image.data.length,
    });
  }
}
