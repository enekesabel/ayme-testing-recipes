import { expect as baseExpect, test } from '@playwright/test';
import { extendExpect } from '../toHaveState';

const expect = extendExpect(baseExpect);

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

  test('allows per-call timeout overrides', async () => {
    let ready = false;

    const subject = {
      async isReady() {
        return ready;
      },
    };

    const strictExpect = expect.configure({ timeout: 10 });
    const assertion = strictExpect(subject).toHaveState(
      { isReady: true },
      { timeout: 200 },
    );

    await new Promise(resolve => setTimeout(resolve, 50));
    ready = true;

    await assertion;
  });

  test('supports stableFor when a matching state flickers', async () => {
    let status = 'loading';

    const subject = {
      async currentStatus() {
        return status;
      },
    };

    const startedAt = Date.now();
    const assertion = expect(subject).toHaveState(
      { currentStatus: 'ready' },
      { timeout: 350, stableFor: 100 },
    );

    setTimeout(() => {
      status = 'ready';
    }, 10);

    setTimeout(() => {
      status = 'loading';
    }, 50);

    setTimeout(() => {
      status = 'ready';
    }, 90);

    await assertion;

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(170);
  });

  test('fails with a stability-specific message when the state never settles', async () => {
    let status = 'loading';

    const subject = {
      async currentStatus() {
        return status;
      },
    };

    setTimeout(() => {
      status = 'ready';
    }, 10);

    setTimeout(() => {
      status = 'loading';
    }, 60);

    setTimeout(() => {
      status = 'ready';
    }, 110);

    await expect(async () => {
      await expect(subject).toHaveState(
        { currentStatus: 'ready' },
        { timeout: 220, stableFor: 120 },
      );
    }).rejects.toThrow(/did not remain stable for 120ms within 220ms/);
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
