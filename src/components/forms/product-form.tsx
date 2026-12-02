'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useAction } from 'next-safe-action/hooks';
import { useState } from 'react';
import { toast } from 'sonner';
import { useUnsavedGuard } from '@/components/forms/use-unsaved-guard';
import { useBusinessSetup } from '@/components/providers/setup-provider';
import { ActionBar } from '@/components/ui/action-bar';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Field, FieldRow, Input, Select, Textarea } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { Surface, SurfaceHeader } from '@/components/ui/surface';
import { formatRate } from '@/lib/fx';
import { formatMoney, parseMoney } from '@/lib/money';
import { otherCurrencyAmount } from '@/lib/pricing';
import { duplicateProduct } from '@/server/actions/catalog-copy';
import { createProduct, updateProduct } from '@/server/actions/products';
import { createBrand, createCategory, createSupplier } from '@/server/actions/reference';
import type { Option } from '@/server/queries/pickers';

/**
 * Creating and editing a product.
 *
 * A product always has at least one variant, even when it has no real options,
 * because the variant is what carries stock, cost and price. Modelling it any
 * other way is what led the spreadsheet to list the same camera twice.
 */

type VariantRow = {
  key: string;
  id?: string;
  name: string;
  sku: string;
  /** The sell price as typed, in `priceCurrency`. */
  listPrice: string;
  priceCurrency: 'USD' | 'SRD';
  referenceCost: string;
  weightGrams: string;
  isStrategic: boolean;
  isDefault: boolean;
  isActive: boolean;
  barcode: string;
  attributes: AttributeRow[];
};

type FaqInput = { question: string; answer: string };
type FaqRow = FaqInput & { key: string };
type AttributeInput = { key: string; value: string };
type AttributeRow = AttributeInput & { id: string };
type VariantInput = Omit<VariantRow, 'attributes'> & { attributes: AttributeInput[] };

export type ProductFormValues = {
  id?: string;
  code: string;
  name: string;
  slug: string;
  categoryId: string | null;
  supplierId: string | null;
  brandId: string | null;
  sourceUrl: string;
  summary: string;
  description: string;
  /** `rowId` keeps a row's identity while its name is being typed (the name itself cannot be the React key). */
  specs: { rowId: string; key: string; value: string }[];
  modelNumber: string;
  keyFeatures: string;
  bestFor: string;
  platforms: string;
  protocols: string;
  ecosystems: string;
  boxContents: string;
  nextlyTake: string;
  hubRequired: boolean;
  hubName: string;
  appRequired: boolean;
  appName: string;
  accountRequired: boolean;
  wifiRequired: boolean;
  wifiBands: string;
  subscription: '' | 'none' | 'optional' | 'required';
  subscriptionNotes: string;
  indoorOutdoor: '' | 'indoor' | 'outdoor' | 'indoor-outdoor';
  powerSource: string;
  batteryType: string;
  neutralWireRequired: boolean;
  installationNotes: string;
  regionalNotes: string;
  faqItems: FaqRow[];
  featured: boolean;
  featuredPosition: string;
  newUntil: string;
  showWhenOutOfStock: boolean;
  restockNotificationsEnabled: boolean;
  status: 'draft' | 'active' | 'archived';
  /** F-6: months of warranty from the day of sale; '0' means none. */
  warrantyMonths: string;
  catalogPublished: boolean;
  notes: string;
  variants: VariantRow[];
};

const blankVariant = (): VariantRow => ({
  key: crypto.randomUUID(),
  name: '',
  sku: '',
  listPrice: '',
  priceCurrency: 'USD',
  referenceCost: '',
  weightGrams: '0',
  isStrategic: false,
  isDefault: false,
  isActive: true,
  barcode: '',
  attributes: [],
});

/** The blank form. Not exported: it constructs client-only state (a random
 *  key per variant), and calling it from a Server Component is a runtime
 *  error rather than something the types would catch. */
const emptyProduct = (): ProductFormValues => ({
  code: '',
  name: '',
  slug: '',
  categoryId: null,
  supplierId: null,
  brandId: null,
  sourceUrl: '',
  specs: [],
  summary: '',
  description: '',
  modelNumber: '',
  keyFeatures: '',
  bestFor: '',
  platforms: '',
  protocols: '',
  ecosystems: '',
  boxContents: '',
  nextlyTake: '',
  hubRequired: false,
  hubName: '',
  appRequired: false,
  appName: '',
  accountRequired: false,
  wifiRequired: false,
  wifiBands: '',
  subscription: '',
  subscriptionNotes: '',
  indoorOutdoor: '',
  powerSource: '',
  batteryType: '',
  neutralWireRequired: false,
  installationNotes: '',
  regionalNotes: '',
  faqItems: [],
  featured: false,
  featuredPosition: '',
  newUntil: '',
  showWhenOutOfStock: true,
  restockNotificationsEnabled: false,
  status: 'active',
  warrantyMonths: '0',
  catalogPublished: false,
  notes: '',
  variants: [{ ...blankVariant(), name: 'Standard' }],
});

/** Lowercase, hyphenated, no punctuation. Suggested, never forced: the slug is
 *  a public URL and someone may want to choose it. */
function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFD')
      // \p{Diacritic} rather than a literal combining-mark range: the range is
      // invisible in an editor and does not survive an encoding change intact.
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  );
}

function toLines(value: string): string[] {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
}

function appendLine(value: string, item: string): string {
  return toLines(value).includes(item) ? value : [...toLines(value), item].join('\n');
}

const COMMON_PLATFORMS = [
  'Amazon Alexa',
  'Google Home',
  'Apple Home',
  'Samsung SmartThings',
  'Home Assistant',
];
const COMMON_PROTOCOLS = ['Wi-Fi', 'Zigbee', 'Matter', 'Thread', 'Bluetooth', 'Z-Wave'];

export function ProductForm({
  initial,
  categories,
  suppliers,
  brands,
  rateMicros = null,
}: {
  /** The USD → SRD rate in effect, for the price preview. */
  rateMicros?: number | null;
  /** Omit to render a blank form. */
  initial?: Omit<ProductFormValues, 'faqItems' | 'variants' | 'specs'> & {
    specs: { key: string; value: string }[];
    faqItems: FaqInput[];
    variants: VariantInput[];
  };
  categories: Option[];
  suppliers: Option[];
  brands: Option[];
}) {
  const router = useRouter();
  const isEdit = Boolean(initial?.id);
  // Business setup decides how much this form asks up front (audit 2026-11-30, #6).
  const { catalog } = useBusinessSetup();
  const quick = catalog.quickEntry;
  const configuredAttributes = new Set(
    catalog.optionAttributes.map((name) => name.trim().toLowerCase()),
  );
  const skuRequired = catalog.skuRequired;

  const [values, setValues] = useState<ProductFormValues>(() =>
    initial
      ? {
          ...initial,
          specs: initial.specs.map((spec) => ({ ...spec, rowId: crypto.randomUUID() })),
          faqItems: initial.faqItems.map((item) => ({ ...item, key: crypto.randomUUID() })),
          variants: initial.variants.map((variant) => ({
            ...variant,
            attributes: variant.attributes.map((attribute) => ({
              ...attribute,
              id: crypto.randomUUID(),
            })),
          })),
        }
      : { ...emptyProduct(), status: catalog.quickEntry ? 'draft' : 'active' },
  );
  const [categoryList, setCategoryList] = useState(categories);
  const [supplierList, setSupplierList] = useState(suppliers);
  const [brandList, setBrandList] = useState(brands);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));

  // Unsaved-changes guard: what the form held when it opened, compared with what it holds now.
  const { dirty, markSaved } = useUnsavedGuard(values);

  const set = <K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  /** The smart-home block opens only for a product that already uses it (fixed at first render, so
   *  ticking a box inside it never collapses it). */
  const [smartHomeOpen] = useState(() =>
    Boolean(
      initial &&
        (initial.hubRequired ||
          initial.appRequired ||
          initial.accountRequired ||
          initial.wifiRequired ||
          initial.neutralWireRequired ||
          initial.hubName ||
          initial.appName ||
          initial.wifiBands ||
          initial.powerSource ||
          initial.batteryType ||
          initial.subscription ||
          initial.subscriptionNotes ||
          initial.indoorOutdoor ||
          initial.installationNotes ||
          initial.regionalNotes),
    ),
  );
  const setVariant = (key: string, patch: Partial<VariantRow>) =>
    setValues((current) => ({
      ...current,
      variants: current.variants.map((variant) =>
        variant.key === key ? { ...variant, ...patch } : variant,
      ),
    }));

  const action = isEdit ? updateProduct : createProduct;

  const copy = useAction(duplicateProduct, {
    onSuccess({ data }) {
      if (!data) return;
      markSaved();
      toast.success(`${data.name} created as a draft`, {
        description: 'Photos are not copied. Check the name, code and prices.',
      });
      router.push(`/items/${data.id}` as Route);
    },
    onError: ({ error }) => toast.error(error.serverError ?? 'Could not duplicate the product'),
  });

  const { execute, isPending } = useAction(action, {
    onSuccess({ data }) {
      markSaved();
      toast.success(
        isEdit ? `${data?.name} updated` : `${data?.name} created`,
        isEdit
          ? undefined
          : { description: 'Add photos next. A product needs one before it can be published.' },
      );
      // A new product goes straight to its own page, where the photographs are added.
      router.push((isEdit || !data?.id ? '/items' : `/items/${data.id}`) as Route);
      router.refresh();
    },
    onError({ error }) {
      toast.error(error.serverError ?? 'Could not save the product', {
        description: error.validationErrors ? 'Check the highlighted fields.' : undefined,
      });
    },
  });

  const createInlineCategory = useAction(createCategory, {
    onSuccess({ data }) {
      if (!data) return;
      setCategoryList((current) => [...current, { id: data.id, label: data.name }]);
      set('categoryId', data.id);
    },
    onError: () => toast.error('Could not add that category'),
  });

  const createInlineSupplier = useAction(createSupplier, {
    onSuccess({ data }) {
      if (!data) return;
      setSupplierList((current) => [...current, { id: data.id, label: data.name }]);
      set('supplierId', data.id);
    },
    onError: () => toast.error('Could not add that supplier'),
  });
  const createInlineBrand = useAction(createBrand, {
    onSuccess({ data }) {
      if (!data) return;
      setBrandList((current) => [...current, { id: data.id, label: data.name }]);
      set('brandId', data.id);
    },
    onError: () => toast.error('Could not add that brand'),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        execute({
          ...(isEdit ? { id: initial?.id as string } : {}),
          code: values.code,
          name: values.name,
          // An untouched slug is left to the server, which makes one from the name and avoids clashes.
          slug: slugTouched ? values.slug : '',
          categoryId: values.categoryId,
          supplierId: values.supplierId,
          brandId: values.brandId,
          sourceUrl: values.sourceUrl || '',
          summary: values.summary || undefined,
          description: values.description || undefined,
          specs: Object.fromEntries(
            values.specs
              .filter((spec) => spec.key.trim() && spec.value.trim())
              .map((spec) => [spec.key.trim(), spec.value.trim()]),
          ),
          modelNumber: values.modelNumber || undefined,
          keyFeatures: toLines(values.keyFeatures),
          bestFor: toLines(values.bestFor),
          compatibility: {
            platforms: toLines(values.platforms),
            protocols: toLines(values.protocols),
            ecosystems: toLines(values.ecosystems),
          },
          boxContents: toLines(values.boxContents),
          nextlyTake: values.nextlyTake || undefined,
          buyerRequirements: {
            hubRequired: values.hubRequired || undefined,
            hubName: values.hubName || undefined,
            appRequired: values.appRequired || undefined,
            appName: values.appName || undefined,
            accountRequired: values.accountRequired || undefined,
            wifiRequired: values.wifiRequired || undefined,
            wifiBands: toLines(values.wifiBands),
            subscription: values.subscription || undefined,
            subscriptionNotes: values.subscriptionNotes || undefined,
            indoorOutdoor: values.indoorOutdoor || undefined,
            powerSource: values.powerSource || undefined,
            batteryType: values.batteryType || undefined,
            neutralWireRequired: values.neutralWireRequired || undefined,
            installationNotes: values.installationNotes || undefined,
            regionalNotes: values.regionalNotes || undefined,
          },
          faqItems: values.faqItems
            .filter((item) => item.question.trim() && item.answer.trim())
            .map(({ question, answer }) => ({ question, answer })),
          featured: values.featured,
          featuredPosition: values.featuredPosition || undefined,
          newUntil: values.newUntil || undefined,
          showWhenOutOfStock: values.showWhenOutOfStock,
          restockNotificationsEnabled: values.restockNotificationsEnabled,
          status: values.status,
          warrantyMonths: values.warrantyMonths || '0',
          catalogPublished: values.catalogPublished,
          notes: values.notes || undefined,
          variants: values.variants.map((variant) => ({
            ...(variant.id ? { id: variant.id } : {}),
            name: variant.name,
            sku: variant.sku,
            listPriceCents: variant.listPrice || '0',
            priceCurrency: variant.priceCurrency,
            referenceCostCents: variant.referenceCost || '0',
            weightGrams: Number(variant.weightGrams || 0),
            isStrategic: variant.isStrategic,
            isDefault: variant.isDefault,
            isActive: variant.isActive,
            barcode: variant.barcode || undefined,
            attributes: Object.fromEntries(
              variant.attributes
                .filter((attribute) => attribute.key.trim() && attribute.value.trim())
                .map((attribute) => [attribute.key.trim(), attribute.value.trim()]),
            ),
          })),
        } as Parameters<typeof execute>[0]);
      }}
      className="grid grid-cols-1 gap-3 pb-24 md:gap-4 md:pb-0 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start"
    >
      <div className="space-y-3 md:space-y-4">
        <Surface>
          <SurfaceHeader title="Product" />
          <div className="space-y-3 p-4">
            <Field label="Name" htmlFor="name" required>
              <Input
                id="name"
                value={values.name}
                required
                placeholder="KZ ZSN Pro 2"
                onChange={(event) => {
                  const name = event.target.value;
                  setValues((current) => ({
                    ...current,
                    name,
                    slug: slugTouched ? current.slug : slugify(name),
                  }));
                }}
              />
            </Field>

            {quick ? (
              <>
                <Field label="Category" htmlFor="category">
                  <Combobox
                    id="category"
                    options={categoryList.map((c) => ({ value: c.id, label: c.label }))}
                    value={values.categoryId}
                    onChange={(value) => set('categoryId', value)}
                    placeholder="Uncategorised"
                    createLabel="Add category"
                    onCreate={(name) =>
                      createInlineCategory.execute({ name, slug: slugify(name) })
                    }
                  />
                </Field>
                <details className="group rounded-control border border-line-subtle px-3 py-2">
                  <summary className="cursor-pointer text-[13px] text-ink-2">
                    Advanced: code, brand, supplier, source
                  </summary>
                  <div className="mt-3 space-y-3">
                    <FieldRow>
                      <Field label="Code" htmlFor="code" hint="Made from the name if blank">
                        <Input
                          id="code"
                          value={values.code}
                          placeholder="KZ-ZSN-PRO-2"
                          className="tabular"
                          onChange={(event) => set('code', event.target.value.toUpperCase())}
                        />
                      </Field>
                      <Field
                        label="Slug"
                        htmlFor="slug"
                        hint="Shop address, made from the name"
                      >
                        <Input
                          id="slug"
                          value={values.slug}
                          placeholder="kz-zsn-pro-2"
                          className="tabular"
                          onChange={(event) => {
                            setSlugTouched(true);
                            set('slug', slugify(event.target.value));
                          }}
                        />
                      </Field>
                    </FieldRow>
                    <Field
                      label="Brand"
                      htmlFor="brand"
                      hint="Actual manufacturer, not supplier"
                    >
                      <Combobox
                        id="brand"
                        options={brandList.map((brand) => ({
                          value: brand.id,
                          label: brand.label,
                        }))}
                        value={values.brandId}
                        onChange={(value) => set('brandId', value)}
                        placeholder="No brand"
                        createLabel="Add brand"
                        onCreate={(name) =>
                          createInlineBrand.execute({ name, slug: slugify(name), active: true })
                        }
                      />
                    </Field>

                    <Field label="Supplier" htmlFor="supplier">
                      <Combobox
                        id="supplier"
                        options={supplierList.map((s) => ({ value: s.id, label: s.label }))}
                        value={values.supplierId}
                        onChange={(value) => set('supplierId', value)}
                        placeholder="No supplier"
                        createLabel="Add supplier"
                        onCreate={(name) =>
                          createInlineSupplier.execute({ name, kind: 'other' })
                        }
                      />
                    </Field>
                    <Field label="Source URL" htmlFor="sourceUrl" hint="Where it is bought">
                      <Input
                        id="sourceUrl"
                        type="url"
                        value={values.sourceUrl}
                        placeholder="https://"
                        onChange={(event) => set('sourceUrl', event.target.value)}
                      />
                    </Field>
                  </div>
                </details>
              </>
            ) : (
              <>
                <FieldRow>
                  <Field label="Code" htmlFor="code" hint="Made from the name if blank">
                    <Input
                      id="code"
                      value={values.code}
                      placeholder="KZ-ZSN-PRO-2"
                      className="tabular"
                      onChange={(event) => set('code', event.target.value.toUpperCase())}
                    />
                  </Field>
                  <Field label="Slug" htmlFor="slug" hint="Shop address, made from the name">
                    <Input
                      id="slug"
                      value={values.slug}
                      placeholder="kz-zsn-pro-2"
                      className="tabular"
                      onChange={(event) => {
                        setSlugTouched(true);
                        set('slug', slugify(event.target.value));
                      }}
                    />
                  </Field>
                </FieldRow>
                <Field label="Brand" htmlFor="brand" hint="Actual manufacturer, not supplier">
                  <Combobox
                    id="brand"
                    options={brandList.map((brand) => ({
                      value: brand.id,
                      label: brand.label,
                    }))}
                    value={values.brandId}
                    onChange={(value) => set('brandId', value)}
                    placeholder="No brand"
                    createLabel="Add brand"
                    onCreate={(name) =>
                      createInlineBrand.execute({ name, slug: slugify(name), active: true })
                    }
                  />
                </Field>

                <FieldRow>
                  <Field label="Category" htmlFor="category">
                    <Combobox
                      id="category"
                      options={categoryList.map((c) => ({ value: c.id, label: c.label }))}
                      value={values.categoryId}
                      onChange={(value) => set('categoryId', value)}
                      placeholder="Uncategorised"
                      createLabel="Add category"
                      onCreate={(name) =>
                        createInlineCategory.execute({ name, slug: slugify(name) })
                      }
                    />
                  </Field>
                  <Field label="Supplier" htmlFor="supplier">
                    <Combobox
                      id="supplier"
                      options={supplierList.map((s) => ({ value: s.id, label: s.label }))}
                      value={values.supplierId}
                      onChange={(value) => set('supplierId', value)}
                      placeholder="No supplier"
                      createLabel="Add supplier"
                      onCreate={(name) => createInlineSupplier.execute({ name, kind: 'other' })}
                    />
                  </Field>
                </FieldRow>

                <Field label="Source URL" htmlFor="sourceUrl" hint="Where it is bought">
                  <Input
                    id="sourceUrl"
                    type="url"
                    value={values.sourceUrl}
                    placeholder="https://"
                    onChange={(event) => set('sourceUrl', event.target.value)}
                  />
                </Field>
              </>
            )}
          </div>
        </Surface>

        <Surface id="variants" className="scroll-mt-32">
          <SurfaceHeader
            title={quick ? 'Price and options' : 'Variants'}
            hint={
              quick
                ? `Sell price in ${catalog.srdPrices ? 'USD or SRD' : 'US$'}. Add options for each tuning, connector or colour.`
                : 'What is stocked and sold. One per colour, size or pack.'
            }
            action={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setValues((current) => ({
                    ...current,
                    variants: [...current.variants, blankVariant()],
                  }))
                }
              >
                <Plus className="size-3.5" /> {quick ? 'Add option' : 'Add variant'}
              </Button>
            }
          />
          {quick ? null : (
            <p className="border-line-subtle border-b px-4 py-2.5 text-[12px] text-ink-3">
              <span className="text-ink">Sell</span> is the price customers pay (US$).{' '}
              <span className="text-ink">List cost</span> is the supplier&rsquo;s price, used
              for margin until stock is received at a real landed cost. Fields marked{' '}
              <span className="text-negative">*</span> are required.
            </p>
          )}
          <div className="divide-y divide-line-subtle">
            {values.variants.map((variant, index) => (
              <div
                key={variant.key}
                className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_110px_100px_120px]"
              >
                <Field
                  label="Option"
                  required
                  labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                  htmlFor={`vname-${index}`}
                >
                  <Input
                    id={`vname-${index}`}
                    value={variant.name}
                    required
                    placeholder="Black"
                    onChange={(event) => setVariant(variant.key, { name: event.target.value })}
                  />
                </Field>
                <Field
                  label="SKU"
                  required={skuRequired}
                  labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                  htmlFor={`vsku-${index}`}
                >
                  <Input
                    id={`vsku-${index}`}
                    value={variant.sku}
                    required={skuRequired && !variant.id}
                    className="tabular"
                    placeholder={
                      skuRequired
                        ? 'KZ-ZSN-PRO-2-BLK'
                        : variant.id
                          ? 'Unchanged'
                          : 'Made for you'
                    }
                    onChange={(event) =>
                      setVariant(variant.key, { sku: event.target.value.toUpperCase() })
                    }
                  />
                </Field>
                <Field
                  label={
                    catalog.srdPrices || variant.priceCurrency === 'SRD'
                      ? 'Sell price'
                      : 'Sell (USD)'
                  }
                  labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                  htmlFor={`vprice-${index}`}
                >
                  <div className="flex gap-1">
                    {catalog.srdPrices || variant.priceCurrency === 'SRD' ? (
                      <Select
                        aria-label="Currency of the sell price"
                        className="w-[88px] shrink-0"
                        value={variant.priceCurrency}
                        onChange={(event) =>
                          setVariant(variant.key, {
                            priceCurrency: event.target.value as 'USD' | 'SRD',
                          })
                        }
                      >
                        <option value="USD">USD</option>
                        <option value="SRD">SRD</option>
                      </Select>
                    ) : null}
                    <Input
                      id={`vprice-${index}`}
                      numeric
                      inputMode="decimal"
                      placeholder="0.00"
                      value={variant.listPrice}
                      onChange={(event) =>
                        setVariant(variant.key, { listPrice: event.target.value })
                      }
                    />
                  </div>
                  <PricePreview
                    amount={variant.listPrice}
                    currency={variant.priceCurrency}
                    rateMicros={rateMicros}
                    show={catalog.srdPrices || variant.priceCurrency === 'SRD'}
                  />
                </Field>
                {catalog.optionAttributes.length > 0 ? (
                  <div className="grid gap-2 sm:col-span-6 sm:grid-cols-4">
                    {catalog.optionAttributes.map((attributeName) => (
                      <Field
                        key={attributeName}
                        label={attributeName}
                        htmlFor={`vattr-${index}-${attributeName}`}
                      >
                        <Input
                          id={`vattr-${index}-${attributeName}`}
                          value={attributeValue(variant, attributeName)}
                          placeholder="Optional"
                          onChange={(event) =>
                            setVariant(variant.key, {
                              attributes: withAttribute(
                                variant.attributes,
                                attributeName,
                                event.target.value,
                              ),
                            })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                ) : null}
                {quick ? null : (
                  <>
                    {' '}
                    <Field
                      label="Barcode"
                      labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                      htmlFor={`vbarcode-${index}`}
                    >
                      <Input
                        id={`vbarcode-${index}`}
                        value={variant.barcode}
                        placeholder="Optional"
                        onChange={(event) =>
                          setVariant(variant.key, { barcode: event.target.value })
                        }
                      />
                    </Field>
                    <Field
                      label="List cost"
                      labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                      htmlFor={`vcost-${index}`}
                    >
                      <Input
                        id={`vcost-${index}`}
                        numeric
                        inputMode="decimal"
                        placeholder="0.00"
                        value={variant.referenceCost}
                        onChange={(event) =>
                          setVariant(variant.key, { referenceCost: event.target.value })
                        }
                      />
                    </Field>
                    <Field
                      label="Weight (g)"
                      labelClassName={index > 0 ? 'sm:sr-only' : undefined}
                      htmlFor={`vweight-${index}`}
                    >
                      <Input
                        id={`vweight-${index}`}
                        numeric
                        inputMode="numeric"
                        placeholder="0"
                        value={variant.weightGrams}
                        onChange={(event) =>
                          setVariant(variant.key, { weightGrams: event.target.value })
                        }
                      />
                    </Field>
                    <label className="flex min-h-11 items-center gap-2 whitespace-nowrap text-[12px] text-ink-3 sm:col-start-6 sm:row-start-2 sm:min-h-0 sm:items-end sm:pb-1 sm:text-[11px]">
                      <input
                        type="checkbox"
                        checked={variant.isStrategic}
                        onChange={(event) =>
                          setVariant(variant.key, { isStrategic: event.target.checked })
                        }
                        className="mt-0.5 size-4 shrink-0 accent-[var(--nx-accent)]"
                      />
                      Strategic stock
                    </label>
                  </>
                )}
                {/* Default, reorder and remove only mean something once there are two options. */}
                {values.variants.length > 1 ? (
                  <>
                    <label className="flex min-h-11 items-center gap-2 text-[12px] text-ink-3 sm:min-h-0 sm:items-end sm:pb-1 sm:text-[11px]">
                      <input
                        type="radio"
                        name="default-variant"
                        checked={variant.isDefault}
                        onChange={() =>
                          setValues((current) => ({
                            ...current,
                            variants: current.variants.map((item) => ({
                              ...item,
                              isDefault: item.key === variant.key,
                            })),
                          }))
                        }
                        className="mt-0.5 size-4 shrink-0 accent-[var(--nx-accent)]"
                      />{' '}
                      Default
                    </label>
                    <div className="flex items-end gap-0.5 pb-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Move ${variant.name || 'variant'} earlier`}
                        disabled={index === 0}
                        onClick={() =>
                          setValues((current) => {
                            const next = [...current.variants];
                            [next[index - 1], next[index]] = [
                              next[index] as VariantRow,
                              next[index - 1] as VariantRow,
                            ];
                            return { ...current, variants: next };
                          })
                        }
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Move ${variant.name || 'variant'} later`}
                        disabled={index === values.variants.length - 1}
                        onClick={() =>
                          setValues((current) => {
                            const next = [...current.variants];
                            [next[index], next[index + 1]] = [
                              next[index + 1] as VariantRow,
                              next[index] as VariantRow,
                            ];
                            return { ...current, variants: next };
                          })
                        }
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove variant"
                        disabled={values.variants.length === 1}
                        onClick={() =>
                          setValues((current) => ({
                            ...current,
                            variants: current.variants.filter((v) => v.key !== variant.key),
                          }))
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </>
                ) : null}
                {quick ? (
                  <details className="rounded-control border border-line-subtle px-3 py-2 sm:col-span-6">
                    <summary className="cursor-pointer text-[12.5px] text-ink-3">
                      Advanced for this option: barcode, cost, weight, attributes
                    </summary>
                    <div className="mt-3 grid gap-2 sm:grid-cols-4">
                      <Field label="Barcode" htmlFor={`vbarcode-${index}`}>
                        <Input
                          id={`vbarcode-${index}`}
                          value={variant.barcode}
                          placeholder="Optional"
                          onChange={(event) =>
                            setVariant(variant.key, { barcode: event.target.value })
                          }
                        />
                      </Field>
                      <Field label="List cost" htmlFor={`vcost-${index}`}>
                        <Input
                          id={`vcost-${index}`}
                          numeric
                          inputMode="decimal"
                          placeholder="0.00"
                          value={variant.referenceCost}
                          onChange={(event) =>
                            setVariant(variant.key, { referenceCost: event.target.value })
                          }
                        />
                      </Field>
                      <Field label="Weight (g)" htmlFor={`vweight-${index}`}>
                        <Input
                          id={`vweight-${index}`}
                          numeric
                          inputMode="numeric"
                          placeholder="0"
                          value={variant.weightGrams}
                          onChange={(event) =>
                            setVariant(variant.key, { weightGrams: event.target.value })
                          }
                        />
                      </Field>
                      <label className="flex min-h-11 items-center gap-2 whitespace-nowrap text-[12px] text-ink-3 sm:min-h-0 sm:items-end sm:pb-1 sm:text-[11px]">
                        <input
                          type="checkbox"
                          checked={variant.isStrategic}
                          onChange={(event) =>
                            setVariant(variant.key, { isStrategic: event.target.checked })
                          }
                          className="mt-0.5 size-4 shrink-0 accent-[var(--nx-accent)]"
                        />
                        Strategic stock
                      </label>
                      <div className="sm:col-span-3">
                        <p className="mb-1 text-[11px] text-ink-4">Attributes</p>
                        {variant.attributes.map((attribute, attributeIndex) =>
                          configuredAttributes.has(
                            attribute.key.trim().toLowerCase(),
                          ) ? null : (
                            <div key={attribute.id} className="mb-1 flex gap-1">
                              <Input
                                value={attribute.key}
                                placeholder="colour"
                                onChange={(event) =>
                                  setVariant(variant.key, {
                                    attributes: variant.attributes.map((item, i) =>
                                      i === attributeIndex
                                        ? { ...item, key: event.target.value }
                                        : item,
                                    ),
                                  })
                                }
                              />
                              <Input
                                value={attribute.value}
                                placeholder="Black"
                                onChange={(event) =>
                                  setVariant(variant.key, {
                                    attributes: variant.attributes.map((item, i) =>
                                      i === attributeIndex
                                        ? { ...item, value: event.target.value }
                                        : item,
                                    ),
                                  })
                                }
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Remove attribute"
                                onClick={() =>
                                  setVariant(variant.key, {
                                    attributes: variant.attributes.filter(
                                      (_, i) => i !== attributeIndex,
                                    ),
                                  })
                                }
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </div>
                          ),
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setVariant(variant.key, {
                              attributes: [
                                ...variant.attributes,
                                { id: crypto.randomUUID(), key: '', value: '' },
                              ],
                            })
                          }
                        >
                          Add attribute
                        </Button>
                      </div>
                    </div>
                  </details>
                ) : (
                  <>
                    <div className="sm:col-span-3">
                      <p className="mb-1 text-[11px] text-ink-4">Attributes</p>
                      {variant.attributes.map((attribute, attributeIndex) =>
                        configuredAttributes.has(attribute.key.trim().toLowerCase()) ? null : (
                          <div key={attribute.id} className="mb-1 flex gap-1">
                            <Input
                              value={attribute.key}
                              placeholder="colour"
                              onChange={(event) =>
                                setVariant(variant.key, {
                                  attributes: variant.attributes.map((item, i) =>
                                    i === attributeIndex
                                      ? { ...item, key: event.target.value }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <Input
                              value={attribute.value}
                              placeholder="Black"
                              onChange={(event) =>
                                setVariant(variant.key, {
                                  attributes: variant.attributes.map((item, i) =>
                                    i === attributeIndex
                                      ? { ...item, value: event.target.value }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Remove attribute"
                              onClick={() =>
                                setVariant(variant.key, {
                                  attributes: variant.attributes.filter(
                                    (_, i) => i !== attributeIndex,
                                  ),
                                })
                              }
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </div>
                        ),
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setVariant(variant.key, {
                            attributes: [
                              ...variant.attributes,
                              { id: crypto.randomUUID(), key: '', value: '' },
                            ],
                          })
                        }
                      >
                        Add attribute
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          <p className="border-line-subtle border-t px-4 py-2.5 text-[11px] text-ink-4 leading-relaxed">
            List cost is the supplier&rsquo;s asking price, kept for reference only. Stock is
            always valued at what a purchase order actually paid, freight included.
          </p>
        </Surface>

        <Surface>
          <SurfaceHeader title="Catalog" hint="Used by the public storefront" />
          <CatalogBody collapsed={quick}>
            <Field label="Summary" htmlFor="summary" hint="One line">
              <Input
                id="summary"
                value={values.summary}
                placeholder="One line a customer reads first"
                onChange={(event) => set('summary', event.target.value)}
              />
            </Field>
            <Field label="Description" htmlFor="description">
              <Textarea
                id="description"
                value={values.description}
                onChange={(event) => set('description', event.target.value)}
              />
            </Field>
            <div className="border-t border-line-subtle pt-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] font-medium text-ink">Specifications</p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    set('specs', [
                      ...values.specs,
                      { rowId: crypto.randomUUID(), key: '', value: '' },
                    ])
                  }
                >
                  Add specification
                </Button>
              </div>
              {values.specs.map((spec, index) => (
                <div key={spec.rowId} className="mb-2 flex gap-2">
                  <Input
                    value={spec.key}
                    aria-label={`Specification ${index + 1} name`}
                    placeholder="e.g. Resolution"
                    onChange={(event) =>
                      set(
                        'specs',
                        values.specs.map((item, i) =>
                          i === index ? { ...item, key: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Input
                    value={spec.value}
                    aria-label={`Specification ${index + 1} value`}
                    placeholder="e.g. 1080p"
                    onChange={(event) =>
                      set(
                        'specs',
                        values.specs.map((item, i) =>
                          i === index ? { ...item, value: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Move specification earlier"
                    disabled={index === 0}
                    onClick={() => {
                      if (index === 0) return;
                      const specs = [...values.specs];
                      const current = specs[index];
                      const previous = specs[index - 1];
                      if (!current || !previous) return;
                      [specs[index - 1], specs[index]] = [current, previous];
                      set('specs', specs);
                    }}
                  >
                    <ArrowUp className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Move specification later"
                    disabled={index === values.specs.length - 1}
                    onClick={() => {
                      if (index === values.specs.length - 1) return;
                      const specs = [...values.specs];
                      const current = specs[index];
                      const next = specs[index + 1];
                      if (!current || !next) return;
                      [specs[index], specs[index + 1]] = [next, current];
                      set('specs', specs);
                    }}
                  >
                    <ArrowDown className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove specification"
                    onClick={() =>
                      set(
                        'specs',
                        values.specs.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
            <FieldRow>
              <Field label="Model number" htmlFor="modelNumber">
                <Input
                  id="modelNumber"
                  value={values.modelNumber}
                  onChange={(event) => set('modelNumber', event.target.value)}
                />
              </Field>
              <Field label="NextX’s take" htmlFor="nextlyTake">
                <Input
                  id="nextlyTake"
                  value={values.nextlyTake}
                  onChange={(event) => set('nextlyTake', event.target.value)}
                />
              </Field>
            </FieldRow>
            <Field label="Key features" htmlFor="keyFeatures" hint="One per line">
              <Textarea
                id="keyFeatures"
                value={values.keyFeatures}
                onChange={(event) => set('keyFeatures', event.target.value)}
              />
            </Field>
            <Field label="Best for" htmlFor="bestFor" hint="One per line">
              <Textarea
                id="bestFor"
                value={values.bestFor}
                onChange={(event) => set('bestFor', event.target.value)}
              />
            </Field>
            <Field label="What’s in the box" htmlFor="boxContents" hint="One item per line">
              <Textarea
                id="boxContents"
                value={values.boxContents}
                onChange={(event) => set('boxContents', event.target.value)}
              />
            </Field>
            <FieldRow>
              <Field label="Platforms" htmlFor="platforms" hint="One per line">
                <Textarea
                  id="platforms"
                  value={values.platforms}
                  placeholder="Amazon Alexa&#10;Google Home"
                  onChange={(event) => set('platforms', event.target.value)}
                />
              </Field>
              <Field label="Protocols" htmlFor="protocols" hint="One per line">
                <Textarea
                  id="protocols"
                  value={values.protocols}
                  placeholder="Wi-Fi&#10;Matter"
                  onChange={(event) => set('protocols', event.target.value)}
                />
              </Field>
            </FieldRow>
            <CompatibilityQuickValues
              label="Common platforms"
              values={COMMON_PLATFORMS}
              selected={values.platforms}
              onSelect={(value) => set('platforms', appendLine(values.platforms, value))}
            />
            <CompatibilityQuickValues
              label="Common protocols"
              values={COMMON_PROTOCOLS}
              selected={values.protocols}
              onSelect={(value) => set('protocols', appendLine(values.protocols, value))}
            />
            <Field label="Ecosystems" htmlFor="ecosystems" hint="One per line">
              <Textarea
                id="ecosystems"
                value={values.ecosystems}
                placeholder="Home Assistant"
                onChange={(event) => set('ecosystems', event.target.value)}
              />
            </Field>
            <details open={smartHomeOpen} className="group border-t border-line-subtle pt-3">
              <summary className="mb-2 flex cursor-pointer list-none items-center justify-between text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                <span>
                  Before you buy: hub, app, Wi-Fi, power, subscription
                  <span className="ml-2 font-normal text-[11px] text-ink-4">
                    Smart-home details; leave closed for audio and watches
                  </span>
                </span>
                <span aria-hidden="true" className="text-ink-4 group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <div className="flex flex-wrap gap-4 text-[12px] text-ink-2">
                <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={values.hubRequired}
                    onChange={(event) => set('hubRequired', event.target.checked)}
                  />{' '}
                  Hub required
                </label>
                <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={values.appRequired}
                    onChange={(event) => set('appRequired', event.target.checked)}
                  />{' '}
                  App required
                </label>
                <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={values.accountRequired}
                    onChange={(event) => set('accountRequired', event.target.checked)}
                  />{' '}
                  Account required
                </label>
                <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={values.wifiRequired}
                    onChange={(event) => set('wifiRequired', event.target.checked)}
                  />{' '}
                  Wi-Fi required
                </label>
                <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={values.neutralWireRequired}
                    onChange={(event) => set('neutralWireRequired', event.target.checked)}
                  />{' '}
                  Neutral wire required
                </label>
              </div>
              <FieldRow>
                <Field label="Hub name" htmlFor="hubName">
                  <Input
                    id="hubName"
                    value={values.hubName}
                    onChange={(event) => set('hubName', event.target.value)}
                  />
                </Field>
                <Field label="App name" htmlFor="appName">
                  <Input
                    id="appName"
                    value={values.appName}
                    onChange={(event) => set('appName', event.target.value)}
                  />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Wi-Fi bands" htmlFor="wifiBands" hint="One per line">
                  <Input
                    id="wifiBands"
                    value={values.wifiBands}
                    onChange={(event) => set('wifiBands', event.target.value)}
                  />
                </Field>
                <Field label="Power" htmlFor="powerSource">
                  <Input
                    id="powerSource"
                    value={values.powerSource}
                    onChange={(event) => set('powerSource', event.target.value)}
                  />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Battery" htmlFor="batteryType">
                  <Input
                    id="batteryType"
                    value={values.batteryType}
                    onChange={(event) => set('batteryType', event.target.value)}
                  />
                </Field>
                <Field label="Subscription" htmlFor="subscription">
                  <Select
                    id="subscription"
                    value={values.subscription}
                    onChange={(event) =>
                      set(
                        'subscription',
                        event.target.value as ProductFormValues['subscription'],
                      )
                    }
                  >
                    <option value="">Not specified</option>
                    <option value="none">None</option>
                    <option value="optional">Optional</option>
                    <option value="required">Required</option>
                  </Select>
                </Field>
              </FieldRow>
              <Field label="Subscription notes" htmlFor="subscriptionNotes">
                <Input
                  id="subscriptionNotes"
                  value={values.subscriptionNotes}
                  onChange={(event) => set('subscriptionNotes', event.target.value)}
                />
              </Field>
              <Field label="Use" htmlFor="indoorOutdoor">
                <Select
                  id="indoorOutdoor"
                  value={values.indoorOutdoor}
                  onChange={(event) =>
                    set(
                      'indoorOutdoor',
                      event.target.value as ProductFormValues['indoorOutdoor'],
                    )
                  }
                >
                  <option value="">Not specified</option>
                  <option value="indoor">Indoor</option>
                  <option value="outdoor">Outdoor</option>
                  <option value="indoor-outdoor">Indoor & outdoor</option>
                </Select>
              </Field>
              <Field label="Installation notes" htmlFor="installationNotes">
                <Textarea
                  id="installationNotes"
                  value={values.installationNotes}
                  onChange={(event) => set('installationNotes', event.target.value)}
                />
              </Field>
              <Field label="Regional notes" htmlFor="regionalNotes">
                <Textarea
                  id="regionalNotes"
                  value={values.regionalNotes}
                  onChange={(event) => set('regionalNotes', event.target.value)}
                />
              </Field>
            </details>
            <div className="border-t border-line-subtle pt-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] font-medium text-ink">Frequently asked questions</p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    set('faqItems', [
                      ...values.faqItems,
                      { key: crypto.randomUUID(), question: '', answer: '' },
                    ])
                  }
                >
                  Add FAQ
                </Button>
              </div>
              {values.faqItems.map((item, index) => (
                <div key={item.key} className="mb-2 flex gap-2">
                  <Input
                    value={item.question}
                    placeholder="Question"
                    onChange={(event) =>
                      set(
                        'faqItems',
                        values.faqItems.map((current, i) =>
                          i === index ? { ...current, question: event.target.value } : current,
                        ),
                      )
                    }
                  />
                  <Input
                    value={item.answer}
                    placeholder="Answer"
                    onChange={(event) =>
                      set(
                        'faqItems',
                        values.faqItems.map((current, i) =>
                          i === index ? { ...current, answer: event.target.value } : current,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove FAQ"
                    onClick={() =>
                      set(
                        'faqItems',
                        values.faqItems.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-4 text-[12px] text-ink-2">
              <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                <input
                  type="checkbox"
                  checked={values.featured}
                  onChange={(event) => set('featured', event.target.checked)}
                />{' '}
                Featured product
              </label>
              <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                <input
                  type="checkbox"
                  checked={values.showWhenOutOfStock}
                  onChange={(event) => set('showWhenOutOfStock', event.target.checked)}
                />{' '}
                Show when sold out
              </label>
              <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                <input
                  type="checkbox"
                  checked={values.restockNotificationsEnabled}
                  onChange={(event) => set('restockNotificationsEnabled', event.target.checked)}
                />{' '}
                Enable restock notification
              </label>
            </div>
            <FieldRow>
              <Field
                label="Featured position"
                htmlFor="featuredPosition"
                hint="Lower appears first"
              >
                <Input
                  id="featuredPosition"
                  numeric
                  inputMode="numeric"
                  value={values.featuredPosition}
                  onChange={(event) => set('featuredPosition', event.target.value)}
                />
              </Field>
              <Field label="New until" htmlFor="newUntil">
                <Input
                  id="newUntil"
                  type="date"
                  value={values.newUntil}
                  onChange={(event) => set('newUntil', event.target.value)}
                />
              </Field>
            </FieldRow>
            <Field label="Internal notes" htmlFor="notes" hint="Never shown publicly">
              <Textarea
                id="notes"
                value={values.notes}
                onChange={(event) => set('notes', event.target.value)}
              />
            </Field>
          </CatalogBody>
        </Surface>
      </div>

      <Surface className="xl:sticky xl:top-20">
        <SurfaceHeader title="Publishing" />
        <div className="space-y-3 p-4">
          <Field label="Status" htmlFor="status">
            <Select
              id="status"
              value={values.status}
              onChange={(event) =>
                set('status', event.target.value as ProductFormValues['status'])
              }
            >
              <option value="draft">Draft — not yet in use</option>
              <option value="active">Active — buy and sell it</option>
              <option value="archived">Archived — keep history, stop using</option>
            </Select>
          </Field>

          <Field
            label="Warranty (months)"
            htmlFor="warrantyMonths"
            hint="0 = none. Expiry counts from the day of sale."
          >
            <Input
              id="warrantyMonths"
              numeric
              inputMode="numeric"
              placeholder="0"
              value={values.warrantyMonths}
              onChange={(event) => set('warrantyMonths', event.target.value)}
            />
          </Field>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-control border border-line bg-inset p-3">
            <input
              type="checkbox"
              checked={values.catalogPublished}
              onChange={(event) => set('catalogPublished', event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--nx-accent)]"
            />
            <span>
              <span className="block text-[13px] text-ink">Show on the catalog</span>
              <span className="mt-0.5 block text-[11px] text-ink-4 leading-relaxed">
                The public storefront reads these same rows. Nothing appears there until this is
                on.
              </span>
            </span>
          </label>
        </div>

        <div className="flex flex-col gap-2 border-line-subtle border-t p-4">
          <SubmitButton pending={isPending} size="lg" className="w-full max-md:hidden">
            {isEdit
              ? 'Save changes'
              : values.status === 'draft'
                ? 'Save as draft'
                : 'Create product'}
          </SubmitButton>
          {dirty ? (
            <p role="status" className="text-[12px] text-warning">
              You have unsaved changes.
            </p>
          ) : null}
          {isEdit ? (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={copy.isPending || dirty}
                title={dirty ? 'Save or discard your changes first' : undefined}
                onClick={() => initial?.id && copy.execute({ id: initial.id })}
              >
                Duplicate as a draft
              </Button>
              <p className="text-[11px] text-ink-4 leading-relaxed">
                A variant you remove is deactivated rather than deleted if it has ever moved
                stock, so past sales keep their history.
              </p>
            </>
          ) : null}
        </div>
      </Surface>
      <ActionBar>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-[13px] text-ink-3">
            {values.name.trim() || (isEdit ? 'This product' : 'New product')}
          </p>
          <SubmitButton
            pending={isPending}
            size="lg"
            className="h-12 shrink-0 px-6 text-[15px]"
          >
            {isEdit
              ? 'Save changes'
              : values.status === 'draft'
                ? 'Save as draft'
                : 'Create product'}
          </SubmitButton>
        </div>
      </ActionBar>
    </form>
  );
}

/**
 * The sell price in the other currency, and which one is fixed (audit 2026-11-30, #3). Never a
 * rounded charge: POS rounds SRD to whole dollars at the counter.
 */
function PricePreview({
  amount,
  currency,
  rateMicros,
  show,
}: {
  amount: string;
  currency: 'USD' | 'SRD';
  rateMicros: number | null;
  show: boolean;
}) {
  if (!show) return null;
  const cents = parseMoneySafe(amount, currency);
  if (cents === null || cents <= 0) return null;
  if (!rateMicros) {
    return (
      <p className="mt-1 text-[11.5px] text-warning">
        No exchange rate yet
        {currency === 'SRD' ? ': record one before saving an SRD price.' : '.'}
      </p>
    );
  }
  const other = otherCurrencyAmount({ currency, amountCents: cents }, rateMicros);
  return (
    <p className="tabular mt-1 text-[11.5px] text-ink-4">
      {currency} fixed · ≈ {formatMoney(other.amountCents, other.currency)} at{' '}
      {formatRate(rateMicros, 2)}
    </p>
  );
}

function parseMoneySafe(value: string, currency: 'USD' | 'SRD'): number | null {
  try {
    return value.trim() === '' ? null : parseMoney(value, currency);
  } catch {
    return null;
  }
}

/** An option's value for a configured field (matched without regard to case). */
function attributeValue(variant: VariantRow, name: string): string {
  const wanted = name.trim().toLowerCase();
  return variant.attributes.find((row) => row.key.trim().toLowerCase() === wanted)?.value ?? '';
}

/** Set, add or clear one configured field in an option's attribute rows. */
function withAttribute(rows: AttributeRow[], name: string, value: string): AttributeRow[] {
  const wanted = name.trim().toLowerCase();
  const exists = rows.some((row) => row.key.trim().toLowerCase() === wanted);
  if (!exists) {
    return value ? [...rows, { id: crypto.randomUUID(), key: name, value }] : rows;
  }
  return value
    ? rows.map((row) => (row.key.trim().toLowerCase() === wanted ? { ...row, value } : row))
    : rows.filter((row) => row.key.trim().toLowerCase() !== wanted);
}

/** The shop copy: in view by default, folded away under quick entry (still saved either way). */
function CatalogBody({
  collapsed,
  children,
}: {
  collapsed: boolean;
  children: React.ReactNode;
}) {
  if (!collapsed) return <div className="space-y-3 p-4">{children}</div>;
  return (
    <details className="group">
      <summary className="cursor-pointer px-4 py-3 text-[13px] text-ink-2">
        Advanced: shop description, specifications, FAQ and merchandising
      </summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}

function CompatibilityQuickValues({
  label,
  values,
  selected,
  onSelect,
}: {
  label: string;
  values: string[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const selectedValues = new Set(toLines(selected));
  return (
    <div>
      <p className="mb-1.5 text-[11px] text-ink-4">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((value) => (
          <button
            key={value}
            type="button"
            disabled={selectedValues.has(value)}
            onClick={() => onSelect(value)}
            className="min-h-11 rounded-control border border-line px-3 text-[13px] text-ink-3 transition-colors sm:min-h-0 sm:px-2 sm:py-1 sm:text-[11px] hover:border-accent hover:text-accent disabled:cursor-default disabled:border-accent disabled:bg-accent-soft disabled:text-accent"
          >
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}
