"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import type { ProductEditorData } from "@/modules/admin/products-data";
import { saveProductRelationsAction } from "@/modules/admin/product-actions";

export function ProductRelationsManager({
  locale,
  data,
}: Readonly<{
  locale: AdminLocale;
  data: ProductEditorData;
}>) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const [categoryIds, setCategoryIds] = useState(data.categoryIds);
  const [primaryCategoryId, setPrimaryCategoryId] = useState(
    data.primaryCategoryId ?? "",
  );
  const [collectionIds, setCollectionIds] = useState(data.collectionIds);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function toggleCategory(categoryId: string) {
    const removing = categoryIds.includes(categoryId);
    setCategoryIds((current) => {
      return removing
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId];
    });
    if (removing && primaryCategoryId === categoryId) {
      setPrimaryCategoryId(
        categoryIds.find((id) => id !== categoryId) ?? "",
      );
    }
  }

  function toggleCollection(collectionId: string) {
    setCollectionIds((current) =>
      current.includes(collectionId)
        ? current.filter((id) => id !== collectionId)
        : [...current, collectionId],
    );
  }

  async function save(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await saveProductRelationsAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("relationsSaved"));
    router.refresh();
  }

  return (
    <section className="admin-product-section">
      <header className="admin-product-section__heading">
        <h2>{translate("relationsTitle")}</h2>
        <p>{translate("relationsDescription")}</p>
      </header>
      <form className="admin-entity-form" action={save}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="product_id" value={data.product.id} />
        <fieldset>
          <legend>{translate("categories")}</legend>
          {data.categories.length === 0 ? (
            <p className="admin-empty-state">{translate("noCategories")}</p>
          ) : (
            <div className="admin-product-options">
              {data.categories.map((category) => (
                <label key={category.id}>
                  <input
                    type="checkbox"
                    name="category_id"
                    value={category.id}
                    checked={categoryIds.includes(category.id)}
                    onChange={() => toggleCategory(category.id)}
                  />
                  <span>
                    {locale === "ar" ? category.name_ar : category.name_en}
                  </span>
                  {category.status !== "published" && (
                    <small>{translate(category.status)}</small>
                  )}
                </label>
              ))}
            </div>
          )}
          <label>
            {translate("primaryCategory")}
            <select
              name="primary_category_id"
              value={primaryCategoryId}
              onChange={(event) => setPrimaryCategoryId(event.target.value)}
            >
              <option value="">{translate("noPrimaryCategory")}</option>
              {data.categories
                .filter((category) => categoryIds.includes(category.id))
                .map((category) => (
                  <option value={category.id} key={category.id}>
                    {locale === "ar" ? category.name_ar : category.name_en}
                  </option>
                ))}
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>{translate("collections")}</legend>
          {data.collections.length === 0 ? (
            <p className="admin-empty-state">{translate("noCollections")}</p>
          ) : (
            <div className="admin-product-options">
              {data.collections.map((collection) => (
                <label key={collection.id}>
                  <input
                    type="checkbox"
                    name="collection_id"
                    value={collection.id}
                    checked={collectionIds.includes(collection.id)}
                    onChange={() => toggleCollection(collection.id)}
                  />
                  <span>
                    {locale === "ar"
                      ? collection.name_ar
                      : collection.name_en}
                  </span>
                  {collection.status !== "published" && (
                    <small>{translate(collection.status)}</small>
                  )}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        {message && (
          <p className="admin-form-message" role="status" aria-live="polite">
            {message}
          </p>
        )}
        <button className="admin-button" type="submit" disabled={busy}>
          {translate("saveRelations")}
        </button>
      </form>
    </section>
  );
}
