import type { Page, TestType } from '@playwright/test';

// ── Tree structure (runtime) ──

interface FlowNode {
  name: string;
  fn: (...args: any[]) => Promise<any>;
  defaults?: Record<string, any>;
  children: FlowNode[];
}

type StepEntry = {
  name: string;
  fn: (...args: any[]) => Promise<any>;
  defaults?: Record<string, any>;
};

// ── Descriptor types (compile-time, phantom properties for inference) ──

export interface StepDescriptor<R = unknown, Children = unknown, P = void> {
  readonly __nodeType: 'step';
  /** @internal */ readonly __R?: R;
  /** @internal */ readonly __C?: Children;
  /** @internal */ readonly __P?: P;
}

export type AnyDescriptor = StepDescriptor<any, any, any>;

// ── Context shape ──

type FlowCtx<UI> = { page: Page; ui: UI };

// ── Bound builder types (callable steps) ──

/**
 * A step function returned by dot-access on a node.
 * Calling it (with optional params) returns a CalledNode.
 */
type StepCallable<R, Children, P, ParentUI> = (
  ...args: [P] extends [void] ? [] : [Partial<P>] | []
) => CalledNode<R, Children, ParentUI>;

/**
 * The result of calling a step. It's PromiseLike (awaiting executes
 * the path up to this point) and has children accessible via dot.
 */
type CalledNode<R, Children, ParentUI> = PromiseLike<
  FlowCtx<[R] extends [{ ui: infer U }] ? U : ParentUI>
> &
  ([Children] extends [Record<string, AnyDescriptor>]
    ? {
        [K in keyof Children]: BoundBuilderCallable<
          Children[K],
          [R] extends [{ ui: infer U }] ? U : ParentUI
        >;
      }
    : unknown);

type BoundBuilderCallable<D, ParentUI = unknown> =
  D extends StepDescriptor<infer R, infer Children, infer P>
    ? StepCallable<R, Children, P, ParentUI>
    : never;

export type BoundFlow<
  UI,
  T extends Record<string, AnyDescriptor>,
> = {
  [K in keyof T]: BoundBuilderCallable<T[K], UI>;
};

// ── Definition API (compile-time) ──

export interface FlowChildAPI<BaseUI, CurrentUI> {
  /** Intermediate step with children. Must return `{ ui: ... }`. */
  step<
    NewUI extends Record<string, any>,
    C extends Record<string, AnyDescriptor>,
  >(
    fn: (ctx: FlowCtx<CurrentUI>) => Promise<{ ui: NewUI }>,
    children: (api: FlowChildAPI<BaseUI, NewUI>) => C,
  ): StepDescriptor<{ ui: NewUI }, C>;

  /** Intermediate step with default parameters and children. */
  step<
    NewUI extends Record<string, any>,
    P extends Record<string, any>,
    C extends Record<string, AnyDescriptor>,
  >(
    defaults: P,
    fn: (ctx: FlowCtx<CurrentUI>, params: P) => Promise<{ ui: NewUI }>,
    children: (api: FlowChildAPI<BaseUI, NewUI>) => C,
  ): StepDescriptor<{ ui: NewUI }, C, P>;

  /** Terminal step (no children). */
  step(fn: (ctx: FlowCtx<CurrentUI>) => Promise<void>): StepDescriptor<void, void>;

  /** Terminal step with default parameters. */
  step<P extends Record<string, any>>(
    defaults: P,
    fn: (ctx: FlowCtx<CurrentUI>, params: P) => Promise<void>,
  ): StepDescriptor<void, void, P>;
}

// ── Public return type ──

export type Flow<
  UI extends Record<string, any>,
  T extends Record<string, AnyDescriptor>,
> = ((context: FlowCtx<UI>) => BoundFlow<UI, T>) & {
  asTests(testFn: TestType<any, any>, factory: () => UI): void;
};

// ── Tree collection ──

function assignNamesFromKeys(
  target: FlowNode[],
  startIndex: number,
  result: Record<string, any>,
) {
  const keys = Object.keys(result);
  for (let i = 0; i < keys.length && startIndex + i < target.length; i++) {
    target[startIndex + i].name = keys[i];
  }
}

function collectTree(
  builder: (api: FlowChildAPI<any, any>) => Record<string, any>,
) {
  const roots: FlowNode[] = [];

  function createChildAPI(target: FlowNode[]): FlowChildAPI<any, any> {
    return {
      step(fnOrDefaults: any, childrenOrFn?: any, maybeChildren?: any): any {
        let fn: any, defaults: any, children: any;

        if (typeof fnOrDefaults === 'function') {
          fn = fnOrDefaults;
          if (typeof childrenOrFn === 'function') {
            children = childrenOrFn;
          }
        } else {
          defaults = fnOrDefaults;
          fn = childrenOrFn;
          if (typeof maybeChildren === 'function') {
            children = maybeChildren;
          }
        }

        const node: FlowNode = { name: '', fn, defaults, children: [] };
        target.push(node);

        if (children) {
          const childResult = children(createChildAPI(node.children));
          assignNamesFromKeys(node.children, 0, childResult);
        }

        return { __nodeType: 'step' as const };
      },
    };
  }

  const result = builder(createChildAPI(roots));
  assignNamesFromKeys(roots, 0, result);

  return roots;
}

// ── Tree traversal ──

interface FlowPath {
  fullName: string;
  steps: StepEntry[];
}

function flattenToLeafPaths(
  nodes: FlowNode[],
  prefix: StepEntry[] = [],
): FlowPath[] {
  const paths: FlowPath[] = [];

  for (const node of nodes) {
    const current: StepEntry[] = [
      ...prefix,
      { name: node.name, fn: node.fn, defaults: node.defaults },
    ];

    if (node.children.length === 0) {
      paths.push({
        fullName: current.map((s) => s.name).join('.'),
        steps: current,
      });
    } else {
      paths.push(...flattenToLeafPaths(node.children, current));
    }
  }

  return paths;
}

// ── Bound builder proxies (runtime) ──

/**
 * Executes a sequence of steps, threading context through.
 * Each step gets `{ page, ui }`. If it returns `{ ui: newUi }`,
 * the ui is replaced for subsequent steps. `page` is always carried.
 */
async function executeStepPath(
  path: StepEntry[],
  initialCtx: { page: Page; ui: Record<string, any> },
  testStep: (name: string, body: () => Promise<void>) => Promise<void>,
): Promise<{ page: Page; ui: Record<string, any> }> {
  let ctx = { ...initialCtx };
  for (const step of path) {
    await testStep(step.name, async () => {
      const result = await step.fn(ctx, step.defaults || {});
      if (result && typeof result === 'object' && 'ui' in result) {
        ctx = { page: ctx.page, ui: result.ui };
      }
    });
  }
  return ctx;
}

/**
 * Creates a "called node" proxy — the result of calling a step.
 * It's PromiseLike (await executes the path) and children are
 * accessible via dot (returning step callables).
 */
function createCalledNodeProxy(
  childNodes: FlowNode[],
  pathSoFar: StepEntry[],
  initialCtx: { page: Page; ui: Record<string, any> },
  testStep: (name: string, body: () => Promise<void>) => Promise<void>,
): any {
  return new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === 'then') {
          const promise = executeStepPath(pathSoFar, initialCtx, testStep);
          return promise.then.bind(promise);
        }
        if (typeof prop === 'symbol') return undefined;

        const propStr = String(prop);
        const childNode = childNodes.find((n) => n.name === propStr);
        if (!childNode) return undefined;

        return createStepCallableProxy(
          childNode,
          pathSoFar,
          initialCtx,
          testStep,
        );
      },
    },
  );
}

/**
 * Creates a step callable proxy — a function that, when called,
 * returns a CalledNode. Accepts optional params for override.
 */
function createStepCallableProxy(
  node: FlowNode,
  parentPath: StepEntry[],
  initialCtx: { page: Page; ui: Record<string, any> },
  testStep: (name: string, body: () => Promise<void>) => Promise<void>,
): any {
  return new Proxy(
    function () {},
    {
      apply(_, __, args) {
        const params = (args[0] || undefined) as Record<string, any> | undefined;
        const entry: StepEntry = {
          name: node.name,
          fn: node.fn,
          defaults: params
            ? { ...node.defaults, ...params }
            : node.defaults,
        };
        return createCalledNodeProxy(
          node.children,
          [...parentPath, entry],
          initialCtx,
          testStep,
        );
      },
    },
  );
}

// ── Main entry point ──

/**
 * Define a branching test flow.
 *
 * `defineFlow<UI>` where UI is the shape of the `ui` entry context.
 * Steps receive `{ page, ui }` and return `{ ui: NewShape }`.
 * `page` is always carried through.
 *
 * The returned flow is callable: `flow({ page, ui })` returns a
 * builder where each step is a callable function.
 *
 * @example
 * ```ts
 * const partyFlow = defineFlow<{ userList: UserList }>(test, ({ step }) => ({
 *   openPartyModal: step(
 *     async ({ ui, page }) => {
 *       await ui.userList.addPartyButton.click();
 *       const modal = page.getByTestId('Components.PartyModal');
 *       return { ui: { ...ui, partyModal: { root: modal } } };
 *     },
 *     ({ step }) => ({
 *       closeModal: step(async ({ ui }) => { ... }),
 *     }),
 *   ),
 * }));
 *
 * // In a test:
 * const ctx = await partyFlow({ page, ui: { userList } })
 *   .openPartyModal()
 *   .selectBusiness()
 *   .addNewCompanyAndSave({ companyName: 'Acme' });
 * ```
 */
/**
 * Curried to allow explicit UI while inferring T from the builder:
 *   defineFlow<{ userList: UserList }>(test)(({ step }) => ({ ... }))
 */
export function defineFlow<UI extends Record<string, any>>(
  testFn: TestType<any, any>,
) {
  return <T extends Record<string, AnyDescriptor>>(
    builder: (api: FlowChildAPI<UI, UI>) => T,
  ): Flow<UI, T> => {
    const roots = collectTree(
      builder as (api: FlowChildAPI<any, any>) => Record<string, any>,
    );

    const testStep = (stepName: string, body: () => Promise<void>) =>
      testFn.step(stepName, body);

    const flowFn = (context: FlowCtx<UI>): any => {
      const initialCtx = {
        page: context.page,
        ui: context.ui as Record<string, any>,
      };

      return new Proxy(
        {},
        {
          get(_, prop) {
            if (typeof prop === 'symbol') return undefined;

            const propStr = String(prop);
            const rootNode = roots.find((n) => n.name === propStr);
            if (!rootNode) return undefined;

            return createStepCallableProxy(
              rootNode,
              [],
              initialCtx,
              testStep,
            );
          },
        },
      );
    };

    const flow = flowFn as Flow<UI, T>;

    flow.asTests = (asTestFn: TestType<any, any>, factory: () => UI) => {
      const leafPaths = flattenToLeafPaths(roots);

      for (const path of leafPaths) {
        asTestFn(path.fullName, async ({ page }: { page: Page }) => {
          const ui = factory();
          const initialCtx = { page, ui: ui as Record<string, any> };
          await executeStepPath(path.steps, initialCtx, testStep);
        });
      }
    };

    return flow;
  };
}

