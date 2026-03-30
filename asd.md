Your right i left some leftover code in there :D
Now what I'm wondering i if it would be possible to get rid of this awkward nesting while still preserving clear transitions, builder pattern and the gated capabilities 
Thought for a couple of seconds

Yes — I think you can reduce the awkward nesting without losing:

clear transitions
builder-style chaining
gated capabilities

The trick is to separate two things that are currently fused together:

declaring the transition graph
visually nesting the graph

Right now nesting is doing both jobs. That is why it gets awkward.

Better direction

Keep the transitions explicit, but make branching happen through returned branch nodes instead of nested callbacks.

So instead of:

step('open', ..., ({ step }) => ({
  selectBusiness: step(..., ({ step }) => ({
    addNewCompanyAndSave: step(...)
  }))
}))

move toward something like:

const flow = defineFlow<{ userList: UserList }>(test);

const openPartyModal = flow.step('openPartyModal', async ({ ui, page }) => {
  // ...
  return {
    ui: {
      ...ui,
      partyModal: makePartyModalBoundary(page),
    },
  };
});

const closeModal = openPartyModal.step('closeModal', async ({ ui }) => {
  await ui.partyModal.close();
});

const selectBusiness = openPartyModal.step('selectBusiness', async ({ ui }) => {
  return {
    ui: {
      ...ui,
      partyModal: await ui.partyModal.selectBusiness(),
    },
  };
});

const addNewCompanyAndSave = selectBusiness.step(
  'addNewCompanyAndSave',
  { companyName: 'Acme Inc.' },
  async ({ ui }, { companyName }) => {
    await ui.partyModal.businessForm.fillCompanyName(companyName);
    await ui.partyModal.submit();
  }
);

That gives you a graph, but written flat.

Why this works

Because the real structure is not “indentation.”
The real structure is:

this step can only be called after that step
this returned boundary exposes these next capabilities

That can be modeled by chaining off step handles, not by nesting closures.

So the parent-child relationship lives in the type system and runtime graph, not in the indentation.

This preserves gated capabilities

Because selectBusiness is created from openPartyModal, it only receives the state returned by openPartyModal.

And addNewCompanyAndSave is created from selectBusiness, so it only sees the richer business-specific boundary.

So you still get:

after openPartyModal → partyModal exists
after selectBusiness → businessForm exists
but addNewCompanyAndSave cannot exist off selectPerson

That is the important part, and it does not require nesting.

Two good syntax options
Option 1: flat graph builder

This is probably the cleanest.

const open = flow.step('openPartyModal', ...);
const close = open.step('closeModal', ...);

const selectBusiness = open.step('selectBusiness', ...);
const saveBusiness = selectBusiness.step('addNewCompanyAndSave', ...);

const selectPerson = open.step('selectPerson', ...);
const savePerson = selectPerson.step('fillEmailAndSave', ...);

Pros:

very readable
easy to diff
easy to reorder
no callback pyramid

Cons:

slightly less “tree-looking”
Option 2: chain builder

Even closer to your builder idea.

const open = flow
  .step('openPartyModal', ...)
  .step('selectBusiness', ...)
  .step('addNewCompanyAndSave', { companyName: 'Acme Inc.' }, ...);

const person = flow
  .from('openPartyModal')
  .step('selectPerson', ...)
  .step('fillEmailAndSave', { email: 'jane@doe.com' }, ...);

This is nice, but it introduces lookup/ref semantics like .from(...), which may get stringy unless you use handles instead.

So I’d prefer:

const open = flow.step('openPartyModal', ...);

const business = open.step('selectBusiness', ...);
business.step('addNewCompanyAndSave', ...);

const person = open.step('selectPerson', ...);
person.step('fillEmailAndSave', ...);

That’s probably the sweet spot.

Best mental model

Think of each step declaration returning a typed node handle.

That handle lets you:

define more child steps
register tests from all reachable leaves
invoke it builder-style at runtime

So your API becomes node-oriented, not callback-oriented.

You can still keep builder usage

The runtime usage can stay very similar:

await partyModalFlow({ page, ui })
  .openPartyModal()
  .selectBusiness()
  .addNewCompanyAndSave({ companyName: 'Builder Corp' });

That does not conflict with flat declaration at all.

So you can have:

flat declaration syntax
chainable execution syntax

That is actually a very nice combo.

Another nice refinement: .branch()

If you want the tree to remain explicit without nested callbacks, add .branch() as a visual grouping helper.

const open = flow.step('openPartyModal', ...);

open.branch('close', branch => {
  branch.step('closeModal', ...);
});

open.branch('business', branch => {
  const selectBusiness = branch.step('selectBusiness', ...);
  selectBusiness.step('addNewCompanyAndSave', ...);
});

open.branch('person', branch => {
  const selectPerson = branch.step('selectPerson', ...);
  selectPerson.step('fillEmailAndSave', ...);
});

This keeps the graph clear but avoids deep inline nesting.

I’d only add this if plain step handles are not enough visually.

My recommendation

I would try this shape next:

const flow = defineFlow<{ userList: UserList }>(test);

const openPartyModal = flow.step('openPartyModal', async ({ ui, page }) => {
  await ui.userList.addPartyButton.click();
  const modal = page.getByTestId('Components.PartyModal');
  await expect(modal).toBeVisible();

  return {
    ui: {
      ...ui,
      partyModal: makePartyModalBoundary(modal),
    },
  };
});

openPartyModal.step('closeModal', async ({ ui }) => {
  await ui.partyModal.close();
});

const selectTBD = openPartyModal.step('selectTBD', async ({ ui }) => ({
  ui: {
    ...ui,
    partyModal: await ui.partyModal.selectTBD(),
  },
}));

selectTBD.step('fillNameAndConfirm', { name: 'Undecided Corp' }, async ({ ui }, { name }) => {
  await ui.partyModal.tbdForm.fillReference(name);
  await ui.partyModal.tbdForm.confirm();
});

const selectBusiness = openPartyModal.step('selectBusiness', async ({ ui }) => ({
  ui: {
    ...ui,
    partyModal: await ui.partyModal.selectBusiness(),
  },
}));

selectBusiness.step('addNewCompanyAndSave', { companyName: 'Acme Inc.' }, async ({ ui }, { companyName }) => {
  await ui.partyModal.businessForm.fillCompanyName(companyName);
  await ui.partyModal.submit();
});

const selectPerson = openPartyModal.step('selectPerson', async ({ ui }) => ({
  ui: {
    ...ui,
    partyModal: await ui.partyModal.selectPerson(),
  },
}));

selectPerson.step('fillEmailAndSave', { email: 'jane@doe.com' }, async ({ ui }, { email }) => {
  await ui.partyModal.personForm.fillEmail(email);
  await ui.partyModal.submit();
});

That gets you:

no pyramid
explicit graph
typed parent-child transitions
same builder runtime
preserved gated capabilities
My verdict

Yes — I think you can get rid of most of the awkward nesting.

The best path is to make step declarations return typed node handles, and let child steps be attached to those handles in a flatter style.

So the nesting moves from:

“callbacks inside callbacks”

to:

“step graph built by chaining off returned nodes”

That should feel a lot cleaner while preserving the good parts.

Ok, so your recommended way would work outbof the box wdyt? Could the step function dynamically register branches?
Thought for a couple of seconds

Yes — if by “dynamically” you mean during flow definition time, not during test execution time.

That distinction matters a lot.

What works

This works out of the box conceptually:

defineFlow(...) creates a root builder
flow.step(...) returns a typed node handle
node.step(...) attaches child branches to that node
later asTests(...) walks the graph and registers one Playwright test per leaf

So yes, step() can dynamically add branches to the in-memory flow graph as you define it.

For example:

const open = flow.step('openPartyModal', ...);
const business = open.step('selectBusiness', ...);
business.step('addNewCompanyAndSave', ...);

Here, each step() call is dynamically growing the graph.

That part is totally fine.

What would not work

What would not work is:

run a Playwright test
inside that test, discover new branches
then try to register new Playwright tests from there

That is too late.

Playwright needs the tests to be declared when the spec file is loaded, before execution starts. So branch registration has to happen during module evaluation / flow definition, not inside a running leaf test.

So the rule is:

dynamic graph construction at declaration time: yes
dynamic test registration at execution time: no
So the architecture should be
Phase 1: declaration

When the spec module loads:

build the flow graph with step()
attach branches dynamically through returned node handles
Phase 2: materialization

When asTests(...) runs:

walk the current graph
register tests for all leaf paths
Phase 3: execution

Playwright executes those already-registered tests

That is the safe model.

Can step() itself register branches?

Yes, in two senses.

Sense 1: graph registration

Absolutely.

step() can:

create a node object
add it to the parent’s children
return a node handle that can receive more child steps

That’s the recommended design.

Sense 2: Playwright test registration

Only indirectly.

I would not make step() call test(...) immediately, because a node is often not a leaf yet. You do not yet know whether it is terminal.

Instead:

step() should register graph nodes
asTests() should register actual Playwright tests from leaf paths

That keeps things much cleaner.

Why asTests() is still useful

Even with flatter chaining, asTests() remains the right place to:

traverse root-to-leaf paths
derive test names
maybe derive tags/annotations later
register actual Playwright tests

So I’d keep step() focused on building the graph, not on talking directly to Playwright.

A minimal model

Something like:

type FlowNode<TCtx> = {
  name: string;
  run: (ctx: TCtx, args?: unknown) => Promise<TCtx | void>;
  children: FlowNode<any>[];
};

Then:

function step(parent, name, run) {
  const node = { name, run, children: [] };
  parent.children.push(node);
  return makeNodeHandle(node);
}

And then:

function asTests(root, test, getInitialUi) {
  for (const leafPath of collectLeafPaths(root)) {
    test(leafPath.name, async ({ page }) => {
      let ctx = { page, ui: getInitialUi() };
      for (const node of leafPath.nodes) {
        const next = await node.run(ctx);
        if (next) ctx = next;
      }
    });
  }
}

That is basically enough.

Could branches be conditionally attached?

Yes, at definition time.

For example, if your DSL wants:

if (featureFlags.partyKinds.includes('business')) {
  open.step('selectBusiness', ...);
}

that is fine, because the graph is still finalized before asTests() materializes tests.

What I would avoid is making branch existence depend on runtime browser state from an executing test.

My recommendation

Yes, this approach should work:

step() dynamically builds the flow graph
child steps are attached through returned node handles
asTests() materializes leaf paths into Playwright tests
do not try to register new tests from inside running tests

So the short answer is:

yes, step() can dynamically register branches into the flow graph; it just should not dynamically register Playwright tests during execution.

Ok i got my answer i think. I meant flow definition time.  
And wdyt how could this work with once we want to abstract some page objects? What i mean this is the afd new party flow. If we create an edit existing party flow it could share a lot of these locators/ui states
Thought for a couple of seconds

Yes — this is exactly where a boundary factory starts making sense.

I would not jump to a big exported page-object class yet. I’d extract only the shared capability boundary that both flows touch.

So in your case:

add new party flow
edit existing party flow

may both reuse the same boundary for:

party modal root
entity type selector
business/person/TBD subforms
submit/close behavior

while the flows themselves stay separate.

The pattern I’d use

Split things into two layers:

1) Boundary factory

Reusable, small, local to a capability boundary.

Example:

partyModalBoundary(modalRoot)
businessPartyFormBoundary(modalRoot)
personPartyFormBoundary(modalRoot)

This layer owns:

locators
local UI actions
local state/assertion helpers
2) Flow definition

Scenario-specific transitions.

Example:

addNewPartyFlow
editExistingPartyFlow

This layer owns:

how you get into the modal
what path you take through it
what you assert afterward

That keeps reuse where it belongs.

Concretely

You might extract this from your spike:

function partyModalBoundary(modal: Locator) {
  return {
    root: modal,
    backdrop: modal.locator('..'),
    entityType: (label: string) =>
      modal
        .getByTestId('Components.PartyModal.PartyEntityTypeSelector.entityType')
        .filter({ hasText: label })
        .first(),

    close: async () => {
      await modal.locator('..').press('Escape');
    },

    selectBusiness: async () => {
      await modal
        .getByTestId('Components.PartyModal.PartyEntityTypeSelector.entityType')
        .filter({ hasText: 'business' })
        .first()
        .click();

      return businessPartyFormBoundary(modal);
    },

    selectPerson: async () => {
      await modal
        .getByTestId('Components.PartyModal.PartyEntityTypeSelector.entityType')
        .filter({ hasText: 'person' })
        .first()
        .click();

      return personPartyFormBoundary(modal);
    },

    selectTBD: async () => {
      await modal
        .getByTestId('Components.PartyModal.PartyEntityTypeSelector.entityType')
        .filter({ hasText: "I don't know yet" })
        .first()
        .click();

      return tbdPartyFormBoundary(modal);
    },
  };
}

Then:

function businessPartyFormBoundary(modal: Locator) {
  return {
    root: modal,
    submitButton: modal.getByTestId('Components.PartyModal.submitButton'),
    entityNameInput: modal
      .getByTestId('Components.PartyModal.PartyModalBusinessForm.entityName')
      .locator('input, textarea')
      .first(),

    async fillCompanyName(name: string) {
      await this.entityNameInput.fill(name);
      await this.entityNameInput.blur();
    },

    async submit() {
      await this.submitButton.click();
    },
  };
}

That boundary can now be reused by:

add flow
edit flow
direct builder tests
maybe other suites later
Then your flows stay small
Add flow

Owns:

click “add party”
modal appears
choose type
fill new data
save
assert new row exists
Edit flow

Owns:

open existing row actions
click edit
modal appears
maybe skip type selection if already fixed
update fields
save
assert row updated

Both can reuse the same modal/form boundaries.

The key rule

Abstract boundaries, not journeys.

That is the safest rule here.

So do not extract:

addBusinessParty()
editBusinessParty()

into one shared monster object too early.

Extract:

partyModalBoundary
businessPartyFormBoundary

because those are genuine reusable capability surfaces.

Good extraction heuristic

Extract when at least one of these is true:

same locators appear in 2+ flows
same local UI mechanics appear in 2+ flows
the same capability boundary exists in multiple journeys
the boundary has a stable semantic meaning

Do not extract just because two flows are conceptually related.

Nice end state

You may end up with:

party-modal.boundaries.ts
  - partyModalBoundary
  - businessPartyFormBoundary
  - personPartyFormBoundary
  - tbdPartyFormBoundary

and then:

add-party.flow.ts
edit-party.flow.ts

That is a very healthy split.

One more refinement

Because your flows return typed UI/capability state, the shared boundaries should ideally return other boundaries too.

For example:

partyModalBoundary.selectBusiness() returns businessPartyFormBoundary
partyRowBoundary.openEdit() returns partyModalBoundary

That keeps the transition model intact even after extraction.

My recommendation

Yes — when you want to abstract some page objects, abstract the shared boundary factories that represent stable capability surfaces, and let multiple flows compose them.

So for your example:

share the party modal and subform boundaries
keep add/edit as separate flows

That gives you reuse without sliding back into a giant POM.

Ok, that soubds good. And local actions could only return local boundaries. I mean a close modal shouldn't return a bigger boundary than modal
Thought for a couple of seconds

Yes — I think that’s the right rule.

A local action should only return a local boundary.

So:

modal.close() should return at most:
nothing / void
a local “closed” modal result
maybe a generic transition result metadata object

But it should not return the parent page boundary automatically.

I agree with that constraint.

Why this is good

It keeps boundaries honest and prevents hidden jumps in scope.

If modal.close() returned the page, then the modal boundary would suddenly be speaking for a bigger context than it owns. That creates exactly the kind of implicit propagation you were trying to avoid earlier.

So the clean principle is:

actions are invoked on a boundary
their return type is limited to that boundary’s scope
moving back to a parent boundary should be an explicit operation, not an automatic side effect in the API
Good examples

Good:

const closedModal = await modal.close();

where closedModal is something like:

Closed<PartyModal>
void
LocalResult<PartyModal>

Also good:

await modal.close();
const page = current.parent();

or:

await modal.close();
const page = root.current();

The important thing is that re-entering the higher boundary is explicit.

Why this matters for chaining

If local actions only return local boundaries, then chaining stays semantically correct.

For example:

page.openModal() can return modal
modal.selectBusiness() can return businessForm
businessForm.submit() can return businessForm or a local submitted result

But not:

businessForm.submit() magically returns page

unless you explicitly define a higher-level page transition like:

page.addBusinessParty(...)

That’s the distinction.

Two kinds of transitions

I think this naturally leads to two categories:

1) Local boundary actions

Examples:

modal.close()
todoItem.toggle()
businessForm.fillName()

These return only local boundary results.

2) Higher-boundary semantic transitions

Examples:

page.addBusinessParty(...)
page.removeTodo(...)
page.completeTodo(...)

These can return the page-level boundary, because they are owned by the higher boundary.

That’s a very strong split.

For modal specifically

I’d probably say:

page.openPartyModal() → returns partyModal
partyModal.close() → returns void or Closed<PartyModal>
if you want the page-level continuation, that should come from the surrounding flow/runtime, not from the modal itself

So the flow runtime may know:

this modal was opened from page X
after closing it, the active boundary is page X again

But the modal action itself should not encode that by returning the page object.

That keeps the local boundary pure.

My recommended rule

A boundary action may only return values within its own semantic scope.
Returning a wider boundary is only allowed for transitions defined on that wider boundary.

That feels precise and consistent.

So yes: close modal should not return a bigger boundary than the modal.