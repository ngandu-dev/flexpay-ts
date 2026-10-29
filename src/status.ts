import { z } from "zod";

/** A provider result code. Unknown integer codes retain their value without an inferred state. */
export class Status {
  readonly value: number;

  constructor(value: number) {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError("Status must be a safe integer");
    }

    this.value = value;
    Object.freeze(this);
  }

  isSuccessful(): boolean {
    return this.value === 0;
  }

  isFailure(): boolean {
    return this.value === 1;
  }
}

export const StatusSchema = z
  .union([
    z.int(),
    z
      .string()
      .regex(/^(0|-?[1-9]\d*)$/)
      .transform(Number)
      .pipe(z.int()),
  ])
  .transform((value) => new Status(value));
