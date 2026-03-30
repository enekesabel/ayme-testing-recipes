import { expect, type Locator, test } from '@playwright/test';

import { defineFlow } from '../flow';

// ── Entry UI type ──

interface TodoAppBase {
  newTodoInput: Locator;
  todoList: Locator;
}

// ── Flow definition ──

export const todoFlow = defineFlow<{ todoApp: TodoAppBase }>(test)(({ step }) => ({
  addTodo: step(
    { text: 'Buy milk' },
    async ({ ui, page }, { text }) => {
      await ui.todoApp.newTodoInput.fill(text);
      await ui.todoApp.newTodoInput.press('Enter');

      const items = ui.todoApp.todoList.getByRole('listitem');
      await expect(items).toHaveCount(1);

      return {
        ui: {
          todoApp: {
            ...ui.todoApp,
            items,
            todoCount: page.locator('.todo-count'),
          },
        },
      };
    },
    ({ step }) => ({
      toggleItem: step(async ({ ui }) => {
        const firstItem = ui.todoApp.items.first();
        const checkbox = firstItem.getByRole('checkbox');

        await checkbox.click();

        await expect(checkbox).toBeChecked();
        await expect(ui.todoApp.todoCount).toHaveText('0 items left');
      }),

      deleteItem: step(async ({ ui }) => {
        const firstItem = ui.todoApp.items.first();

        await firstItem.hover();
        await firstItem.locator('.destroy').click();

        await expect(ui.todoApp.items).toHaveCount(0);
      }),

      editItem: step({ newText: 'Buy almond milk' }, async ({ ui }, { newText }) => {
        const firstItem = ui.todoApp.items.first();

        await firstItem.locator('label').dblclick();
        const editInput = firstItem.locator('.edit');
        await editInput.fill(newText);
        await editInput.press('Enter');

        await expect(firstItem.locator('label')).toHaveText(newText);
      }),
    }),
  ),
}));

// ── Tests ──

test.describe('TodoMVC — flow spike', () => {
  let ui: { todoApp: TodoAppBase };

  test.beforeEach(async ({ page }) => {
    await page.goto('https://demo.playwright.dev/todomvc/#/');
    ui = {
      todoApp: {
        newTodoInput: page.locator('.new-todo'),
        todoList: page.locator('.todo-list'),
      },
    };
  });

  todoFlow.asTests(test, () => ui);

  test('builder: add todo with custom text and toggle', async ({ page }) => {
    await todoFlow({ page, ui })
      .addTodo({ text: 'Ship docs' })
      .toggleItem();
  });
});
