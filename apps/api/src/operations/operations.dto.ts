import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean, IsEnum, IsIn, IsOptional, IsString, MaxLength, Validate, ValidateIf,
} from 'class-validator';
import { RegisterDto, MvpPasswordPolicyConstraint } from '../auth/dto/register.dto';
import { OrderListQueryDto } from '../orders/dto/create-order.dto';
import { OrderStatus } from '../orders/order.entity';
import { UserRole } from '../users/user.entity';

export { CreateProductDto } from '../products/dto/create-product.dto';
export { UpdateProductDto } from '../products/dto/update-product.dto';

export class CreateAccountDto extends RegisterDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  role: UserRole;
}

export class UpdateAccountDto extends PickType(CreateAccountDto, ['fullName', 'role']) {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;

  @ApiPropertyOptional({ writeOnly: true, minLength: 8 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Validate(MvpPasswordPolicyConstraint)
  password?: string;
}

class SearchQueryDto extends OrderListQueryDto {
  @ApiPropertyOptional({ maxLength: 254 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsOptional()
  @IsString()
  @MaxLength(254)
  search?: string;
}

const activeOptions = ['true', 'false'] as const;

export class AccountsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: activeOptions })
  @IsOptional()
  @IsIn(activeOptions)
  active?: (typeof activeOptions)[number];
}

export const fulfillmentStatuses = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.COMPLETED,
] as const;

export type FulfillmentStatus = (typeof fulfillmentStatuses)[number];

export class FulfillmentQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: fulfillmentStatuses })
  @IsOptional()
  @IsIn(fulfillmentStatuses)
  status?: FulfillmentStatus;
}

const nextStatuses = [OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED] as const;

export class FulfillOrderDto {
  @ApiProperty({ enum: nextStatuses })
  @IsIn(nextStatuses)
  status: (typeof nextStatuses)[number];
}

export const stockStatusFilters = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockStatusFilter = (typeof stockStatusFilters)[number];

export class CatalogQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: stockStatusFilters })
  @IsOptional()
  @IsIn(stockStatusFilters)
  stockStatus?: StockStatusFilter;
}
