import { expect as baseExpect, type ExpectMatcherState } from '@playwright/test';

type Predicate<T> = (value: T) => boolean;

export type AsyncQueryKeys<T> = T extends object ? {
  [K in keyof T]: T[K] extends (...args: infer A) => Promise<infer R>
    ? A extends []
      ? R extends void
        ? never
        : R extends (...args: unknown[]) => unknown
          ? never
          : K
      : never
    : never;
}[keyof T] : never;

export type StateOf<T> = T extends object ? {
  [K in AsyncQueryKeys<T>]?: T[K] extends () => Promise<infer R>
    ? R | Predicate<R>
    : never;
} : never;

declare const receiverBrand: unique symbol;

interface StateReceiver {
  [receiverBrand]: unknown;
}

type QueryObject = Record<string, () => Promise<unknown>>;

function isPredicate(value: unknown): value is Predicate<unknown> {
  return typeof value === 'function';
}

function normalizeExpected(expected: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(expected)) {
    normalized[key] = isPredicate(value) ? value.toString() : value;
  }

  return normalized;
}

export const expect = baseExpect.extend({
  async toHaveState(
    this: ExpectMatcherState,
    received: StateReceiver,
    expected: Record<string, unknown>,
  ) {
    const queryObject = received as unknown as QueryObject;
    const timeout = typeof this.timeout === 'number' ? this.timeout : 5_000;

    try {
      await baseExpect.poll(async () => {
        const actualState: Record<string, unknown> = {};

        for (const [key, expectedValue] of Object.entries(expected)) {
          const query = queryObject[key];
          if (typeof query !== 'function') {
            throw new Error(`toHaveState: "${key}" is not a method on the received object`);
          }

          const actualValue = await query.call(received);
          actualState[key] = isPredicate(expectedValue)
            ? expectedValue(actualValue) ? expectedValue.toString() : actualValue
            : actualValue;
        }

        return actualState;
      }, { timeout }).toEqual(normalizeExpected(expected));

      return {
        pass: true,
        message: () => '',
      };
    } catch (error) {
      return {
        pass: false,
        message: () => error instanceof Error ? error.message : String(error),
      };
    }
  },
});

declare global {
  namespace PlaywrightTest {
    interface Matchers<R, T = unknown> {
      toHaveState(expected: StateOf<NonNullable<T>>): Promise<void>;
    }
  }
}
