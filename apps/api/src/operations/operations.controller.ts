import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/guards/roles.guard';
import type { AccountIdentity } from '../auth/strategies/jwt.strategy';
import {
  MAX_UPLOAD_TRANSPORT_BYTES,
  ProductImagesService,
  type UploadedImageFile,
} from '../products/product-images.service';
import { UserRole } from '../users/user.entity';
import { AccountsService } from './accounts.service';
import { CatalogAdminService } from './catalog-admin.service';
import { FulfillmentService } from './fulfillment.service';
import {
  AccountsQueryDto,
  CatalogQueryDto,
  CreateAccountDto,
  CreateProductDto,
  FulfillOrderDto,
  FulfillmentQueryDto,
  UpdateAccountDto,
  UpdateProductDto,
} from './operations.dto';

@ApiTags('Admin accounts')
@ApiBearerAuth('bearer')
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @ApiOperation({ summary: 'List and filter managed user accounts' })
  @ApiOkResponse({ description: 'Paginated user accounts.' })
  @ApiUnauthorizedResponse({ description: 'A valid bearer token is required.' })
  @ApiForbiddenResponse({ description: 'Admin role is required.' })
  list(@Query() query: AccountsQueryDto) {
    return this.accounts.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a customer, staff, or admin account' })
  @ApiCreatedResponse({ description: 'Account created.' })
  @ApiConflictResponse({ description: 'EMAIL_ALREADY_REGISTERED' })
  create(@Body() input: CreateAccountDto) {
    return this.accounts.create(input);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update account profile, role, active state, or password' })
  @ApiOkResponse({ description: 'Account updated.' })
  @ApiNotFoundResponse({ description: 'ACCOUNT_NOT_FOUND' })
  @ApiConflictResponse({ description: 'SELF_ADMIN_LOCKOUT' })
  update(
    @Req() { user }: { user: AccountIdentity },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateAccountDto,
  ) {
    return this.accounts.update(user.userId, id, input);
  }
}

@ApiTags('Admin overview')
@ApiBearerAuth('bearer')
@Controller('admin/overview')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminOverviewController {
  constructor(private readonly catalog: CatalogAdminService) {}

  @Get()
  @ApiOperation({ summary: 'Read operational metrics for revenue, queue, accounts, and inventory' })
  @ApiOkResponse({ description: 'Operational dashboard summary.' })
  @ApiUnauthorizedResponse({ description: 'A valid bearer token is required.' })
  @ApiForbiddenResponse({ description: 'Admin role is required.' })
  overview() {
    return this.catalog.overview();
  }
}

@ApiTags('Admin catalog')
@ApiBearerAuth('bearer')
@Controller('admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class CatalogAdminController {
  constructor(
    private readonly catalog: CatalogAdminService,
    private readonly productImages: ProductImagesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List and filter products with inventory counters' })
  @ApiOkResponse({ description: 'Paginated product list and stock counters.' })
  list(@Query() query: CatalogQueryDto) {
    return this.catalog.list(query);
  }

  @Post('images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_TRANSPORT_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload a product image (JPEG, PNG, or WebP, max 2 MB)' })
  @ApiCreatedResponse({ description: 'Image stored and ready to attach to a product.' })
  @ApiBadRequestResponse({ description: 'IMAGE_FILE_REQUIRED or UNSUPPORTED_IMAGE_TYPE' })
  @ApiPayloadTooLargeResponse({ description: 'IMAGE_FILE_TOO_LARGE' })
  uploadImage(@UploadedFile() file: UploadedImageFile | undefined) {
    return this.productImages.store(file);
  }

  @Post()
  @ApiOperation({ summary: 'Add a product to the menu catalog' })
  @ApiCreatedResponse({ description: 'Product created.' })
  @ApiConflictResponse({ description: 'PRODUCT_NAME_CONFLICT' })
  create(@Body() input: CreateProductDto) {
    return this.catalog.create(input);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update product details, price, or stock under row lock' })
  @ApiOkResponse({ description: 'Product updated.' })
  @ApiNotFoundResponse({ description: 'PRODUCT_NOT_FOUND' })
  @ApiConflictResponse({ description: 'PRODUCT_NAME_CONFLICT' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateProductDto) {
    return this.catalog.update(id, input);
  }
}

@ApiTags('Order fulfillment')
@ApiBearerAuth('bearer')
@Controller('staff/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class FulfillmentController {
  constructor(private readonly fulfillment: FulfillmentService) {}

  @Get()
  @ApiOperation({ summary: 'List paid and counter fulfillment orders with status totals' })
  @ApiOkResponse({ description: 'Paginated order queue and status counts.' })
  @ApiUnauthorizedResponse({ description: 'A valid bearer token is required.' })
  @ApiForbiddenResponse({ description: 'Staff or Admin role is required.' })
  list(@Query() query: FulfillmentQueryDto) {
    return this.fulfillment.list(query);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Advance a paid order through PREPARING, READY, and COMPLETED' })
  @ApiOkResponse({ description: 'Updated order.' })
  @ApiNotFoundResponse({ description: 'Order not found.' })
  @ApiConflictResponse({ description: 'INVALID_ORDER_TRANSITION' })
  transition(@Param('id', ParseUUIDPipe) id: string, @Body() input: FulfillOrderDto) {
    return this.fulfillment.transition(id, input.status);
  }
}
