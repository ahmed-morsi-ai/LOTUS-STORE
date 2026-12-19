"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MediaAssetPicker } from "@/components/admin/media-asset-picker";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  deleteCollectionAction,
  saveCollectionAction,
  toggleCollectionAction,
} from "@/modules/admin/actions";
import type { AdminCollectionView } from "@/modules/admin/catalog-data";
import type { MediaAsset } from "@/modules/admin/media-contract";

type CollectionManagerProps = Readonly<{
  locale: AdminLocale;
  collections: AdminCollectionView[];
}>;

function CollectionEditor({
  locale,
  collection,
}: Readonly<{
  locale: AdminLocale;
  collection?: AdminCollectionView;
}>) {
  const translate = useTranslations("Admin.Collections");
  const router = useRouter();
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(
    collection?.image ?? null,
  );
  const [imageAssetId, setImageAssetId] = useState<string | null>(
    collection?.image_asset_id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const formId = collection
    ? `collection-form-${collection.id}`
    : "collection-form-new";

  function chooseAsset(asset: MediaAsset | null) {
    setSelectedAsset(asset);
    setImageAssetId(asset?.id ?? null);
  }

  async function save(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await saveCollectionAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate(collection ? "saveSuccess" : "createSuccess"));
    router.refresh();
  }

  async function toggleStatus() {
    if (!collection) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await toggleCollectionAction(locale, collection.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("statusUpdated"));
    router.refresh();
  }

  async function remove() {
    if (!collection || !window.confirm(translate("confirmDelete"))) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await deleteCollectionAction(locale, collection.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("deleteSuccess"));
    router.refresh();
  }

  return (
    <details className="admin-entity-editor" open={!collection}>
      <summary>
        {collection
          ? `${locale === "ar" ? collection.name_ar : collection.name_en} · ${collection.slug}`
          : translate("createTitle")}
      </summary>
      <form id={formId} className="admin-entity-form" action={save}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={collection?.id ?? ""} />
        <input
          type="hidden"
          name="image_asset_id"
          value={imageAssetId ?? ""}
        />
        <label>
          {translate("slug")}
          <input
            name="slug"
            defaultValue={collection?.slug ?? ""}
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
            defaultValue={collection?.name_ar ?? ""}
            required
            maxLength={240}
          />
        </label>
        <label>
          {translate("nameEn")}
          <input
            name="name_en"
            defaultValue={collection?.name_en ?? ""}
            required
            maxLength={240}
          />
        </label>
        <div className="admin-entity-description-row">
          <label>
            {translate("descriptionAr")}
            <textarea
              name="description_ar"
              defaultValue={collection?.description_ar ?? ""}
              maxLength={5000}
              rows={3}
            />
          </label>
          <label>
            {translate("descriptionEn")}
            <textarea
              name="description_en"
              defaultValue={collection?.description_en ?? ""}
              maxLength={5000}
              rows={3}
            />
          </label>
        </div>
        <label>
          {translate("status")}
          <select name="status" defaultValue={collection?.status ?? "draft"}>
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
            defaultValue={collection?.sort_order ?? 0}
            step={1}
          />
        </label>
        <p className="admin-form-hint">{translate("assignmentPending")}</p>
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
          {translate(collection ? "save" : "create")}
        </button>
        {collection && (
          <>
            <button
              type="button"
              className="admin-button admin-button--secondary"
              disabled={busy}
              onClick={() => void toggleStatus()}
            >
              {translate(
                collection.status === "published"
                  ? "deactivate"
                  : "activate",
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

export function CollectionManager({
  locale,
  collections,
}: CollectionManagerProps) {
  const translate = useTranslations("Admin.Collections");

  return (
    <div className="admin-resource-manager">
      {collections.length === 0 && (
        <p className="admin-empty-state">{translate("empty")}</p>
      )}
      <CollectionEditor locale={locale} />
      {collections.map((collection) => (
        <CollectionEditor
          key={collection.id}
          locale={locale}
          collection={collection}
        />
      ))}
    </div>
  );
}
