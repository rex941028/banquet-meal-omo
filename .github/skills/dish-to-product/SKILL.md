---
name: dish-to-product
description: Extract banquet dish data or packaging/label photos into staged product records in data/products.json, and enforce US-02.2 (#15) and 31.8 (#38) publishing gates in /admin/products.
---

# Dish to Product Record

## Inputs
- Dish information as text, a recipe/spec sheet, or photos of the packaging and nutrition label (photos preferred for food-labeling accuracy).
- Linked Stories / Issues: **US-02.2 (#15)** (customer product & label view) and **31.8 (#38)** (admin product creation, pricing, and publish/unpublish). Provenance and inspection certificates belong separately to **12.10 (#45)**.

## Steps
1. **Check inputs.** Food-labeling fields must come strictly from the user's verified material. If ingredients, allergens, net weight (`netWeightG`), storage (`storage`), or shelf life (`shelfLifeDays`) are missing or unreadable, list the missing items in zh-TW and ask the user. **Never guess label facts.**
2. **Extract fields** into the staged JSON record format below. `slug` is lowercase kebab-case pinyin or English (e.g. `fo-tiao-qiang`). `price` is an integer in TWD (`> 0`), or `null` if not provided.
3. **Deduplicate** by `slug`: update the existing record in `data/products.json` instead of adding a duplicate.
4. **Write staged JSON** back to `data/products.json` (2-space indentation, UTF-8, valid JSON).
5. **Hand off to `/admin/products` (do not auto-publish):**
   - Creating a product keeps it unpublished (`is_active = false`, stock `0`) until an admin verifies all fields in `/admin/products/new` or `/admin/products/[slug]`, uploads/assigns the product image, and creates at least one non-expired inventory lot in `/admin/inventory`.
   - `status` in `data/products.json` stays `draft` until every mandatory food-labeling field (`netWeightG`, `storage`, `shelfLifeDays`, `ingredients`, `allergens`, matching `lib/products/label.ts`) is filled; only then set `status` to `ready` (`heating` is also recommended).
6. **Report** the saved record, list any `null` fields still required, and remind the team to test publish blocking when food labels are incomplete, price is invalid (`<= 0`), or stock is unset (`0`).

## Record format
```json
{
  "slug": "fo-tiao-qiang",
  "name": "佛跳牆",
  "category": "湯品",
  "price": null,
  "netWeightG": null,
  "servings": null,
  "ingredients": [],
  "allergens": [],
  "storage": "冷凍 −18°C 以下保存",
  "shelfLifeDays": null,
  "heating": [],
  "bestSellerAtVenue": true,
  "status": "draft"
}
```

## Verification Gates (31.8 / #38)
- Incomplete food label → publish blocked (`draft` remains off storefront).
- Invalid price (`<= 0` or non-integer) → rejected by validation.
- Unset / zero sellable stock (`0`) → must not go live as buyable (`is_active = true` / checkout blocked by 31.5).
- Price update or unpublish must NOT mutate `order_items` snapshots on existing orders.
