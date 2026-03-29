import { expect as baseExpect } from '@playwright/test';
import { extendExpect } from '../toHaveState';

const expect = extendExpect(baseExpect);

class TodoItem {
  async toggle(): Promise<void> {}

  async text() {
    return 'Buy milk';
  }

  async isChecked() {
    return false;
  }
}

class TodoPage {
  async itemCount() {
    return 2;
  }

  async item(index: number) {
    return new TodoItem();
  }

  async open(): Promise<void> {}

  async addTodo(text: string) {
    return text;
  }
}

const plainQueries = {
  async isReady() {
    return true;
  },
  async itemCount() {
    return 2;
  },
};

async function validCases() {
  const item = new TodoItem();
  const page = new TodoPage();

  await expect(item).toHaveState({ text: 'Buy milk' });
  await expect(item).toHaveState({ text: 'Buy milk' }, { timeout: 1_000 });
  await expect(item).toHaveState({ text: 'Buy milk' }, { stableFor: 250 });
  await expect(item).toHaveState({ isChecked: (value: boolean) => value === false });
  await expect(page).toHaveState({ itemCount: (value: number) => value > 0 });
  await expect(page).toHaveState({ itemCount: 2 }, { timeout: 1_000, stableFor: 250 });
  await expect(plainQueries).toHaveState({ isReady: true, itemCount: 2 });
}

async function invalidCases() {
  const item = new TodoItem();
  const page = new TodoPage();

  // @ts-expect-error unknown key
  await expect(item).toHaveState({ missing: true });

  // @ts-expect-error methods returning void are not state queries
  await expect(item).toHaveState({ toggle: true });

  // @ts-expect-error wrong value type
  await expect(item).toHaveState({ text: 123 });

  // @ts-expect-error wrong predicate parameter type
  await expect(item).toHaveState({ isChecked: (value: string) => value.length > 0 });

  // @ts-expect-error wrong timeout option type
  await expect(item).toHaveState({ text: 'Buy milk' }, { timeout: '1000' });

  // @ts-expect-error wrong stableFor option type
  await expect(item).toHaveState({ text: 'Buy milk' }, { stableFor: '250' });

  // @ts-expect-error methods with params are not state queries
  await expect(page).toHaveState({ item: new TodoItem() });

  // @ts-expect-error methods returning void are not state queries
  await expect(page).toHaveState({ open: true });

  // @ts-expect-error methods with params are not state queries
  await expect(page).toHaveState({ addTodo: 'Buy milk' });
}

void validCases;
void invalidCases;
