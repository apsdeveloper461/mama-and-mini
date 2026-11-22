import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  adminReviewListQuerySchema,
  adminReviewListSchema,
  adminReviewSchema,
  imageUploadTargetSchema,
  myReviewCreateSchema,
  myReviewsSchema,
  reviewApproveSchema,
  reviewPhotoFinishSchema,
  reviewPhotoSchema,
  reviewPhotoUploadRequestSchema,
  reviewRejectSchema,
  storeFeaturedReviewsSchema,
  storeReviewPageSchema,
  storeReviewsQuerySchema,
  type AdminReview,
  type AdminReviewList,
  type MyReviews,
  type ReviewPhoto,
  type StoreFeaturedReviews,
  type StoreReviewPage,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { AdminAuth, CustomerAuth, Public } from '../../common/security/auth.decorators';
import { CurrentAdmin, CurrentCustomer } from '../../common/security/current-principal';
import type { AdminPrincipal, CustomerPrincipal } from '../../common/security/principal';
import { SettingsModule } from '../settings/settings.module';
import { ReviewsService } from './reviews.service';

class StoreReviewsQueryDto extends createZodDto(storeReviewsQuerySchema) {}
class StoreReviewPageDto extends createZodDto(storeReviewPageSchema) {}
class StoreFeaturedReviewsDto extends createZodDto(storeFeaturedReviewsSchema) {}
class MyReviewsDto extends createZodDto(myReviewsSchema) {}
class MyReviewCreateDto extends createZodDto(myReviewCreateSchema) {}
class ReviewPhotoUploadRequestDto extends createZodDto(reviewPhotoUploadRequestSchema) {}
class ReviewUploadTargetDto extends createZodDto(imageUploadTargetSchema) {}
class ReviewPhotoFinishDto extends createZodDto(reviewPhotoFinishSchema) {}
class ReviewPhotoDto extends createZodDto(reviewPhotoSchema) {}
class AdminReviewListQueryDto extends createZodDto(adminReviewListQuerySchema) {}
class AdminReviewListDto extends createZodDto(adminReviewListSchema) {}
class AdminReviewDto extends createZodDto(adminReviewSchema) {}
class ReviewApproveDto extends createZodDto(reviewApproveSchema) {}
class ReviewRejectDto extends createZodDto(reviewRejectSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

/** Approved reviews for shoppers; cached by the storefront and refreshed on moderation. */
@ApiTags('Store')
@Controller('store')
export class StoreReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('products/:id/reviews')
  @Public()
  @ApiOperation({ summary: "A product's approved reviews, newest first, with the star summary" })
  @ApiOkResponse({ type: StoreReviewPageDto })
  forProduct(
    @Param('id', uuid) id: string,
    @Query() query: StoreReviewsQueryDto,
  ): Promise<StoreReviewPage> {
    return this.reviews.forProduct(id, query);
  }

  @Get('reviews/featured')
  @Public()
  @ApiOperation({
    summary: 'Recent approved photo reviews for the homepage; empty until there are enough',
  })
  @ApiOkResponse({ type: StoreFeaturedReviewsDto })
  featured(): Promise<StoreFeaturedReviews> {
    return this.reviews.featured();
  }
}

/** The signed-in customer's reviews of delivered items (docs/PLAN.md §3.4). */
@ApiTags('Me')
@Controller('me/reviews')
export class MyReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @CustomerAuth()
  @ApiOperation({ summary: 'Delivered items waiting for my review, and reviews I have written' })
  @ApiOkResponse({ type: MyReviewsDto })
  mine(@CurrentCustomer() me: CustomerPrincipal): Promise<MyReviews> {
    return this.reviews.mine(me.customerId);
  }

  @Post('uploads')
  @HttpCode(200)
  @CustomerAuth()
  @RateLimit({ name: 'me-review-upload', limit: 40, windowSeconds: 3600 })
  @ApiOperation({ summary: 'A short-lived URL to upload one review photo directly to storage' })
  @ApiOkResponse({ type: ReviewUploadTargetDto })
  createUpload(
    @CurrentCustomer() me: CustomerPrincipal,
    @Body() body: ReviewPhotoUploadRequestDto,
  ) {
    return this.reviews.createPhotoUpload(me.customerId, body);
  }

  @Post('photos')
  @HttpCode(200)
  @CustomerAuth()
  @RateLimit({ name: 'me-review-photo', limit: 40, windowSeconds: 3600 })
  @ApiOperation({
    summary: 'Check and re-encode an uploaded photo; it stays private until approved',
  })
  @ApiOkResponse({ type: ReviewPhotoDto })
  finishPhoto(
    @CurrentCustomer() me: CustomerPrincipal,
    @Body() body: ReviewPhotoFinishDto,
  ): Promise<ReviewPhoto> {
    return this.reviews.finishPhoto(me.customerId, body.uploadToken);
  }

  @Post()
  @CustomerAuth()
  @RateLimit({ name: 'me-review-create', limit: 20, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Review a delivered item; it is published once staff approve it' })
  @ApiOkResponse({ type: MyReviewsDto })
  create(
    @CurrentCustomer() me: CustomerPrincipal,
    @Body() body: MyReviewCreateDto,
    @Req() req: AppRequest,
  ): Promise<MyReviews> {
    return this.reviews.create(me.customerId, body, req);
  }
}

/** The moderation queue (docs/PLAN.md §5.6 "Marketing → Reviews"). */
@ApiTags('Admin reviews')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @AdminAuth(['review:moderate'])
  @ApiOperation({ summary: 'Reviews by status (waiting first, oldest first), with counts' })
  @ApiOkResponse({ type: AdminReviewListDto })
  list(@Query() query: AdminReviewListQueryDto): Promise<AdminReviewList> {
    return this.reviews.list(query);
  }

  @Get(':id')
  @AdminAuth(['review:moderate'])
  @ApiOperation({ summary: 'One review' })
  @ApiOkResponse({ type: AdminReviewDto })
  get(@Param('id', uuid) id: string): Promise<AdminReview> {
    return this.reviews.get(id);
  }

  @Get(':id/photos/:photoId')
  @AdminAuth(['review:moderate'])
  @Header('content-type', 'image/webp')
  @Header('cache-control', 'private, no-store')
  @ApiOperation({ summary: "A review photo, including ones that aren't public yet" })
  @ApiProduces('image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async photo(
    @Param('id', uuid) id: string,
    @Param('photoId', uuid) photoId: string,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.reviews.photo(id, photoId));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @AdminAuth(['review:moderate'])
  @ApiOperation({ summary: 'Publish a waiting review, with or without its photos' })
  @ApiOkResponse({ type: AdminReviewDto })
  approve(
    @Param('id', uuid) id: string,
    @Body() body: ReviewApproveDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminReview> {
    return this.reviews.approve(id, body, admin, req);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @AdminAuth(['review:moderate'])
  @ApiOperation({
    summary: 'Reject a waiting review or take a published one down; photos are deleted',
  })
  @ApiOkResponse({ type: AdminReviewDto })
  reject(
    @Param('id', uuid) id: string,
    @Body() body: ReviewRejectDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminReview> {
    return this.reviews.reject(id, body, admin, req);
  }
}

@Module({
  imports: [SettingsModule],
  controllers: [StoreReviewsController, MyReviewsController, AdminReviewsController],
  providers: [ReviewsService],
})
export class ReviewsModule {}
