import { Global, Logger, Module } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';

export interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  /** Passed to the provider so a retried send can't produce two emails. */
  idempotencyKey?: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<{ providerId: string }>;
}

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

/** Thrown when retrying won't help (e.g. invalid recipient). */
export class PermanentEmailError extends Error {}

/** Resend over its HTTP API (no SDK needed in a serverless bundle). */
export class ResendEmailSender implements EmailSender {
  constructor(private readonly apiKey: string) {}

  async send(message: EmailMessage): Promise<{ providerId: string }> {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(5_000),
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        ...(message.idempotencyKey ? { 'idempotency-key': message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: message.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      const error = `Resend responded ${response.status}: ${detail.slice(0, 200)}`;
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        throw new PermanentEmailError(error);
      }
      throw new Error(error);
    }
    const body = (await response.json()) as { id?: string };
    return { providerId: body.id ?? 'unknown' };
  }
}

/** Local development: prints emails to the API log. Never used in staging or production. */
export class ConsoleEmailSender implements EmailSender {
  private readonly logger = new Logger('Email');

  async send(message: EmailMessage): Promise<{ providerId: string }> {
    this.logger.log(
      `\n— email to ${message.to} —\nSubject: ${message.subject}\n\n${message.text}\n`,
    );
    return { providerId: `console-${Date.now()}` };
  }
}

/** Tests: keeps sent messages in memory so a test can read the code it just "received". */
export class MemoryEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];
  failNext = false;

  async send(message: EmailMessage): Promise<{ providerId: string }> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Simulated provider outage');
    }
    this.sent.push(message);
    return { providerId: `memory-${this.sent.length}` };
  }

  last(to?: string): EmailMessage | undefined {
    const matching = to ? this.sent.filter((m) => m.to === to) : this.sent;
    return matching.at(-1);
  }
}

@Global()
@Module({
  providers: [
    {
      provide: EMAIL_SENDER,
      inject: [AppConfig],
      useFactory: (config: AppConfig): EmailSender => {
        if (config.env.RESEND_API_KEY) return new ResendEmailSender(config.env.RESEND_API_KEY);
        if (config.env.APP_ENV === 'test') return new MemoryEmailSender();
        // Staging without a Resend key writes emails to the function log instead of sending them.
        if (config.env.APP_ENV === 'local' || config.env.APP_ENV === 'staging') {
          return new ConsoleEmailSender();
        }
        throw new Error('RESEND_API_KEY is required in production');
      },
    },
  ],
  exports: [EMAIL_SENDER],
})
export class EmailModule {}
