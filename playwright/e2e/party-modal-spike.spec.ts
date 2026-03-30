import type { Locator } from '@playwright/test';

import { expect, test } from '../fixtures';
import { defineFlow } from '../lib/flow';

/**
 * Spike: State-transition branching test for PartyModal
 *
 * Uses defineFlow() to express the party modal as a branching graph.
 * All nodes use step() — terminal steps have no children callback.
 * Names are derived from return object keys.
 *
 * The flow is callable: flow({ page, ui }) returns a builder
 * where every step is a callable function.
 *
 * `defineFlow<UI>` — UI is the entry context shape.
 * Steps receive `{ page, ui }`, return `{ ui: NewShape }`.
 */

interface UserList {
  root: Locator;
  addPartyButton: Locator;
  partyRow: (name: string) => Locator;
}


class PartyModalBusiness {
  constructor(private readonly modal: PartyModal) {}

  async select() {
    await this.modal.selectType('business');
  }
}


class PartyModalPerson {
  constructor(private readonly modal: PartyModal) {}

  async select() {
    await this.modal.selectType('person');
  }
}

class PartyModalTBD {
  constructor(private readonly modal: PartyModal) {}

  async select() {
    await this.modal.selectType('tbd');
  }
}

class PartyModal {

  selectType(type: 'business' | 'person' | 'tbd') {
    switch (type) {
      case 'business':
        return new PartyModalBusiness(this);
      case 'person':
        return new PartyModalPerson(this);
      case 'tbd':
        return new PartyModalTBD(this);
    }
  }
}

export const partyModalFlow = defineFlow<{ userList: UserList }>(test)(({ step }) => ({
  openPartyModal: step(
    async ({ ui, page }) => {
      await ui.userList.addPartyButton.click();

      const modal = page.getByTestId('Components.PartyModal');
      await expect(modal).toBeVisible();

      return {
        ui: {
          ...ui,
          partyModal: {
            root: modal,
            backdrop: modal.locator('..'),
            entityType: (label: string) =>
              modal
                .getByTestId('Components.PartyModal.PartyEntityTypeSelector.entityType')
                .filter({ hasText: label })
                .first(),
          },
        },
      };
    },
    ({ step }) => ({
      closeModal: step(async ({ ui }) => {
        await ui.partyModal.backdrop.press('Escape');
        await expect(ui.partyModal.root).not.toBeVisible();
      }),

      selectTBD: step(
        async ({ ui }) => {
          await ui.partyModal.entityType("I don't know yet").click();
          const modalRoot = ui.partyModal.root;
          return {
            ui: {
              ...ui,
              partyModal: {
                root: modalRoot,
                tbdForm: {
                  reference: modalRoot.getByTestId('Components.PartyModal.PartyModalBusinessForm.reference'),
                  confirmButton: modalRoot.getByTestId(
                    'Components.PartyModal.PartyEntityTypeSelector.confirmTbdButton',
                  ),
                },
              },
            },
          };
        },
        ({ step }) => ({
          fillNameAndConfirm: step({ name: 'Undecided Corp' }, async ({ ui }, { name }) => {
            await ui.partyModal.tbdForm.reference.fill(name);
            await ui.partyModal.tbdForm.confirmButton.click();

            await expect.poll(() => ui.userList.partyRow(name).isVisible()).toBe(true);
          }),
        }),
      ),

      selectBusiness: step(
        async ({ ui }) => {
          await ui.partyModal.entityType('business').click();
          const modal = ui.partyModal.root;
          return {
            ui: {
              ...ui,
              partyModal: {
                root: modal,
                submitButton: modal.getByTestId('Components.PartyModal.submitButton'),
                businessForm: {
                  entityNameInput: modal
                    .getByTestId('Components.PartyModal.PartyModalBusinessForm.entityName')
                    .locator('input, textarea')
                    .first(),
                },
              },
            },
          };
        },
        ({ step }) => ({
          addNewCompanyAndSave: step({ companyName: 'Acme Inc.' }, async ({ ui, page }, { companyName }) => {
            await ui.partyModal.businessForm.entityNameInput.fill(companyName);
            await page.waitForTimeout(1000);
            await ui.partyModal.businessForm.entityNameInput.blur();
            await ui.partyModal.submitButton.click();

            await expect.poll(() => ui.userList.partyRow(companyName).isVisible()).toBe(true);
          }),
        }),
      ),

      selectPerson: step(
        async ({ ui }) => {
          await ui.partyModal.entityType('person').click();
          const modal = ui.partyModal.root;
          return {
            ui: {
              ...ui,
              partyModal: {
                root: modal,
                submitButton: modal.getByTestId('Components.PartyModal.submitButton'),
                personForm: {
                  emailInput: modal
                    .getByTestId('Components.PartyModal.PartyModalSignatoryForm.email')
                    .locator('input, textarea')
                    .first(),
                },
              },
            },
          };
        },
        ({ step }) => ({
          fillEmailAndSave: step({ email: 'jane@doe.com' }, async ({ ui, page }, { email }) => {
            await ui.partyModal.personForm.emailInput.fill(email);
            await page.waitForTimeout(1000);
            await ui.partyModal.personForm.emailInput.blur();
            await ui.partyModal.submitButton.click();

            await expect.poll(() => ui.userList.partyRow(email).isVisible()).toBe(true);
          }),
        }),
      ),
    }),
  ),
}));

// ── Test using the flow ──

test.describe('Party Modal — branching spike', () => {
  let ui: { userList: UserList };

  test.beforeEach(async ({ page, login, createDocumentFromScratch }) => {
    await login();
    const documentsShow = await createDocumentFromScratch('Party Spike Document');
    await documentsShow.openSidebarTab('parties');

    const root = page.getByTestId('Components.UserList');
    ui = {
      userList: {
        root,
        addPartyButton: root.getByTestId('Components.UserList.AddPartyButton'),
        partyRow: (name: string) =>
          root.getByTestId('Components.UserList.PartyRow').filter({ hasText: name }),
      },
    };
  });

  // Register all leaf paths as individual tests
  partyModalFlow.asTests(test, () => ui);

  // Custom builder test alongside
  test('builder: create a business party with custom name', async ({ page }) => {
    const result = await partyModalFlow({ page, ui })
      .openPartyModal()
      .selectBusiness()
      .addNewCompanyAndSave({ companyName: 'Builder Corp' });


    const row = result.ui.userList.partyRow('Builder Corp');
    await expect(row).toBeVisible();
  });
});
