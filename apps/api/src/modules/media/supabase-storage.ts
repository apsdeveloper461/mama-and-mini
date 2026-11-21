import {
  ObjectNotFoundError,
  ObjectTooLargeError,
  type ObjectStorage,
  type UploadTarget,
} from './storage';

/**
 * Supabase Storage over its HTTP API with the service-role key (server-side only). Bucket limits
 * (size, MIME types) are configured in Supabase too, as a second line of defence.
 */
export class SupabaseStorage implements ObjectStorage {
  private readonly api: string;

  constructor(
    private readonly projectUrl: string,
    private readonly serviceKey: string,
    private readonly publicBaseUrl?: string,
  ) {
    this.api = `${projectUrl.replace(/\/$/, '')}/storage/v1`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  private objectPath(bucket: string, key: string) {
    return `${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async createUploadTarget(
    bucket: string,
    key: string,
    contentType: string,
  ): Promise<UploadTarget> {
    const response = await fetch(`${this.api}/object/upload/sign/${this.objectPath(bucket, key)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(5_000),
      headers: this.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error(`Supabase upload URL failed: ${response.status}`);
    const { url } = (await response.json()) as { url: string };
    return {
      url: `${this.api}${url}`,
      method: 'PUT',
      headers: { 'content-type': contentType, 'x-upsert': 'false' },
    };
  }

  async download(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
    const response = await fetch(`${this.api}/object/${this.objectPath(bucket, key)}`, {
      signal: AbortSignal.timeout(15_000),
      headers: this.headers(),
    });
    if (response.status === 400 || response.status === 404) throw new ObjectNotFoundError(key);
    if (!response.ok) throw new Error(`Supabase download failed: ${response.status}`);
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > maxBytes) throw new ObjectTooLargeError(key);
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > maxBytes) throw new ObjectTooLargeError(key);
    return body;
  }

  async upload(
    bucket: string,
    key: string,
    body: Buffer,
    options: { contentType: string; cacheControl: string },
  ): Promise<void> {
    const response = await fetch(`${this.api}/object/${this.objectPath(bucket, key)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: this.headers({
        'content-type': options.contentType,
        'cache-control': options.cacheControl,
        'x-upsert': 'true',
      }),
      body: new Uint8Array(body),
    });
    if (!response.ok) throw new Error(`Supabase upload failed: ${response.status}`);
  }

  async remove(bucket: string, keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const response = await fetch(`${this.api}/object/${encodeURIComponent(bucket)}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10_000),
      headers: this.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ prefixes: keys }),
    });
    if (!response.ok) throw new Error(`Supabase delete failed: ${response.status}`);
  }

  publicUrl(bucket: string, key: string): string {
    const base = this.publicBaseUrl ?? `${this.api}/object/public`;
    return `${base}/${this.objectPath(bucket, key)}`;
  }
}
