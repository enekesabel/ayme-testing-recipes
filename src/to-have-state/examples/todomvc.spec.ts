import { expect as baseExpect, type Locator, type Page, test } from '@playwright/test';
import { extendExpect } from '../toHaveState';

const expect = extendExpect(baseExpect);

class TodoItem {
  private checkbox: Locator;
  private label: Locator;

  constructor(readonly root: Locator) {
    this.checkbox = root.getByRole('checkbox');
    this.label = root.locator('label');
  }

  async toggle() {
    await this.checkbox.click();
  }

  async text() {
    return this.label.innerText();
  }

  async isChecked() {
    return this.checkbox.isChecked();
  }
}

class TodoPage {
  private input: Locator;
  private itemsLocator: Locator;
  private itemsLeft: Locator;

  constructor(readonly page: Page) {
    this.input = page.locator('.new-todo');
    this.itemsLocator = page.locator('.todo-list').getByRole('listitem');
    this.itemsLeft = page.locator('.todo-count');
  }

  async open() {
    await this.page.goto('https://demo.playwright.dev/todomvc/#/');
  }

  item(index: number) {
    return new TodoItem(this.itemsLocator.nth(index));
  }

  async itemCount() {
    return this.itemsLocator.count();
  }

  async itemsLeftCount() {
    const text = await this.itemsLeft.innerText();
    return Number.parseInt(text, 10);
  }

  async addTodo(text: string) {
    await this.input.fill(text);
    await this.input.press('Enter');
  }
}

test('plain Playwright objects plus one matcher read like intent', async ({ page }) => {
  const todoPage = new TodoPage(page);

  await todoPage.open();
  await todoPage.addTodo('Buy milk');
  await todoPage.addTodo('Ship docs');

  await expect(todoPage).toHaveState(
    {
      itemCount: 2,
      itemsLeftCount: 2,
    },
    { timeout: 5_000, stableFor: 50 },
  );

  const first = todoPage.item(0);
  const second = todoPage.item(1);

  await expect(first).toHaveState({ text: 'Buy milk', isChecked: false });
  await expect(second).toHaveState({ text: 'Ship docs' });

  await first.toggle();

  await expect(first).toHaveState({ text: 'Buy milk', isChecked: true }, { stableFor: 50 });
  await expect(todoPage).toHaveState({ itemsLeftCount: 1 }, { stableFor: 50 });
});
