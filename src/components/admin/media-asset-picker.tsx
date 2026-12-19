"use client";

import Image from "next/image";
import { useState, useRef, useId } from "react";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  listMediaAssetsAction,
  uploadMediaAction,
} from "@/modules/admin/actions";
import {
  mediaMimeSchema,
  type MediaAsset,
  type MediaMimeType,
} from "@/modules/admin/media-contract";

const mimeOptions: readonly MediaMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
];

type MediaAssetPickerProps = Readonly<{
  locale: AdminLocale;
  value: string | null;
  selectedAsset: MediaAsset | null;
  onChange: (asset: MediaAsset | null) => void;
}>;

export function MediaAssetPicker({
  locale,
  value,
  selectedAsset,
  onChange,
}: MediaAssetPickerProps) {
  const translate = useTranslations("Admin.Media");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = `${useId()}-media-picker-title`;
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [query, setQuery] = useState("");
  const [mimeType, setMimeType] = useState<MediaMimeType | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isFilteredView, setIsFilteredView] = useState(false);

  async function loadAssets(nextPage: number, nextQuery = query, nextMime = mimeType) {
    setBusy(true);
    setMessage("");
    const result = await listMediaAssetsAction({
      locale,
      query: nextQuery,
      mimeType: nextMime,
      page: nextPage,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate("loadFailed"));
      return;
    }
    setAssets(result.assets);
    setHasMore(result.hasMore);
    setPage(nextPage);
    setIsFilteredView(
      Boolean(nextQuery.trim() || nextMime || nextPage > 0),
    );
  }

  function openPicker() {
    setMessage("");
    dialogRef.current?.showModal();
    void loadAssets(0);
  }

  function chooseAsset(asset: MediaAsset) {
    onChange(asset);
    dialogRef.current?.close();
  }

  async function uploadInline(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await uploadMediaAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    const uploadedAsset = result.asset;
    if (uploadedAsset) {
      onChange(uploadedAsset);
      setAssets((current) => [uploadedAsset, ...current]);
      setMessage(translate("uploadSuccess"));
    }
  }

  return (
    <div className="media-picker">
      {selectedAsset && value === selectedAsset.id ? (
        <div className="media-picker__selected">
          <Image
            src={selectedAsset.publicUrl}
            alt={locale === "ar" ? selectedAsset.altAr : selectedAsset.altEn}
            width={96}
            height={72}
            unoptimized
          />
          <span>
            {locale === "ar" ? selectedAsset.altAr : selectedAsset.altEn}
          </span>
          <button type="button" onClick={() => onChange(null)}>
            {translate("clearSelection")}
          </button>
        </div>
      ) : (
        <p className="media-picker__empty">{translate("noSelection")}</p>
      )}
      <button type="button" className="admin-button" onClick={openPicker}>
        {translate("chooseAsset")}
      </button>

      <dialog
        ref={dialogRef}
        className="media-picker__dialog"
        aria-labelledby={titleId}
        onClose={() => setMessage("")}
      >
        <div className="media-picker__dialog-inner">
          <div className="media-picker__dialog-heading">
            <h2 id={titleId}>{translate("pickerTitle")}</h2>
            <button
              type="button"
              className="admin-button admin-button--secondary"
              onClick={() => dialogRef.current?.close()}
              aria-label={translate("closePicker")}
            >
              {translate("closePicker")}
            </button>
          </div>
          <form
            className="media-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              void loadAssets(0, query, mimeType);
            }}
          >
            <label>
              {translate("searchLabel")}
              <input
                type="search"
                value={query}
                maxLength={80}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label>
              {translate("mimeFilter")}
              <select
                value={mimeType ?? ""}
                onChange={(event) => {
                  const parsed = mediaMimeSchema.safeParse(event.target.value);
                  setMimeType(parsed.success ? parsed.data : null);
                }}
              >
                <option value="">{translate("allTypes")}</option>
                {mimeOptions.map((type) => (
                  <option value={type} key={type}>
                    {translate(`mime_${type}`)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="admin-button" disabled={busy}>
              {translate("search")}
            </button>
          </form>

          {message && (
            <p className="admin-form-message" role="status" aria-live="polite">
              {message}
            </p>
          )}
          {assets.length === 0 && !busy ? (
            <p className="admin-empty-state">
              {translate(isFilteredView ? "emptyFiltered" : "empty")}
            </p>
          ) : (
            <ul className="media-picker__grid">
              {assets.map((asset) => (
                <li key={asset.id}>
                  <button
                    type="button"
                    className="media-picker__asset"
                    aria-pressed={value === asset.id}
                    onClick={() => chooseAsset(asset)}
                  >
                    <Image
                      src={asset.publicUrl}
                      alt={locale === "ar" ? asset.altAr : asset.altEn}
                      width={180}
                      height={120}
                      unoptimized
                    />
                    <span>
                      {locale === "ar" ? asset.altAr : asset.altEn}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="media-pagination">
            <button
              type="button"
              className="admin-button admin-button--secondary"
              disabled={busy || page === 0}
              onClick={() => void loadAssets(page - 1)}
            >
              {translate("previousPage")}
            </button>
            <button
              type="button"
              className="admin-button admin-button--secondary"
              disabled={busy || !hasMore}
              onClick={() => void loadAssets(page + 1)}
            >
              {translate("nextPage")}
            </button>
          </div>

          <form
            className="media-inline-upload"
            action={uploadInline}
          >
            <h3>{translate("inlineUploadTitle")}</h3>
            <input type="hidden" name="locale" value={locale} />
            <label>
              {translate("fileLabel")}
              <input
                type="file"
                name="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                required
              />
            </label>
            <label>
              {translate("altAr")}
              <input name="alt_ar" required maxLength={500} />
            </label>
            <label>
              {translate("altEn")}
              <input name="alt_en" required maxLength={500} />
            </label>
            <button className="admin-button" type="submit" disabled={busy}>
              {translate("upload")}
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
