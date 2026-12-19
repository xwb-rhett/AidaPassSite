export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function assert(valid: unknown, message: string): asserts valid {
  if (!valid) throw new HttpError(400, message);
}
