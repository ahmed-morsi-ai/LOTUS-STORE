"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MediaAssetPicker } from "@/components/admin/media-asset-picker";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  deleteCategoryAction,
  saveCategoryAction,
  toggleCategoryAction,
} from "@/modules/admin/actions";
import type { AdminCategoryView } from "@/modules/admin/catalog-data";
import type { MediaAsset } from "@/modules/admin/media-contract";

type CategoryManagerProps = Readonly<{
  locale: AdminLocale;
  categories: AdminCategoryView[];
}>;

function CategoryEditor({
  locale,
  categories,
  category,
}: Readonly<{
  locale: AdminLocale;
  categories: AdminCategoryView[];
  category?: AdminCategoryView;
}>) {
  const translate = useTranslations("Admin.Categories");
  const router = useRouter();
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(
    category?.image ?? null,
  );
  const [imageAssetId, setImageAssetId] = useState<string | null>(
    category?.image_asset_id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const formId = category ? `category-form-${category.id}` : "category-form-new";

  function chooseAsset(asset: MediaAsset | null) {
    setSelectedAsset(asset);
    setImageAssetId(asset?.id ?? null);
  }

  async function save(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await saveCategoryAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate(category ? "saveSuccess" : "createSuccess"));
    router.refresh();
  }

  async function toggleStatus() {
    if (!category) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await toggleCategoryAction(locale, category.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("statusUpdated"));
    router.refresh();
  }

  async function remove() {
    if (!category || !window.confirm(translate("confirmDelete"))) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await deleteCategoryAction(locale, category.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("deleteSuccess"));
    router.refresh();
  }

  return (
    <details className="admin-entity-editor" open={!category}>
      <summary>
        {category
          ? `${locale === "ar" ? category.name_ar : category.name_en} · ${category.slug}`
          : translate("createTitle")}
      </summary>
      <form id={formId} className="admin-entity-form" action={save}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={category?.id ?? ""} />
        <input
          type="hidden"
          name="image_asset_id"
          value={imageAssetId ?? ""}
        />
        <label>
          {translate("slug")}
          <input
            name="slug"
            defaultValue={category?.slug ?? ""}
            required
            maxLength={160}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            autoComplete="off"
          />
        </label>
        <label>
          {translate("nameAr")}
          <input
            name="name_ar"
            defaultValue={category?.name_ar ?? ""}
            required
            maxLength={160}
          />
        </label>
        <label>
          {translate("nameEn")}
          <input
            name="name_en"
            defaultValue={category?.name_en ?? ""}
            required
            maxLength={160}
          />
        </label>
        <div className="admin-entity-description-row">
          <label>
            {translate("descriptionAr")}
            <textarea
              name="description_ar"
              defaultValue={category?.description_ar ?? ""}
              maxLength={5000}
              rows={3}
            />
          </label>
          <label>
            {translate("descriptionEn")}
            <textarea
              name="description_en"
              defaultValue={category?.description_en ?? ""}
              maxLength={5000}
              rows={3}
            />
          </label>
        </div>
        <label>
          {translate("parent")}
          <select
            name="parent_category_id"
            defaultValue={category?.parent_category_id ?? ""}
          >
            <option value="">{translate("noParent")}</option>
            {categories
              .filter((item) => item.id !== category?.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {locale === "ar" ? item.name_ar : item.name_en}
                </option>
              ))}
          </select>
        </label>
        <label>
          {translate("status")}
          <select name="status" defaultValue={category?.status ?? "draft"}>
            <option value="draft">{translate("draft")}</option>
            <option value="published">{translate("published")}</option>
            <option value="archived">{translate("archived")}</option>
          </select>
        </label>
        <label>
          {translate("sortOrder")}
          <input
            type="number"
            name="sort_order"
            defaultValue={category?.sort_order ?? 0}
            step={1}
          />
        </label>
      </form>
      <div className="admin-field admin-entity-media">
        <span>{translate("image")}</span>
        <MediaAssetPicker
          locale={locale}
          value={imageAssetId}
          selectedAsset={selectedAsset}
          onChange={chooseAsset}
        />
      </div>
      <div className="admin-form-actions">
        <button
          type="submit"
          form={formId}
          className="admin-button"
          disabled={busy}
        >
          {translate(category ? "save" : "create")}
        </button>
        {category && (
          <>
            <button
              type="button"
              className="admin-button admin-button--secondary"
              disabled={busy}
              onClick={() => void toggleStatus()}
            >
              {translate(
                category.status === "published" ? "deactivate" : "activate",
              )}
            </button>
            <button
              type="button"
              className="admin-button admin-button--danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              {translate("delete")}
            </button>
          </>
        )}
      </div>
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </details>
  );
}

export function CategoryManager({
  locale,
  categories,
}: CategoryManagerProps) {
  const translate = useTranslations("Admin.Categories");

  return (
    <div className="admin-resource-manager">
      {categories.length === 0 && (
        <p className="admin-empty-state">{translate("empty")}</p>
      )}
      <CategoryEditor locale={locale} categories={categories} />
      {categories.map((category) => (
        <CategoryEditor
          key={category.id}
          locale={locale}
          categories={categories}
          category={category}
        />
      ))}
    </div>
  );
}
