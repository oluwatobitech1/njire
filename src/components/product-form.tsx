"use client";

import { useContext, useState } from "react";
import { Context, Field, FieldError, Form, Submit, TextArea, type FormState } from "./form";
import { inputClass, quietButtonClass } from "./styles";

type Size = { name: string; stock: string };
type Product = { name: string; category: string; description: string; price: string; lowestPrice: string; active: boolean; sizes: Size[] };
type Props = { action: (state: FormState, form: FormData) => Promise<FormState>; product?: Product };

export function ProductForm({ action, product }: Props) {
  return (
    <Form action={action} className="max-w-xl">
      <Field label="Product name" name="name" defaultValue={product?.name} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (₦)" name="price" inputMode="decimal" defaultValue={product?.price} />
        <Field label="Lowest price (₦)" name="lowestPrice" inputMode="decimal" hint="Never shown to customers" defaultValue={product?.lowestPrice} />
      </div>
      <Sizes initial={product?.sizes ?? [{ name: "", stock: "" }]} />
      <Field label="Category (optional)" name="category" defaultValue={product?.category} />
      <TextArea
        label="Description (optional)"
        name="description"
        hint="Fabric, colours, fit: anything customers often ask about."
        defaultValue={product?.description}
      />
      {product && <Visible initial={product.active} />}
      <Submit>Save product</Submit>
    </Form>
  );
}

function Visible({ initial }: { initial: boolean }) {
  const [active, setActive] = useState(initial);
  return (
    <label className="flex items-center gap-3">
      <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-5 accent-brand" />
      <input type="hidden" name="active" value={active ? "yes" : "no"} />
      Agent can sell this product
    </label>
  );
}

function Sizes({ initial }: { initial: Size[] }) {
  const [sizes, setSizes] = useState(initial);
  const { errors } = useContext(Context);
  const change = (index: number, part: Partial<Size>) => setSizes(sizes.map((s, i) => (i === index ? { ...s, ...part } : s)));
  return (
    <fieldset>
      <legend className="font-medium">Sizes and stock</legend>
      <p className="mt-1 text-sm text-muted">No sizes? Leave the name empty. Leave stock empty if you do not count it.</p>
      <input type="hidden" name="sizes" value={JSON.stringify(sizes)} />
      <div className="mt-3 space-y-2">
        {sizes.map((size, index) => (
          <div key={index} className="flex gap-2">
            <input
              aria-label={`Size ${index + 1} name`}
              placeholder="Size, like M"
              value={size.name}
              onChange={(e) => change(index, { name: e.target.value })}
              className={inputClass}
            />
            <input
              aria-label={`Size ${index + 1} stock`}
              placeholder="In stock"
              inputMode="numeric"
              value={size.stock}
              onChange={(e) => change(index, { stock: e.target.value })}
              className={`${inputClass} max-w-28`}
            />
            {sizes.length > 1 && (
              <button
                type="button"
                aria-label={`Remove size ${index + 1}`}
                onClick={() => setSizes(sizes.filter((_, i) => i !== index))}
                className="px-2 text-sm text-muted hover:text-danger"
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
      {errors?.sizes && <FieldError name="sizes" />}
      <button type="button" onClick={() => setSizes([...sizes, { name: "", stock: "" }])} className={`${quietButtonClass} mt-3 py-1.5`}>
        Add a size
      </button>
    </fieldset>
  );
}
