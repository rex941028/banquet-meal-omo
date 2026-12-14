'use client';
import { useActionState, useEffect, useState } from 'react';
import type { Product } from '@/types/domain';
import { createProduct, saveProduct, type FormState } from '@/app/actions/admin';
import { evaluatePublishReadiness, LABEL_FIELDS, splitList } from '@/lib/products/label';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';
import { ProductVisual } from '@/components/common/product-visual';
import { IconCheck } from '@/components/common/icons';

const EMPTY_PRODUCT: Product = {
  id: '',
  slug: '',
  name: '',
  category: '主菜',
  description: '',
  price: 0,
  servings: '4 人份',
  netWeightG: null,
  ingredients: [],
  allergens: [],
  storage: '冷凍 −18°C 以下保存',
  shelfLifeDays: null,
  heating: [],
  tone: '#8E3B2A',
  imageUrl: null,
  status: 'draft',
  isActive: false,
};

/** US-2.3 / US-8.3 / 31.8 #38: the publish button stays disabled until labels, price > 0, and sellable stock are ready. */
export function ProductForm({
  product,
  mode = 'edit',
  availableStock = 0,
}: {
  product?: Product;
  mode?: 'edit' | 'create';
  availableStock?: number;
}) {
  const target = product ?? EMPTY_PRODUCT;
  const isCreate = mode === 'create';
  const [state, action] = useActionState<FormState, FormData>(isCreate ? createProduct : saveProduct, null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState<string>(isCreate ? '' : String(target.price));
  const [label, setLabel] = useState({
    ingredients: target.ingredients.join('、'),
    allergens: target.allergens.join('、'),
    netWeightG: target.netWeightG?.toString() ?? '',
    storage: target.storage,
    shelfLifeDays: target.shelfLifeDays?.toString() ?? '',
  });

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parsedPrice = priceInput.trim() === '' ? 0 : Number(priceInput);
  const readiness = evaluatePublishReadiness(
    {
      price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      ingredients: splitList(label.ingredients),
      allergens: splitList(label.allergens),
      netWeightG: label.netWeightG ? Number(label.netWeightG) : null,
      storage: label.storage,
      shelfLifeDays: label.shelfLifeDays ? Number(label.shelfLifeDays) : null,
    },
    isCreate ? 0 : availableStock,
  );
  const missing = readiness.missingLabels;
  const missingTotal = missing.length + (readiness.invalidPrice ? 1 : 0) + (readiness.noStock ? 1 : 0);
  const set = (k: keyof typeof label) => (e: React.ChangeEvent<HTMLInputElement>) => setLabel((s) => ({ ...s, [k]: e.target.value }));

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  };

  return (
    <form action={action} className="flex flex-col gap-5">
      {!isCreate ? <input type="hidden" name="slug" value={target.slug} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-bold">
          {isCreate ? '新增商品' : target.name}
          <Badge tone={target.isActive ? 'success' : readiness.canPublish ? 'warning' : 'neutral'}>
            {target.isActive ? '上架中' : readiness.canPublish ? '可上架' : missing.length ? '草稿' : '待補齊'}
          </Badge>
        </h1>
        <div className="flex gap-2">
          <SubmitButton variant="secondary" name="intent" value="save" pendingText={isCreate ? '建立中…' : '儲存中…'}>
            {isCreate ? (missing.length ? '建立草稿' : '建立商品') : '儲存'}
          </SubmitButton>
          {!target.isActive && !isCreate ? (
            <SubmitButton name="intent" value="publish" disabled={!readiness.canPublish} pendingText="上架中…">
              {missingTotal ? `上架（還缺 ${missingTotal} 項）` : '儲存並上架'}
            </SubmitButton>
          ) : null}
        </div>
      </div>
      {state ? <Notice tone={state.ok ? 'success' : 'danger'}>{state.message}</Notice> : null}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <section className="flex min-w-0 flex-1 flex-col gap-4 rounded-[14px] border border-border bg-card p-6">
          <h2 className="text-lg font-bold">商品照片</h2>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="aspect-[4/3] w-44 shrink-0 overflow-hidden rounded-xl border border-border">
              <ProductVisual product={{ name: target.name || '新商品', tone: target.tone, imageUrl: previewUrl ?? target.imageUrl }} />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="image">上傳菜色圖片</Label>
              <input
                id="image"
                name="image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onFileChange}
                className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border file:border-input file:bg-card file:px-3 file:py-2 file:text-sm file:font-bold file:text-foreground hover:file:bg-subtle"
              />
              <p className="text-[13px] text-muted">支援 JPG、PNG、WebP，檔案大小上限 4 MB；未選擇新檔案則維持原圖。</p>
            </div>
          </div>

          <h2 className="mt-2 text-lg font-bold">基本資料</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isCreate ? (
              <div className="sm:col-span-2">
                <Label htmlFor="slug">商品代碼（網址用，僅限小寫英文、數字與連字號）</Label>
                <Input id="slug" name="slug" placeholder="例如 ba-bao-fan" pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
              </div>
            ) : null}
            <div>
              <Label htmlFor="name">商品名稱</Label>
              <Input id="name" name="name" defaultValue={target.name} placeholder="例如 古早味八寶飯" required />
            </div>
            <div>
              <Label htmlFor="price">售價（新台幣，整數）</Label>
              <Input
                id="price"
                name="price"
                inputMode="numeric"
                pattern="\d+"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="例如 480"
                required
              />
            </div>
            <div>
              <Label htmlFor="servings">份量</Label>
              <Input id="servings" name="servings" defaultValue={target.servings} placeholder="例如 4 人份" />
            </div>
            <div>
              <Label htmlFor="category">分類</Label>
              <Select id="category" name="category" defaultValue={target.category}>
                {['湯品', '主食', '主菜', '甜點'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="description">商品介紹</Label>
              <Textarea id="description" name="description" defaultValue={target.description} placeholder="介紹菜色特色與口感" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="heating">加熱方式（一行一個步驟）</Label>
              <Textarea id="heating" name="heating" defaultValue={target.heating.join('\n')} placeholder={'冷藏解凍 8 小時\n倒入鍋中小火加熱至沸騰'} />
            </div>
          </div>
          <h2 className="mt-2 text-lg font-bold">食品標示（必填）</h2>
          {LABEL_FIELDS.map((f) => {
            const empty = missing.includes(f.key);
            const numeric = f.key === 'netWeightG' || f.key === 'shelfLifeDays';
            return (
              <div key={f.key}>
                <Label htmlFor={f.key} className="text-foreground">
                  {f.label}
                </Label>
                <Input
                  id={f.key}
                  name={f.key}
                  value={label[f.key]}
                  onChange={set(f.key)}
                  placeholder={f.hint}
                  inputMode={numeric ? 'numeric' : undefined}
                  aria-invalid={empty}
                  aria-describedby={empty ? `${f.key}-hint` : undefined}
                />
                {empty ? (
                  <p id={`${f.key}-hint`} className="mt-1 text-[13px] text-primary-hover">
                    必填：{f.hint}
                  </p>
                ) : null}
              </div>
            );
          })}
        </section>
        <aside className="flex flex-col gap-3 rounded-[14px] border border-border bg-card p-5 lg:w-72">
          <h2 className="font-bold">上架檢查</h2>
          <p className="text-sm text-muted">
            {isCreate
              ? '新建商品尚無批號庫存；請先建立草稿，再至「庫存與批號」入庫後即可上架。'
              : '全部打勾才能上架；商品頁會原文顯示食品標示。'}
          </p>
          <ul className="flex flex-col gap-2">
            {LABEL_FIELDS.map((f) => {
              const ok = !missing.includes(f.key);
              return (
                <li key={f.key} className="flex min-h-8 items-center gap-2.5">
                  {ok ? (
                    <span className="flex size-[22px] items-center justify-center rounded-full bg-success text-white">
                      <IconCheck size={14} />
                    </span>
                  ) : (
                    <span className="flex size-[22px] items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-hover" aria-hidden="true">
                      !
                    </span>
                  )}
                  <span>{f.label}</span>
                  <span className={`ml-auto text-[13px] ${ok ? 'text-success' : 'text-primary-hover'}`}>{ok ? '已填' : '未填'}</span>
                </li>
              );
            })}
            {[
              { key: 'price', label: '售價大於 NT$0', ok: !readiness.invalidPrice, yes: '有效', no: '無效' },
              { key: 'stock', label: '未過期可售庫存', ok: !readiness.noStock, yes: `剩 ${availableStock} 份`, no: '零庫存' },
            ].map((item) => (
              <li key={item.key} className="flex min-h-8 items-center gap-2.5 border-t border-border/60 pt-1.5">
                {item.ok ? (
                  <span className="flex size-[22px] items-center justify-center rounded-full bg-success text-white">
                    <IconCheck size={14} />
                  </span>
                ) : (
                  <span className="flex size-[22px] items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-hover" aria-hidden="true">
                    !
                  </span>
                )}
                <span>{item.label}</span>
                <span className={`ml-auto text-[13px] ${item.ok ? 'text-success' : 'text-primary-hover'}`}>{item.ok ? item.yes : item.no}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </form>
  );
}
