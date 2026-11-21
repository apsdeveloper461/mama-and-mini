'use client';

import {
  AUDIENCES,
  AUDIENCE_LABELS,
  CATEGORY_MAX_DEPTH,
  type AdminCategory,
  type Audience,
} from '@mm/contracts';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  FormErrorSummary,
  IconButton,
  Input,
  Select,
  Switch,
  Textarea,
  notify,
} from '@mm/ui';
import { slugify } from '@mm/utils';
import { EyeOff, FolderTree, MoreHorizontal, Plus } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import type { ActionResult } from '@/lib/action-result';
import {
  createCategory,
  deleteCategory,
  moveCategory,
  updateCategory,
} from '../server/category-actions';

type Node = AdminCategory & { children: Node[] };
type DialogState =
  | { kind: 'create'; parent: AdminCategory | null }
  | { kind: 'edit'; category: AdminCategory }
  | { kind: 'move'; category: AdminCategory }
  | { kind: 'delete'; category: AdminCategory }
  | null;

function buildTree(categories: AdminCategory[]): Node[] {
  const nodes = new Map(categories.map((c) => [c.id, { ...c, children: [] as Node[] }]));
  const roots: Node[] = [];
  for (const category of categories) {
    const node = nodes.get(category.id)!;
    const parent = category.parentId ? nodes.get(category.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

const menuItem =
  'flex min-h-10 cursor-pointer items-center rounded-sm px-3 text-small text-ink outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-muted data-[highlighted]:bg-surface-muted';

/**
 * The category tree (docs/PLAN.md §5.5). Every drag-free action is in each row's menu, so the tree
 * is fully usable with a keyboard and on a phone.
 */
export function CategoryManager({
  categories,
  canEdit,
}: {
  categories: AdminCategory[];
  canEdit: boolean;
}) {
  const tree = useMemo(() => buildTree(categories), [categories]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, startTransition] = useTransition();

  const siblingsOf = (category: AdminCategory) =>
    categories.filter((c) => c.parentId === category.parentId);

  const reorder = (category: AdminCategory, delta: -1 | 1) => {
    const siblings = siblingsOf(category);
    const position = siblings.findIndex((c) => c.id === category.id) + delta;
    startTransition(async () => {
      const result = await moveCategory(category.id, { parentId: category.parentId, position });
      if (!result.ok) notify.error(result.error ?? 'Could not move the category.');
    });
  };

  const toggleVisibility = (category: AdminCategory) =>
    startTransition(async () => {
      const result = await updateCategory(category.id, { isVisible: !category.isVisible });
      if (result.ok) {
        notify.success(
          result.data.isVisible ? `${category.name} is visible` : `${category.name} is hidden`,
        );
      } else notify.error(result.error ?? 'Could not update the category.');
    });

  const renderNode = (node: Node) => {
    const siblings = siblingsOf(node);
    const index = siblings.findIndex((c) => c.id === node.id);
    const hasChildren = node.children.length > 0;
    const deleteBlocker = hasChildren
      ? 'has subcategories'
      : node.productCount > 0
        ? `${node.productCount} product${node.productCount === 1 ? '' : 's'}`
        : null;
    return (
      <li key={node.id}>
        <div
          className="flex min-h-14 items-center gap-3 border-b border-line py-2 pr-2"
          style={{ paddingLeft: `${(node.depth - 1) * 1.5 + 0.75}rem` }}
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
              {node.name}
              {node.isVisible ? null : (
                <Badge tone="muted">
                  <EyeOff aria-hidden className="size-3.5" /> Hidden
                </Badge>
              )}
            </p>
            <p className="truncate text-caption text-ink-muted">/c/{node.path}</p>
          </div>
          <p className="hidden w-28 text-right text-small text-ink-muted tabular-nums sm:block">
            {node.productCount} product{node.productCount === 1 ? '' : 's'}
          </p>
          {canEdit ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <IconButton label={`Actions for ${node.name}`} variant="ghost" disabled={pending}>
                  <MoreHorizontal />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={4}
                  className="z-50 min-w-56 rounded-md border border-line bg-surface p-1 shadow-e3"
                >
                  <DropdownMenu.Item
                    className={menuItem}
                    onSelect={() => setDialog({ kind: 'edit', category: node })}
                  >
                    Edit details
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={menuItem}
                    disabled={node.depth >= CATEGORY_MAX_DEPTH}
                    onSelect={() => setDialog({ kind: 'create', parent: node })}
                  >
                    Add subcategory
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-1 h-px bg-line" />
                  <DropdownMenu.Item
                    className={menuItem}
                    disabled={index <= 0}
                    onSelect={() => reorder(node, -1)}
                  >
                    Move up
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={menuItem}
                    disabled={index >= siblings.length - 1}
                    onSelect={() => reorder(node, 1)}
                  >
                    Move down
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className={menuItem}
                    onSelect={() => setDialog({ kind: 'move', category: node })}
                  >
                    Move to…
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className={menuItem} onSelect={() => toggleVisibility(node)}>
                    {node.isVisible ? 'Hide from the store' : 'Show in the store'}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-1 h-px bg-line" />
                  <DropdownMenu.Item
                    className={`${menuItem} text-danger data-[highlighted]:bg-danger-bg`}
                    disabled={deleteBlocker !== null}
                    onSelect={() => setDialog({ kind: 'delete', category: node })}
                  >
                    {deleteBlocker ? `Delete (${deleteBlocker})` : 'Delete'}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          ) : null}
        </div>
        {hasChildren ? <ul>{node.children.map(renderNode)}</ul> : null}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 font-semibold text-ink">Categories</h1>
          <p className="mt-1 text-small text-ink-muted">
            What customers browse. Up to {CATEGORY_MAX_DEPTH} levels; children follow their top
            level&apos;s Mama, Mini or Home look.
          </p>
        </div>
        {canEdit ? (
          <Button
            leadingIcon={<Plus />}
            onClick={() => setDialog({ kind: 'create', parent: null })}
          >
            New top-level category
          </Button>
        ) : null}
      </div>

      <section aria-label="Category tree" className="rounded-lg border border-line bg-surface">
        {tree.length === 0 ? (
          <p className="flex items-center gap-2 p-6 text-small text-ink-muted">
            <FolderTree aria-hidden className="size-5" /> No categories yet.
          </p>
        ) : (
          <ul>{tree.map(renderNode)}</ul>
        )}
      </section>

      {dialog?.kind === 'create' || dialog?.kind === 'edit' ? (
        <CategoryFormDialog
          key={dialog.kind === 'edit' ? dialog.category.id : `new-${dialog.parent?.id ?? 'root'}`}
          state={dialog}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'move' ? (
        <MoveCategoryDialog
          category={dialog.category}
          categories={categories}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
        title={dialog?.kind === 'delete' ? `Delete ${dialog.category.name}?` : ''}
        description="It has no subcategories or products. Its web address will stop working."
        confirmLabel="Delete category"
        tone="danger"
        loading={pending}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          const { category } = dialog;
          startTransition(async () => {
            const result = await deleteCategory(category.id);
            if (result.ok) {
              notify.success(`${category.name} deleted`);
              setDialog(null);
            } else notify.error(result.error ?? 'Could not delete the category.');
          });
        }}
      />
    </div>
  );
}

function CategoryFormDialog({
  state,
  onClose,
}: {
  state:
    { kind: 'create'; parent: AdminCategory | null } | { kind: 'edit'; category: AdminCategory };
  onClose: () => void;
}) {
  const editing = state.kind === 'edit' ? state.category : null;
  const parentPath =
    state.kind === 'create'
      ? state.parent?.path
      : editing!.path.split('/').slice(0, -1).join('/') || undefined;
  const isTopLevel = state.kind === 'create' ? state.parent === null : editing!.depth === 1;

  const [name, setName] = useState(editing?.name ?? '');
  const [slug, setSlug] = useState(editing?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(editing));
  const [audience, setAudience] = useState<Audience | ''>(editing?.audience ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [isVisible, setIsVisible] = useState(editing?.isVisible ?? true);
  const [seoTitle, setSeoTitle] = useState(editing?.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(editing?.seoDescription ?? '');
  const [result, setResult] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const [pending, startTransition] = useTransition();

  const effectiveSlug = slugTouched ? slug : slugify(name);
  const errors = result?.fieldErrors ?? {};
  const summary = Object.entries(errors).map(([path, message]) => ({
    fieldId: `category-${path}`,
    message,
  }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const fields = {
      name,
      slug: effectiveSlug || undefined,
      description,
      isVisible,
      seoTitle,
      seoDescription,
      ...(isTopLevel ? { audience: audience || null } : {}),
    };
    startTransition(async () => {
      const outcome = editing
        ? await updateCategory(editing.id, {
            ...fields,
            // Only send a slug change when it was actually edited (renames keep the URL).
            slug: effectiveSlug !== editing.slug ? effectiveSlug : undefined,
          })
        : await createCategory({
            parentId: state.kind === 'create' ? (state.parent?.id ?? null) : null,
            ...fields,
          });
      if (outcome.ok) {
        notify.success(editing ? `${outcome.data.name} saved` : `${outcome.data.name} created`);
        onClose();
      } else setResult(outcome);
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="md">
        <DialogTitle>
          {editing
            ? `Edit ${editing.name}`
            : state.kind === 'create' && state.parent
              ? `New subcategory in ${state.parent.name}`
              : 'New top-level category'}
        </DialogTitle>
        <DialogDescription>
          {editing
            ? 'Changing the web address keeps old links working with a redirect.'
            : 'It is visible in the store as soon as it has products.'}
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
          <FormErrorSummary errors={summary} focusKey={result} />
          {result?.error ? <Alert tone="error">{result.error}</Alert> : null}
          <Field id="category-name" label="Name" error={errors.name} required>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Field
            id="category-slug"
            label="Web address"
            hint={`mamaandmini.pk/c/${parentPath ? `${parentPath}/` : ''}${effectiveSlug || '…'}`}
            error={errors.slug}
          >
            <Input
              value={effectiveSlug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              spellCheck={false}
            />
          </Field>
          {isTopLevel ? (
            <Field
              id="category-audience"
              label="Look and feel"
              hint="Subcategories follow this."
              error={errors.audience}
            >
              <Select
                value={audience}
                onChange={(e) => setAudience(e.target.value as Audience | '')}
              >
                <option value="">Neutral</option>
                {AUDIENCES.map((value) => (
                  <option key={value} value={value}>
                    {AUDIENCE_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            id="category-description"
            label="Intro text"
            optional
            hint="Two short lines shown above the products."
            error={errors.description}
          >
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </Field>
          <Switch
            label="Show in the store"
            description="Hidden categories keep their products but disappear from menus and search."
            checked={isVisible}
            onCheckedChange={setIsVisible}
          />
          <details className="rounded-md border border-line p-3">
            <summary className="cursor-pointer text-small font-medium text-ink">
              Search engine listing
            </summary>
            <div className="mt-3 flex flex-col gap-4">
              <Field
                id="category-seoTitle"
                label="Title"
                optional
                hint={`${seoTitle.length}/70 · Defaults to the name`}
                error={errors.seoTitle}
              >
                <Input
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  maxLength={70}
                />
              </Field>
              <Field
                id="category-seoDescription"
                label="Description"
                optional
                hint={`${seoDescription.length}/160`}
                error={errors.seoDescription}
              >
                <Textarea
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  rows={2}
                  maxLength={160}
                />
              </Field>
            </div>
          </details>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingLabel="Saving">
              {editing ? 'Save category' : 'Create category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MoveCategoryDialog({
  category,
  categories,
  onClose,
}: {
  category: AdminCategory;
  categories: AdminCategory[];
  onClose: () => void;
}) {
  const subtreeDepth =
    Math.max(
      ...categories
        .filter((c) => c.path === category.path || c.path.startsWith(`${category.path}/`))
        .map((c) => c.depth),
    ) - category.depth;
  // Valid parents: not itself or below it, and deep enough room for the whole subtree.
  const parents = categories.filter(
    (c) =>
      c.id !== category.id &&
      !c.path.startsWith(`${category.path}/`) &&
      c.depth + 1 + subtreeDepth <= CATEGORY_MAX_DEPTH,
  );
  const [parentId, setParentId] = useState(category.parentId ?? '');
  const [place, setPlace] = useState<'first' | 'last'>('last');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const siblingCount = categories.filter(
      (c) => c.parentId === (parentId || null) && c.id !== category.id,
    ).length;
    startTransition(async () => {
      const result = await moveCategory(category.id, {
        parentId: parentId || null,
        position: place === 'first' ? 0 : siblingCount,
      });
      if (result.ok) {
        notify.success(`${category.name} moved`);
        onClose();
      } else setError(result.fieldErrors?.parentId ?? result.error ?? 'Could not move it.');
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>Move {category.name}</DialogTitle>
        <DialogDescription>
          Its subcategories move with it, and old links redirect to the new place.
        </DialogDescription>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field id="move-parent" label="Put it in">
            <Select value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">Top level</option>
              {parents.map((c) => (
                <option key={c.id} value={c.id}>
                  {`${'— '.repeat(c.depth - 1)}${c.name}`}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="move-place" label="Position">
            <Select value={place} onChange={(e) => setPlace(e.target.value as 'first' | 'last')}>
              <option value="first">First</option>
              <option value="last">Last</option>
            </Select>
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} loadingLabel="Moving">
              Move category
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
