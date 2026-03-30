/**
 * Type-level tests for defineFlow.
 *
 * Verifies:
 * 1. Steps receive { page, ui } context
 * 2. Step return values (`{ ui: ... }`) replace ui for children
 * 3. page is always available
 * 4. Accessing dropped context is rejected
 * 5. Sibling branches don't leak context
 * 6. Intermediate steps must return { ui: Record }, not void
 * 7. Terminal steps (no children) accept void returns
 * 8. Parameterized steps work correctly
 * 9. Callable flow: flow({ page, ui }) returns typed builder
 * 10. All steps are callable (function call required)
 * 11. Awaiting called nodes resolves with correct context
 * 12. Parameterized steps accept params in the call
 *
 * Run with: pnpm run typecheck:playwright
 */

import type { Locator, Page } from '@playwright/test';

import { test } from '@playwright/test';

import { defineFlow } from '../flow';

// =============================================================================
// POSITIVE TESTS — definition API
// =============================================================================

defineFlow<{ modal?: Locator }>(test)(({ step }) => ({
  rootTerminal: step(async ({ page }) => {
    await page.goto('/');
  }),

  stepWithModal: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      childUsesModal: step(async ({ ui }) => {
        await ui.modal.click();
      }),

      childUsesPageAndModal: step(async ({ page, ui }) => {
        await page.goto('/');
        await ui.modal.click();
      }),

      forwardsModalAndRef: step(
        async ({ ui }) => {
          return { ui: { modal: ui.modal, reference: ui.modal.getByTestId('ref') } };
        },
        ({ step }) => ({
          grandchild: step(async ({ ui }) => {
            await ui.modal.click();
            await ui.reference.fill('test');
          }),

          grandchildWithFixtures: step(async ({ page, ui }) => {
            await page.goto('/');
            await ui.modal.click();
            await ui.reference.fill('test');
          }),
        }),
      ),
    }),
  ),
}));

defineFlow<{ modal?: Locator }>(test)(({ step }) => ({
  returnsModal: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      returnsRefOnly: step(
        async ({ ui }) => {
          return { ui: { reference: ui.modal.getByTestId('ref') } };
        },
        ({ step }) => ({
          usesRef: step(async ({ ui }) => {
            await ui.reference.fill('test');
          }),

          usesPageAndRef: step(async ({ page, ui }) => {
            await page.goto('/');
            await ui.reference.fill('test');
          }),
        }),
      ),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  typedLocator: step(
    async ({ page }) => {
      return { ui: { submitButton: page.getByRole('button') } };
    },
    ({ step }) => ({
      usesInferred: step(async ({ ui }) => {
        const _check: Locator = ui.submitButton;
        void _check;
      }),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  withParams: step(
    { label: 'business' },
    async ({ page }, { label }) => {
      await page.getByText(label).click();
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      child: step(async ({ ui }) => {
        await ui.modal.click();
      }),
    }),
  ),
}));

defineFlow<{ modal: Locator }>(test)(({ step }) => ({
  withModal: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      paramTerminal: step(
        { name: 'Acme', count: 42 },
        async ({ ui }, { name, count }) => {
          await ui.modal.fill(name);
          const _num: number = count;
          void _num;
        },
      ),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  typedParams: step(
    { threshold: 100 },
    async ({ page }, { threshold }) => {
      const _check: number = threshold;
      void _check;
      return { ui: { result: page.getByTestId('result') } };
    },
    ({ step }) => ({
      child: step(async ({ ui }) => {
        await ui.result.click();
      }),
    }),
  ),
}));

// =============================================================================
// NEGATIVE TESTS — definition API
// =============================================================================

defineFlow<{}>(test)(({ step }) => ({
  badRoot: step(async ({ ui }) => {
    // @ts-expect-error — 'nonExistent' is not in ui
    void ui.nonExistent;
  }),

  stepWithModal: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      badChild: step(async ({ ui }) => {
        // @ts-expect-error — 'doesNotExist' was not returned by parent
        void ui.doesNotExist;
      }),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  returnsModal: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      dropsModal: step(
        async ({ ui }) => {
          return { ui: { reference: ui.modal.getByTestId('ref') } };
        },
        ({ step }) => ({
          triesDropped: step(async ({ ui }) => {
            // @ts-expect-error — modal was NOT forwarded, only reference returned
            void ui.modal;
          }),
        }),
      ),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  branchA: step(
    async ({ page }) => {
      return { ui: { modalA: page.getByTestId('a') } };
    },
    ({ step }) => ({
      leafInA: step(async ({ ui }) => {
        await ui.modalA.click();
      }),
    }),
  ),

  branchB: step(
    async ({ page }) => {
      return { ui: { modalB: page.getByTestId('b') } };
    },
    ({ step }) => ({
      triesA: step(async ({ ui }) => {
        // @ts-expect-error — modalA is from branch A, not available in branch B
        void ui.modalA;
      }),

      usesOwn: step(async ({ ui }) => {
        await ui.modalB.click();
      }),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  // @ts-expect-error — intermediate step must return { ui: ... }, not void
  voidIntermediate: step(
    async ({ page }) => {
      await page.goto('/');
    },
    ({ step }) => ({
      child: step(async ({ page }) => {
        await page.goto('/');
      }),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  wrongType: step(
    // @ts-expect-error — defaults provide string, callback declares number → conflict
    { label: 'hello' },
    async ({ page }, { label }: { label: number }) => {
      void label;
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      child: step(async ({ ui }) => {
        await ui.modal.click();
      }),
    }),
  ),
}));

defineFlow<{}>(test)(({ step }) => ({
  paramStep: step(
    { secret: 'hidden' },
    async ({ page }, { secret }) => {
      void secret;
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      triesParam: step(async ({ ui }) => {
        // @ts-expect-error — 'secret' is a param of the parent step, not in ui
        void ui.secret;
      }),
    }),
  ),
}));

// =============================================================================
// BUILDER TESTS — callable steps + awaitable nodes
// =============================================================================

const builderFlow = defineFlow<{}>(test)(({ step }) => ({
  root: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      direct: step(async ({ ui }) => {
        await ui.modal.click();
      }),

      branch: step(
        async ({ ui }) => {
          return { ui: { reference: ui.modal.getByTestId('ref') } };
        },
        ({ step }) => ({
          end: step(async ({ ui }) => {
            await ui.reference.fill('test');
          }),
        }),
      ),

      paramTerminal: step(
        { name: 'default' },
        async ({ ui }, { name }) => {
          await ui.modal.fill(name);
        },
      ),
    }),
  ),

  paramRoot: step(
    { label: 'business' },
    async ({ page }, { label }) => {
      await page.getByText(label).click();
      return { ui: { selected: page.getByTestId('selected') } };
    },
    ({ step }) => ({
      confirm: step(async ({ ui }) => {
        await ui.selected.click();
      }),
    }),
  ),
}));

// Positive: builder is created by calling the flow
async function _boundBuilder(page: Page) {
  const bound = builderFlow({ page, ui: {} });
  await bound.root().direct();
  await bound.root().branch().end();
}

// Positive: awaiting a called intermediate step returns its context
async function _awaitIntermediate(page: Page) {
  const result = await builderFlow({ page, ui: {} }).root();
  const _check: Locator = result.ui.modal;
  void _check;
}

// Positive: awaiting a nested intermediate returns its context
async function _awaitNestedIntermediate(page: Page) {
  const result = await builderFlow({ page, ui: {} }).root().branch();
  const _check: Locator = result.ui.reference;
  void _check;
}

// Positive: awaiting a terminal step returns parent's context
async function _awaitTerminal(page: Page) {
  const result = await builderFlow({ page, ui: {} }).root().direct();
  const _check: Locator = result.ui.modal;
  void _check;
}

// Positive: parameterized terminal is callable with params
async function _paramTerminal(page: Page) {
  await builderFlow({ page, ui: {} }).root().paramTerminal({ name: 'custom' });
  await builderFlow({ page, ui: {} }).root().paramTerminal();
}

// Positive: parameterized intermediate is callable, children still accessible
async function _paramIntermediate(page: Page) {
  await builderFlow({ page, ui: {} }).paramRoot({ label: 'person' }).confirm();
  await builderFlow({ page, ui: {} }).paramRoot().confirm();
}

// Negative: non-existent builder path
// @ts-expect-error — 'nonExistent' is not a child of root
const _bad1 = builderFlow({ page: {} as Page, ui: {} }).root().nonExistent;
void _bad1;

// Negative: non-existent root
// @ts-expect-error — 'ghost' is not a root node
const _bad2 = builderFlow({ page: {} as Page, ui: {} }).ghost;
void _bad2;

// =============================================================================
// asTests TESTS — factory type safety
// =============================================================================

const asTestsFlow = defineFlow<{ modal: Locator }>(test)(({ step }) => ({
  open: step(
    async ({ page }) => {
      return { ui: { modal: page.getByTestId('modal') } };
    },
    ({ step }) => ({
      close: step(async ({ ui }) => {
        await ui.modal.click();
      }),
    }),
  ),
}));

// Positive: factory returns correct UI type
asTestsFlow.asTests(test, () => ({ modal: {} as Locator }));

// Negative: factory returns wrong shape
// @ts-expect-error — factory must return { modal: Locator }, not {}
asTestsFlow.asTests(test, () => ({}));

// Negative: factory returns wrong property type
// @ts-expect-error — 'modal' should be Locator, not string
asTestsFlow.asTests(test, () => ({ modal: 'not a locator' }));

// Suppress unused-function warnings
void _boundBuilder;
void _awaitIntermediate;
void _awaitNestedIntermediate;
void _awaitTerminal;
void _paramTerminal;
void _paramIntermediate;
