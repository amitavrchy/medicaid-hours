import { Module } from '@nestjs/common';
import { DocumentsController, MembersController, SmsController } from './modules/members.controller';
import { MembersService } from './modules/members.service';
import { OtpController, OtpService } from './modules/otp';
import { OcrService } from './platform/ocr';
import { BillingModule } from './platform/billing';
import { PlatformModule } from './platform/platform.module';

@Module({ imports: [PlatformModule, BillingModule], controllers: [OtpController, MembersController, DocumentsController, SmsController], providers: [MembersService, OtpService, OcrService] })
export class AppModule {}
