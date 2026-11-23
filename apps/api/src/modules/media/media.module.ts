import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { LocalDiskStorage, LocalStorageController } from './local-storage';
import { S3Storage } from './s3-storage';
import { OBJECT_STORAGE, type ObjectStorage } from './storage';
import { SupabaseStorage } from './supabase-storage';

@Global()
@Module({
  controllers: [LocalStorageController],
  providers: [
    {
      provide: OBJECT_STORAGE,
      inject: [AppConfig],
      useFactory: (config: AppConfig): ObjectStorage => {
        const env = config.env;
        if (env.STORAGE_DRIVER === 's3') {
          return new S3Storage({
            endpoint: env.S3_ENDPOINT!,
            region: env.S3_REGION,
            accessKeyId: env.S3_ACCESS_KEY_ID!,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
            bucketPrefix: env.S3_BUCKET_PREFIX,
            publicBaseUrl: env.MEDIA_PUBLIC_BASE_URL,
          });
        }
        if (env.STORAGE_DRIVER === 'supabase') {
          return new SupabaseStorage(
            env.SUPABASE_URL!,
            env.SUPABASE_SERVICE_ROLE_KEY!,
            env.MEDIA_PUBLIC_BASE_URL,
          );
        }
        return new LocalDiskStorage(env.LOCAL_STORAGE_DIR, env.API_PUBLIC_URL, env.OTP_HMAC_SECRET);
      },
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class MediaModule {}
