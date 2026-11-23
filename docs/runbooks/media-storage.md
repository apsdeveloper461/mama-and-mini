# Product photo and import file storage

Product photos are uploaded by the admin's browser straight to storage, then checked and
re-encoded by the API (docs/PLAN.md §7.1, D14). Nothing in this flow passes the photo through a
Vercel Function body, so the ~4.5 MB request limit doesn't apply.

```
admin browser ──1. ask for an upload URL──▶ API ──signed URL──▶ Supabase Storage (media-originals, private)
admin browser ──2. PUT the original──────────────────────────▶ Supabase Storage
admin browser ──3. "add this photo" (upload token)──▶ API: download, check by decoding, auto-rotate,
                                                       strip EXIF/GPS, WebP at 320/640/960/1440
                                                     ──▶ Supabase Storage (media, public, immutable)
```

## Supabase setup (once per environment)

In the Supabase dashboard → Storage, create two buckets:

| Bucket            | Public | File size limit | Allowed MIME types                      |
| ----------------- | ------ | --------------- | --------------------------------------- |
| `media-originals` | No     | 10 MB           | `image/jpeg`, `image/png`, `image/webp` |
| `media`           | Yes    | 10 MB           | `image/webp`                            |
| `imports`         | No     | 10 MB           | `text/csv`                              |

Then set these API environment variables (Vercel → API project → Settings → Environment Variables,
per environment):

| Variable                    | Value                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `STORAGE_DRIVER`            | `supabase` (the default in staging and production)                                 |
| `SUPABASE_URL`              | `https://<project-ref>.supabase.co`                                                |
| `SUPABASE_SERVICE_ROLE_KEY` | The project's service-role key — API project only, never a `NEXT_PUBLIC_` variable |
| `MEDIA_PUBLIC_BASE_URL`     | Optional CDN in front of the `media` bucket                                        |

And in the admin project, `MEDIA_ORIGINS=https://<project-ref>.supabase.co` so its Content Security
Policy allows uploading to and showing images from storage.

## Neon Object Storage (or any S3-compatible storage)

The API can use any S3-compatible storage instead of Supabase (`STORAGE_DRIVER=s3`, chosen
automatically when `S3_ENDPOINT` is set). This is how to set it up on Neon, once per environment.
Use the `production` branch for main and a separate `dev` branch for dev, so their files never mix.

1. **Buckets.** In the Neon console, go to Object storage and then Create bucket:

   | Bucket            | Access level                                       |
   | ----------------- | -------------------------------------------------- |
   | `media`           | **Public read**: it can only be chosen at creation |
   | `media-originals` | Private                                            |
   | `imports`         | Private                                            |

   Neon has no per-bucket size or type limits; the API checks every file itself (size, by decoding).

2. **Credentials.** Go to Settings → Credentials (or Connect → Storage) and create a credential with
   `storage:read` and `storage:write` on that branch. The access key starts `nak_live_`, the secret
   `nsk_live_`. Copy them straight into Vercel; don't paste them anywhere else.

3. **Upload permission for browsers (CORS).** The admin uploads product photos and the storefront
   uploads review photos straight to storage, so `media-originals` needs a CORS rule for those
   sites. With the AWS CLI, using the credential from step 2:

   ```sh
   cat > cors.json <<'EOF'
   {
     "CORSRules": [
       {
         "AllowedOrigins": ["https://mamaandmini-admin.vercel.app", "https://mamaandmini-store.vercel.app"],
         "AllowedMethods": ["PUT"],
         "AllowedHeaders": ["content-type"],
         "MaxAgeSeconds": 3600
       }
     ]
   }
   EOF
   AWS_ACCESS_KEY_ID=nak_live_… AWS_SECRET_ACCESS_KEY=nsk_live_… \
     aws s3api put-bucket-cors --endpoint-url "$S3_ENDPOINT" --region "$S3_REGION" \
     --bucket media-originals --cors-configuration file://cors.json
   ```

   For dev, use the `-dev` site addresses. Add the real domains when the shop moves to them.

4. **API settings** (Vercel → `mama-and-mini-api` → Settings → Environment Variables):

   | Variable                | Value                                                                                         |
   | ----------------------- | --------------------------------------------------------------------------------------------- |
   | `S3_ENDPOINT`           | The branch's storage address, e.g. `https://<branch-id>.storage.c-<n>.<region>.aws.neon.tech` |
   | `S3_REGION`             | The project's region, e.g. `ap-southeast-1`                                                   |
   | `S3_ACCESS_KEY_ID`      | `nak_live_…`                                                                                  |
   | `S3_SECRET_ACCESS_KEY`  | `nsk_live_…` (API project only)                                                               |
   | `MEDIA_PUBLIC_BASE_URL` | Optional: a CDN in front of the `media` bucket                                                |

   Leave `S3_FORCE_PATH_STYLE` (default `true`; Neon needs it) and `S3_BUCKET_PREFIX` (default
   empty; for services like AWS where bucket names are shared worldwide) unset.

5. **Storefront and admin settings.** Their security policy must allow the storage address, or the
   browser blocks uploads and photos:
   - storefront project: `MEDIA_ORIGIN=<S3_ENDPOINT>` (read at build time, so redeploy after setting it);
   - admin project: `MEDIA_ORIGINS=<S3_ENDPOINT>`.

Photos are served straight from Neon unless `MEDIA_PUBLIC_BASE_URL` points at a CDN. On Neon's free
plan, data transfer (shared with the database) is 5 GB a month per project, and running out
suspends the project, database included. Check usage before launch.

To test the driver against a real server: set `S3_TEST_ENDPOINT`, `S3_TEST_ACCESS_KEY_ID` and
`S3_TEST_SECRET_ACCESS_KEY` and run `pnpm --filter @mm/api exec vitest run test/media`. The test
creates its own throwaway buckets, so point it at a test server (for example
`docker run -p 9000:7070 -e ROOT_ACCESS_KEY=… -e ROOT_SECRET_KEY=… versity/versitygw posix /tmp`),
not at production.

## Local development and tests

With `APP_ENV=local` or `test` the API keeps files on disk (`apps/api/.local-storage/`, gitignored)
and serves the public bucket itself at `/v1/local-storage/public/media/...`. Uploads go to a signed
`PUT /v1/local-storage/upload?token=...` on the API, mirroring Supabase. Both routes answer 404
unless the local driver is active. Set `MEDIA_ORIGINS=http://localhost:4000` in
`apps/admin/.env.local`.

## Notes

- Rendition names contain a hash of the original, so they are cached forever
  (`Cache-Control: immutable`); replacing a photo creates new names.
- Removing a photo deletes its renditions and original on a best-effort basis; a leftover file is
  harmless and can be cleaned up from the dashboard.
- Rejected files (not a JPEG/PNG/WebP, animated, damaged, smaller than 400 px) are deleted at once.
