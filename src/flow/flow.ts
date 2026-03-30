import type { Page, TestType } from '@playwright/test';

// ── Context ──

export type FlowCtx<UI> = { page: Page; ui: UI };

// ── Step definition (standalone, reusable) ──

export interface StepDef<
  InUI extends Record<string, any> = any,
  OutUI extends Record<string, any> = any,
  Params = void,
> {
  readonly __brand: 'StepDef';
  readonly __inUI: InUI;
  readonly __outUI: OutUI;
  readonly __params: Params;
  readonly name: string;
  readonly fn: (ctx: FlowCtx<any>, params?: any) => Promise<any>;
  readonly template?: Record<string, any>;
}

// ── Node descriptor (returned by use/step in composition callback) ──

export interface NodeDesc<
  OutUI extends Record<string, any> = any,
  Params = any,
  Children extends Record<string, any> = {},
> {
  readonly __brand: 'NodeDesc';
  readonly __outUI: OutUI;
  readonly __params: Params;
  readonly __children: Children;
  readonly stepFn: (ctx: FlowCtx<any>, params?: any) => Promise<any>;
  readonly defaults?: Record<string, any>;
  readonly children: Record<string, NodeDesc>;
}

// ── Type helpers ──

type ExtractUI<R, Fallback> = R extends { ui: infer U extends Record<string, any> }
  ? U
  : Fallback;

// ── Tree entry — a composition value can be a NodeDesc or a bare StepDef ──

export type TreeEntry = NodeDesc | StepDef;

// ── Builder type derivation ──

type StepCallable<OutUI, Params, Children extends Record<string, any>> = (
  ...args: [Params] extends [void] ? [] : [Partial<Params>] | []
) => PromiseLike<FlowCtx<OutUI>> & BuilderFromTree<Children>;

type BuilderFromTree<T> = {
  [K in keyof T]: T[K] extends NodeDesc<any, any, any>
    ? StepCallable<T[K]['__outUI'], T[K]['__params'], T[K]['__children']>
    : T[K] extends StepDef<any, any, any>
      ? StepCallable<T[K]['__outUI'], T[K]['__params'], {}>
      : never;
};

// ── Composition context ──

export interface CompositionCtx<ParentUI extends Record<string, any>> {
  use: UseFn<ParentUI>;
  step: InlineStepFn<ParentUI>;
}

// ── use() — reference a standalone StepDef ──

interface UseFn<ParentUI extends Record<string, any>> {
  // Leaf, no params — validates ParentUI satisfies step's InUI
  <S extends StepDef<any, any, void>>(
    stepDef: ParentUI extends S['__inUI'] ? S : never,
  ): NodeDesc<S['__outUI'], void, {}>;

  // Node without params, with children
  <S extends StepDef<any, any, void>, C extends Record<string, TreeEntry>>(
    stepDef: ParentUI extends S['__inUI'] ? S : never,
    children: (ctx: CompositionCtx<S['__outUI']>) => C,
  ): NodeDesc<S['__outUI'], void, C>;

  // Leaf with params + defaults
  <S extends StepDef<any, any, Record<string, any>>>(
    stepDef: ParentUI extends S['__inUI'] ? S : never,
    defaults: S['__params'],
  ): NodeDesc<S['__outUI'], S['__params'], {}>;

  // Node with params + defaults + children
  <S extends StepDef<any, any, Record<string, any>>, C extends Record<string, TreeEntry>>(
    stepDef: ParentUI extends S['__inUI'] ? S : never,
    defaults: S['__params'],
    children: (ctx: CompositionCtx<S['__outUI']>) => C,
  ): NodeDesc<S['__outUI'], S['__params'], C>;
}

// ── step() inline — define a step inline in the composition callback ──

interface InlineStepFn<ParentUI extends Record<string, any>> {
  // Leaf, no params
  <R>(
    fn: (ctx: FlowCtx<ParentUI>) => Promise<R>,
  ): NodeDesc<ExtractUI<R, ParentUI>, void, {}>;

  // Node without params, with children
  <R, C extends Record<string, TreeEntry>>(
    fn: (ctx: FlowCtx<ParentUI>) => Promise<R>,
    children: (ctx: CompositionCtx<ExtractUI<R, ParentUI>>) => C,
  ): NodeDesc<ExtractUI<R, ParentUI>, void, C>;

  // Leaf with defaults + params
  <R, P extends Record<string, any>>(
    defaults: P,
    fn: (ctx: FlowCtx<ParentUI>, params: P) => Promise<R>,
  ): NodeDesc<ExtractUI<R, ParentUI>, P, {}>;

  // Node with defaults + params + children
  <R, P extends Record<string, any>, C extends Record<string, TreeEntry>>(
    defaults: P,
    fn: (ctx: FlowCtx<ParentUI>, params: P) => Promise<R>,
    children: (ctx: CompositionCtx<ExtractUI<R, ParentUI>>) => C,
  ): NodeDesc<ExtractUI<R, ParentUI>, P, C>;
}

// ── Flow instance ──

export interface FlowInstance<
  RootUI extends Record<string, any>,
  Tree extends Record<string, TreeEntry>,
> {
  asTests(testFn: TestType<any, any>, factory: () => RootUI): void;
  (ctx: FlowCtx<RootUI>): BuilderFromTree<Tree>;
}

// ── step() — standalone step creator (curried: step<UI>(name)(...)) ──
// step<UI>(name)(fn)             — no params
// step<UI>(name)(template, fn)   — with params (template carries the type)

export function step<UI extends Record<string, any>>(
  name: string,
): {
  <R>(fn: (ctx: FlowCtx<UI>) => Promise<R>): StepDef<UI, ExtractUI<R, UI>, void>;
  <R, P extends Record<string, any>>(
    template: P,
    fn: (ctx: FlowCtx<UI>, params: P) => Promise<R>,
  ): StepDef<UI, ExtractUI<R, UI>, P>;
} {
  return ((...args: any[]) => {
    const fn = typeof args[0] === 'function' ? args[0] : args[1];
    const template = typeof args[0] === 'function' ? undefined : args[0];
    return { __brand: 'StepDef' as const, name, fn, template };
  }) as any;
}

// ── Composition context factory ──

function createCompositionCtx(): CompositionCtx<any> {
  const useFn = (
    stepDef: StepDef,
    defaultsOrChildren?: any,
    maybeChildren?: any,
  ): NodeDesc => {
    let defaults: Record<string, any> | undefined;
    let childrenFn: ((ctx: CompositionCtx<any>) => Record<string, NodeDesc>) | undefined;

    if (typeof defaultsOrChildren === 'function') {
      childrenFn = defaultsOrChildren;
    } else if (defaultsOrChildren !== undefined) {
      defaults = defaultsOrChildren;
      childrenFn = maybeChildren;
    }

    const mergedDefaults =
      stepDef.template || defaults
        ? { ...(stepDef.template || {}), ...(defaults || {}) }
        : undefined;
    const children = childrenFn ? childrenFn(createCompositionCtx()) : {};

    return {
      __brand: 'NodeDesc' as const,
      stepFn: stepDef.fn,
      defaults: mergedDefaults,
      children,
    } as any;
  };

  const stepFn = (...args: any[]): NodeDesc => {
    let fn: (ctx: FlowCtx<any>, params?: any) => Promise<any>;
    let defaults: Record<string, any> | undefined;
    let childrenFn: ((ctx: CompositionCtx<any>) => Record<string, NodeDesc>) | undefined;

    if (typeof args[0] === 'function') {
      fn = args[0];
      if (typeof args[1] === 'function') {
        childrenFn = args[1];
      }
    } else {
      defaults = args[0];
      fn = args[1];
      if (typeof args[2] === 'function') {
        childrenFn = args[2];
      }
    }

    const children = childrenFn ? childrenFn(createCompositionCtx()) : {};

    return {
      __brand: 'NodeDesc' as const,
      stepFn: fn!,
      defaults,
      children,
    } as any;
  };

  return { use: useFn as UseFn<any>, step: stepFn as InlineStepFn<any> };
}

// ── Tree normalization (convert bare StepDefs to NodeDescs) ──

function normalizeEntry(entry: any): NodeDesc {
  if (entry.__brand === 'StepDef') {
    return {
      __brand: 'NodeDesc' as const,
      stepFn: entry.fn,
      defaults: entry.template,
      children: {},
    } as any;
  }
  return entry;
}

function normalizeTree(raw: Record<string, any>): Record<string, NodeDesc> {
  const result: Record<string, NodeDesc> = {};
  for (const [key, entry] of Object.entries(raw)) {
    const node = normalizeEntry(entry);
    if (Object.keys(node.children).length > 0) {
      (node as any).children = normalizeTree(node.children);
    }
    result[key] = node;
  }
  return result;
}

// ── Tree operations ──

interface StepEntry {
  name: string;
  fn: (ctx: FlowCtx<any>, params?: any) => Promise<any>;
  defaults?: Record<string, any>;
}

interface LeafPath {
  fullName: string;
  steps: StepEntry[];
}

function flattenToLeafPaths(
  tree: Record<string, NodeDesc>,
  prefix: StepEntry[] = [],
): LeafPath[] {
  const paths: LeafPath[] = [];

  for (const [key, desc] of Object.entries(tree)) {
    const current: StepEntry[] = [
      ...prefix,
      { name: key, fn: desc.stepFn, defaults: desc.defaults },
    ];

    const childKeys = Object.keys(desc.children);
    if (childKeys.length === 0) {
      paths.push({
        fullName: current.map((s) => s.name).join('.'),
        steps: current,
      });
    } else {
      paths.push(...flattenToLeafPaths(desc.children, current));
    }
  }

  return paths;
}

async function executeStepPath(
  path: StepEntry[],
  initialCtx: { page: Page; ui: Record<string, any> },
  testStep: (name: string, body: () => Promise<void>) => Promise<void>,
): Promise<{ page: Page; ui: Record<string, any> }> {
  let ctx = { ...initialCtx };
  for (const entry of path) {
    await testStep(entry.name, async () => {
      const result = await entry.fn(ctx, entry.defaults || {});
      if (result && typeof result === 'object' && 'ui' in result) {
        ctx = { page: ctx.page, ui: result.ui };
      }
    });
  }
  return ctx;
}

// ── Proxy-based runtime builder ──

function createCalledNodeProxy(
  children: Record<string, NodeDesc>,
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
        const childDesc = children[propStr];
        if (!childDesc) return undefined;

        return createStepCallableProxy(
          propStr,
          childDesc,
          pathSoFar,
          initialCtx,
          testStep,
        );
      },
    },
  );
}

function createStepCallableProxy(
  name: string,
  desc: NodeDesc,
  parentPath: StepEntry[],
  initialCtx: { page: Page; ui: Record<string, any> },
  testStep: (name: string, body: () => Promise<void>) => Promise<void>,
): any {
  return new Proxy(function () {}, {
    apply(_, __, args) {
      const params = (args[0] || undefined) as Record<string, any> | undefined;
      const entry: StepEntry = {
        name,
        fn: desc.stepFn,
        defaults: params ? { ...desc.defaults, ...params } : desc.defaults,
      };
      return createCalledNodeProxy(
        desc.children,
        [...parentPath, entry],
        initialCtx,
        testStep,
      );
    },
  });
}

// ── defineFlow() — main entry point ──

/**
 * Create a flow with standalone steps and nested composition.
 *
 * @example
 * ```ts
 * // Standalone steps
 * const addTodo = step('addTodo', async ({ ui, page }: FlowCtx<{ todoApp: TodoAppBase }>) => {
 *   await ui.todoApp.newTodoInput.fill('test');
 *   return { ui: { todoApp: { ...ui.todoApp, items } } };
 * });
 *
 * const toggleItem = step('toggleItem', async ({ ui }: FlowCtx<{ todoApp: TodoAppWithItems }>) => {
 *   await ui.todoApp.items.first().getByRole('checkbox').click();
 * });
 *
 * // Compose into a flow
 * const todoFlow = defineFlow<{ todoApp: TodoAppBase }>(test)(({ use }) => ({
 *   addTodo: use(addTodo, { text: 'Buy milk' }, ({ use }) => ({
 *     toggleItem: use(toggleItem),
 *   })),
 * }));
 *
 * // Generate tests:
 * todoFlow.asTests(test, () => ui);
 *
 * // Typed builder:
 * await todoFlow({ page, ui }).addTodo({ text: 'Custom' }).toggleItem();
 * ```
 */
export function defineFlow<RootUI extends Record<string, any>>(
  testFn: TestType<any, any>,
): <T extends Record<string, TreeEntry>>(
  compose: (ctx: CompositionCtx<RootUI>) => T,
) => FlowInstance<RootUI, T> {
  return <T extends Record<string, TreeEntry>>(
    compose: (ctx: CompositionCtx<RootUI>) => T,
  ): FlowInstance<RootUI, T> => {
    const rawTree = compose(createCompositionCtx());
    const tree = normalizeTree(rawTree);

    const testStep = (stepName: string, body: () => Promise<void>) =>
      testFn.step(stepName, body);

    const asTests = (asTestFn: TestType<any, any>, factory: () => RootUI) => {
      const leafPaths = flattenToLeafPaths(tree);
      for (const path of leafPaths) {
        asTestFn(path.fullName, async ({ page }: { page: Page }) => {
          const ui = factory();
          await executeStepPath(
            path.steps,
            { page, ui: ui as Record<string, any> },
            testStep,
          );
        });
      }
    };

    const callable = (ctx: FlowCtx<RootUI>): any => {
      return createCalledNodeProxy(
        tree,
        [],
        { page: ctx.page, ui: ctx.ui as Record<string, any> },
        testStep,
      );
    };

    callable.asTests = asTests;

    return callable as any;
  };
}
