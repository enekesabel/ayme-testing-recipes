import { expect, type Locator, test } from '@playwright/test';

import { defineFlow, step } from '../flow';

// ── Types ──

interface TodoAppBase {
  newTodoInput: Locator;
  todoList: Locator;
}

interface TodoAppWithItems extends TodoAppBase {
  items: Locator;
  todoCount: Locator;
}

// ── Steps (standalone, reusable) ──
// Step templates carry the param type AND serve as fallback defaults.

const addTodo = step<{ todoApp: TodoAppBase }>('addTodo')(
  { text: 'Buy milk' }, // ← step template (fallback default)
  async ({ ui, page }, { text }) => {
    await ui.todoApp.newTodoInput.fill(text);
    await ui.todoApp.newTodoInput.press('Enter');

    const items = ui.todoApp.todoList.getByRole('listitem');
    await expect(items).toHaveCount(1);
    await expect(items.first().locator('label')).toHaveText(text);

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
);

const toggleItem = step<{ todoApp: TodoAppWithItems }>('toggleItem')(
  async ({ ui }) => {
    const firstItem = ui.todoApp.items.first();
    const checkbox = firstItem.getByRole('checkbox');

    await checkbox.click();

    await expect(checkbox).toBeChecked();
    await expect(ui.todoApp.todoCount).toHaveText('0 items left');
  },
);

const deleteItem = step<{ todoApp: TodoAppWithItems }>('deleteItem')(
  async ({ ui }) => {
    const firstItem = ui.todoApp.items.first();

    await firstItem.hover();
    await firstItem.locator('.destroy').click();

    await expect(ui.todoApp.items).toHaveCount(0);
  },
);

const editItem = step<{ todoApp: TodoAppWithItems }>('editItem')(
  { newText: 'Buy almond milk' }, // ← step template
  async ({ ui }, { newText }) => {
    const firstItem = ui.todoApp.items.first();

    await firstItem.locator('label').dblclick();
    const editInput = firstItem.locator('.edit');
    await editInput.fill(newText);
    await editInput.press('Enter');

    await expect(firstItem.locator('label')).toHaveText(newText);
  },
);

// ── Flow composition ──
// Composition defaults override the step templates for auto-generated tests.

const todoFlow = defineFlow<{ todoApp: TodoAppBase }>(test)(({ use }) => ({
  addTodo: use(addTodo, { text: 'Buy oat milk' }, ({ use }) => ({
    // ↑ composition overrides step template ('Buy milk' → 'Buy oat milk')
    toggleItem, // ← bare StepDef, no use() needed for leaf without params
    deleteItem, // ← same
    editItem: use(editItem, { newText: 'Buy soy milk' }),
    // ↑ use() needed here: provides composition defaults for params
  })),
}));

// ── Tests ──
// Defaults merge: step template < composition defaults < builder overrides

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

  // Auto-generated tests use composition defaults:
  // → addTodo fills 'Buy oat milk' (composition override)
  // → editItem fills 'Buy soy milk' (composition override)
  todoFlow.asTests(test, () => ui);

  // Builder: overrides composition defaults at runtime
  test('builder: add todo with runtime override and toggle', async ({ page }) => {
    await todoFlow({ page, ui })
      .addTodo({ text: 'Ship docs' }) // ← builder overrides 'Buy oat milk'
      .toggleItem();
  });

  test('builder: add and edit with runtime override', async ({ page }) => {
    await todoFlow({ page, ui })
      .addTodo({ text: 'Weekly groceries' }) // ← builder overrides 'Buy oat milk'
      .editItem({ newText: 'Monthly groceries' }); // ← builder overrides 'Buy soy milk'
  });

  // Builder: no override → uses merged defaults (template + composition)
  test('builder: add todo with composition defaults and delete', async ({ page }) => {
    await todoFlow({ page, ui })
      .addTodo() // ← no override → uses composition default 'Buy oat milk'
      .deleteItem();
  });
});
