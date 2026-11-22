import { API_URL, BFF_KEY_ADMIN, TEST_ADMIN } from './env';

/**
 * Staff actions the storefront tests need (products, trust claims, announcement), done through the
 * admin API exactly as the admin app would. Email verification at sign-in is off for this run.
 */
export class StoreAdmin {
  private constructor(private readonly token: string) {}

  /** The session global setup opened for this run. */
  static async signIn(): Promise<StoreAdmin> {
    const token = process.env.E2E_ADMIN_TOKEN;
    if (!token) throw new Error('Global setup did not sign the test admin in');
    return new StoreAdmin(token);
  }

  /** Signs the test admin in, allowing a couple of tries while the API finishes starting. */
  static async createSessionToken(): Promise<string> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await StoreAdmin.login();
      } catch (error) {
        if (attempt >= 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
  }

  private static async login(): Promise<string> {
    const response = await fetch(`${API_URL}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-mm-bff-key': BFF_KEY_ADMIN },
      body: JSON.stringify({ email: TEST_ADMIN.email, password: TEST_ADMIN.password }),
    });
    if (!response.ok) throw new Error(`Admin sign-in failed: ${response.status}`);
    const body = (await response.json()) as { step: string; tokens: { accessToken: string } };
    if (body.step !== 'session') throw new Error('Expected email verification to be off for e2e');
    return body.tokens.accessToken;
  }

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-mm-bff-key': BFF_KEY_ADMIN,
        authorization: `Bearer ${this.token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`);
    }
    return (await response.json()) as T;
  }

  async categoryId(path: string): Promise<string> {
    const { data } = await this.call<{ data: Array<{ id: string; path: string }> }>(
      'GET',
      '/v1/admin/categories',
    );
    const found = data.find((category) => category.path === path);
    if (!found) throw new Error(`No category ${path}`);
    return found.id;
  }

  /** Creates and publishes a one-variant product; returns its storefront slug. */
  async publishProduct(product: {
    title: string;
    sku: string;
    categoryId: string;
    priceMinor: number;
    salePriceMinor?: number;
    stock: number;
    isPopular?: boolean;
    ageGroups?: string[];
  }): Promise<string> {
    const created = await this.call<{ id: string; version: number }>('POST', '/v1/admin/products', {
      title: product.title,
      primaryCategoryId: product.categoryId,
      isPopular: product.isPopular ?? false,
      ageGroups: product.ageGroups ?? [],
      variants: [
        {
          sku: product.sku,
          priceMinor: product.priceMinor,
          salePriceMinor: product.salePriceMinor ?? null,
          initialStock: product.stock,
        },
      ],
    });
    const published = await this.call<{ slug: string }>(
      'POST',
      `/v1/admin/products/${created.id}/publish`,
      { expectedVersion: created.version },
    );
    return published.slug;
  }
}
