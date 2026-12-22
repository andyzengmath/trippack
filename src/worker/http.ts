import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from './deps';

export type HttpStatus = 400 | 401 | 403 | 404 | 409;

export class HttpError extends Error {
  readonly status: HttpStatus;
  readonly code: string;
  readonly issues: unknown;

  constructor(status: HttpStatus, code: string, message: string, issues?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

export const badRequest = (message: string, issues?: unknown) => new HttpError(400, 'invalid', message, issues);
export const unauthorized = (message: string) => new HttpError(401, 'unauthorized', message);
export const forbidden = (message: string) => new HttpError(403, 'forbidden', message);
export const notFound = (message: string) => new HttpError(404, 'not_found', message);
export const conflict = (message: string) => new HttpError(409, 'conflict', message);

/** Parse and validate a JSON body; a custom (refine) message is surfaced as the error text. */
export async function parseBody<T extends z.ZodType>(c: Context<AppEnv>, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('请求内容不是有效的 JSON');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const custom = result.error.issues.find((i) => i.code === 'custom');
    throw badRequest(custom?.message ?? '填写的内容不对', result.error.issues);
  }
  return result.data;
}
