import { test } from '@playwright/test';
import { expect } from '../toHaveState';

test.describe('toHaveState', () => {
  test('waits for a single async query to match', async () => {
    let ready = false;

    const subject = {
      async isReady() {
        return ready;
      },
    };

    const assertion = expect(subject).toHaveState({ isReady: true });

    await new Promise(resolve => setTimeout(resolve, 50));
    ready = true;

    await assertion;
  });

  test('supports multiple queries and predicates', async () => {
    let count = 0;
    let status = 'loading';

    const subject = {
      async itemCount() {
        return count;
      },
      async currentStatus() {
        return status;
      },
    };

    const assertion = expect(subject).toHaveState({
      itemCount: (value: number) => value >= 3,
      currentStatus: 'ready',
    });

    await new Promise(resolve => setTimeout(resolve, 30));
    count = 1;
    await new Promise(resolve => setTimeout(resolve, 30));
    count = 3;
    status = 'ready';

    await assertion;
  });

  test('surfaces mismatch details on timeout', async () => {
    const fastExpect = expect.configure({ timeout: 150 });
    const subject = {
      async label() {
        return 'Buy milk';
      },
    };

    await test.step('assert the failure shape', async () => {
      await expect(async () => {
        await fastExpect(subject).toHaveState({ label: 'Ship docs' });
      }).rejects.toThrow(/Buy milk/);
    });
  });

  test('fails clearly when the key is not a method', async () => {
    const fastExpect = expect.configure({ timeout: 150 });
    const subject = {
      value: 'not-a-query',
    };

    await expect(async () => {
      await fastExpect(subject as unknown as { value(): Promise<string> }).toHaveState({
        value: 'anything',
      });
    }).rejects.toThrow(/"value" is not a method/);
  });
});
