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
