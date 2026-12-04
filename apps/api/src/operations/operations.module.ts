import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AccountsService } from './accounts.service';
import { CatalogAdminService } from './catalog-admin.service';
import { FulfillmentService } from './fulfillment.service';
import {
  AccountsController,
  AdminOverviewController,
  CatalogAdminController,
  FulfillmentController,
} from './operations.controller';

@Module({
  imports: [AuthModule],
  controllers: [
    AccountsController,
    AdminOverviewController,
    CatalogAdminController,
    FulfillmentController,
  ],
  providers: [AccountsService, CatalogAdminService, FulfillmentService, RolesGuard],
})
export class OperationsModule {}
