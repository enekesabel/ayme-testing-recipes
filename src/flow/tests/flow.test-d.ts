/**
 * Type-level tests for the defineFlow API.
 *
 * Standalone steps: step<UI>(name)(fn) or step<UI>(name)(template, fn)
 * Flow composition: defineFlow<UI>(test)(({ use, step }) => tree)
 *
 * Run with: pnpm run typecheck
 */

import type { Locator, Page } from '@playwright/test';
import { test } from '@playwright/test';

import { defineFlow, step } from '../flow';

// =============================================================================
// POSITIVE TESTS — standalone step definition
// =============================================================================

// 1. Standalone step infers OutUI from return
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });
  void openModal;
}

// 2. Standalone step with params (template pattern)
{
  const fillForm = step<{ modal: Locator }>('fillForm')(
    { name: '' as string },
    async ({ ui }, { name }) => {
      await ui.modal.fill(name);
    },
  );
  void fillForm;
}

// 3. Standalone step — void return preserves parent UI
{
  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });
  void clickModal;
}

// =============================================================================
// POSITIVE TESTS — inline step composition
// =============================================================================

// 4. Inline step receives flow root UI
{
  defineFlow<{ modal: Locator }>(test)(({ step }) => ({
    click: step(async ({ ui }) => {
      await ui.modal.click();
    }),
  }));
}

// 5. Inline step with children — children receive parent's OutUI
{
  defineFlow<{}>(test)(({ step }) => ({
    openModal: step(
      async ({ page }) => {
        return { ui: { modal: page.getByTestId('modal') } };
      },
      ({ step }) => ({
        clickModal: step(async ({ ui }) => {
          await ui.modal.click();
        }),
      }),
    ),
  }));
}

// 6. Inline step with defaults
{
  defineFlow<{ modal: Locator }>(test)(({ step }) => ({
    fillName: step({ name: 'Acme' }, async ({ ui }, { name }) => {
      await ui.modal.fill(name);
    }),
  }));
}

// 7. Deep nesting with inline steps
{
  defineFlow<{}>(test)(({ step }) => ({
    openModal: step(
      async ({ page }) => {
        return { ui: { modal: page.getByTestId('modal') } };
      },
      ({ step }) => ({
        selectBusiness: step(
          async ({ ui }) => {
            return { ui: { form: ui.modal.getByTestId('form') } };
          },
          ({ step }) => ({
            save: step({ name: 'Acme' }, async ({ ui }, { name }) => {
              await ui.form.fill(name);
            }),
          }),
        ),
      }),
    ),
  }));
}

// =============================================================================
// POSITIVE TESTS — use() with standalone steps
// =============================================================================

// 8. use() leaf step (no params)
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      clickModal: use(clickModal),
    })),
  }));
}

// 9. use() parameterized step with defaults
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const fillForm = step<{ modal: Locator }>('fillForm')(
    { name: '' as string },
    async ({ ui }, { name }) => {
      await ui.modal.fill(name);
    },
  );

  defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      fillForm: use(fillForm, { name: 'Acme' }),
    })),
  }));
}

// 10. Mixing use() and inline step()
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  defineFlow<{}>(test)(({ use, step }) => ({
    openModal: use(openModal, ({ step }) => ({
      inlineClick: step(async ({ ui }) => {
        await ui.modal.click();
      }),
    })),
  }));
}

// 11. Step reuse at multiple tree positions
{
  const toggle = step<{ items: Locator }>('toggle')(async ({ ui }) => {
    await ui.items.first().click();
  });

  const edit = step<{ items: Locator }>('edit')(async ({ ui }) => {
    return { ui: { items: ui.items, editInput: ui.items.first().locator('.edit') } };
  });

  defineFlow<{ items: Locator }>(test)(({ use }) => ({
    toggle: use(toggle),
    edit: use(edit, ({ use }) => ({
      toggleAfterEdit: use(toggle),
    })),
  }));
}

// =============================================================================
// POSITIVE TESTS — builder type inference
// =============================================================================

// 12. Builder chain
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  const flow = defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      clickModal: use(clickModal),
    })),
  }));

  async function _builder(page: Page) {
    await flow({ page, ui: {} }).openModal().clickModal();
  }
  void _builder;
}

// 13. Await intermediate step
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  const flow = defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      clickModal: use(clickModal),
    })),
  }));

  async function _awaitIntermediate(page: Page) {
    const result = await flow({ page, ui: {} }).openModal();
    const _check: Locator = result.ui.modal;
    void _check;
  }
  void _awaitIntermediate;
}

// 14. Parameterized step with optional override
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const fillForm = step<{ modal: Locator }>('fillForm')(
    { name: '' as string },
    async ({ ui }, { name }) => {
      await ui.modal.fill(name);
    },
  );

  const flow = defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      fillForm: use(fillForm, { name: 'Default' }),
    })),
  }));

  async function _withOverride(page: Page) {
    await flow({ page, ui: {} }).openModal().fillForm({ name: 'Custom' });
  }
  async function _withDefaults(page: Page) {
    await flow({ page, ui: {} }).openModal().fillForm();
  }
  void _withOverride;
  void _withDefaults;
}

// 15. Deep builder chain (3 levels)
{
  const open = step<{}>('open')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const selectBusiness = step<{ modal: Locator }>('selectBusiness')(async ({ ui }) => {
    return { ui: { form: ui.modal.getByTestId('form') } };
  });

  const save = step<{ form: Locator }>('save')(
    { name: '' as string },
    async ({ ui }, { name }) => {
      await ui.form.fill(name);
    },
  );

  const flow = defineFlow<{}>(test)(({ use }) => ({
    open: use(open, ({ use }) => ({
      selectBusiness: use(selectBusiness, ({ use }) => ({
        save: use(save, { name: 'Acme' }),
      })),
    })),
  }));

  async function _deepChain(page: Page) {
    await flow({ page, ui: {} }).open().selectBusiness().save({ name: 'Corp' });
  }
  async function _awaitMiddle(page: Page) {
    const result = await flow({ page, ui: {} }).open().selectBusiness();
    const _check: Locator = result.ui.form;
    void _check;
  }
  void _deepChain;
  void _awaitMiddle;
}

// 16. Builder via inline composition
{
  const flow = defineFlow<{}>(test)(({ step }) => ({
    openModal: step(
      async ({ page }) => {
        return { ui: { modal: page.getByTestId('modal') } };
      },
      ({ step }) => ({
        clickModal: step(async ({ ui }) => {
          await ui.modal.click();
        }),
      }),
    ),
  }));

  async function _inlineBuilder(page: Page) {
    await flow({ page, ui: {} }).openModal().clickModal();
  }
  void _inlineBuilder;
}

// =============================================================================
// NEGATIVE TESTS
// =============================================================================

// 17. Non-existent root step rejected
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const flow = defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal),
  }));

  // @ts-expect-error — 'ghost' is not a root step
  const _bad = flow({ page: {} as Page, ui: {} }).ghost;
  void _bad;
}

// 18. Non-existent child step rejected
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  const flow = defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      clickModal: use(clickModal),
    })),
  }));

  // @ts-expect-error — 'nonExistent' is not a child of openModal
  const _bad = flow({ page: {} as Page, ui: {} }).openModal().nonExistent;
  void _bad;
}

// =============================================================================
// asTests TESTS
// =============================================================================

// 19. asTests factory type safety
{
  const openModal = step<{ modal: Locator }>('openModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  const flow = defineFlow<{ modal: Locator }>(test)(({ use }) => ({
    openModal: use(openModal),
  }));

  flow.asTests(test, () => ({ modal: {} as Locator }));

  // @ts-expect-error — factory must return { modal: Locator }, not {}
  flow.asTests(test, () => ({}));

  // @ts-expect-error — 'modal' should be Locator, not string
  flow.asTests(test, () => ({ modal: 'not a locator' }));
}

// =============================================================================
// InUI VALIDATION TESTS — use() rejects steps with incompatible UI context
// =============================================================================

// 20. Step requiring richer UI than parent provides is rejected
{
  const needsItems = step<{ items: Locator }>('needsItems')(async ({ ui }) => {
    await ui.items.first().click();
  });

  defineFlow<{}>(test)(({ use }) => ({
    // @ts-expect-error — root provides {}, but needsItems requires { items: Locator }
    needsItems: use(needsItems),
  }));
}

// 21. Step fits parent context — accepted
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const clickModal = step<{ modal: Locator }>('clickModal')(async ({ ui }) => {
    await ui.modal.click();
  });

  // valid: openModal returns { modal: Locator }, clickModal needs { modal: Locator }
  defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      clickModal: use(clickModal),
    })),
  }));
}

// 22. Child step rejected when parent's output doesn't satisfy its InUI
{
  const openModal = step<{}>('openModal')(async ({ page }) => {
    return { ui: { modal: page.getByTestId('modal') } };
  });

  const needsForm = step<{ form: Locator }>('needsForm')(async ({ ui }) => {
    await ui.form.fill('test');
  });

  defineFlow<{}>(test)(({ use }) => ({
    openModal: use(openModal, ({ use }) => ({
      // @ts-expect-error — openModal returns { modal: Locator }, but needsForm requires { form: Locator }
      needsForm: use(needsForm),
    })),
  }));
}
