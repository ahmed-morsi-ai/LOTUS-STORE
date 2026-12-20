"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  deleteMediaAction,
  listMediaAssetsAction,
  updateMediaAltAction,
  uploadMediaAction,
} from "@/modules/admin/actions";
import {
  mediaMimeSchema,
  MEDIA_PAGE_SIZE,
  type MediaAsset,
  type MediaMimeType,
} from "@/modules/admin/media-contract";

const mimeOptions: readonly MediaMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
];

type MediaLibraryManagerProps = Readonly<{
  locale: AdminLocale;
  initialAssets: MediaAsset[];
  initialHasMore: boolean;
}>;

export function MediaLibraryManager({
  locale,
  initialAssets,
  initialHasMore,
}: MediaLibraryManagerProps) {
  const translate = useTranslations("Admin.Media");
  const router = useRouter();
  const [assets, setAssets] = useState(initialAssets);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [query, setQuery] = useState("");
  const [mimeType, setMimeType] = useState<MediaMimeType | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isFilteredView, setIsFilteredView] = useState(false);

  async function refresh(nextPage = 0, nextQuery = query, nextMime = mimeType) {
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

  async function upload(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await uploadMediaAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("uploadSuccess"));
    await refresh(0);
    router.refresh();
  }

  async function updateAlt(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await updateMediaAltAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("saveSuccess"));
    await refresh(page);
    router.refresh();
  }

  async function removeAsset(asset: MediaAsset) {
    if (!window.confirm(translate("confirmDelete"))) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await deleteMediaAction(locale, asset.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("deleteSuccess"));
    await refresh(page);
    router.refresh();
  }

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(translate("copySuccess"));
    } catch {
      setMessage(translate("copyFailed"));
    }
  }

  const formatBytes = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG").format(value);

  return (
    <div className="admin-resource-manager">
      <form
        className="media-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          void refresh(0, query, mimeType);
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
        <button className="admin-button" type="submit" disabled={busy}>
          {translate("search")}
        </button>
      </form>

      <form className="media-upload-form" action={upload}>
        <h2>{translate("uploadTitle")}</h2>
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

      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}

      {assets.length === 0 && !busy ? (
        <p className="admin-empty-state">
          {translate(isFilteredView ? "emptyFiltered" : "empty")}
        </p>
      ) : assets.length > 0 ? (
        <ul className="media-library-grid">
          {assets.map((asset) => (
            <li className="media-library-card" key={asset.id}>
              <Image
                className="media-library-card__image"
                src={asset.publicUrl}
                alt={locale === "ar" ? asset.altAr : asset.altEn}
                width={480}
                height={320}
                unoptimized
              />
              <dl className="media-library-card__metadata">
                <div>
                  <dt>{translate("originalName")}</dt>
                  <dd><bdi>{asset.originalName}</bdi></dd>
                </div>
                <div>
                  <dt>{translate("mimeType")}</dt>
                  <dd>{translate(`mime_${asset.mimeType}`)}</dd>
                </div>
                <div>
                  <dt>{translate("fileSize")}</dt>
                  <dd>{formatBytes(asset.fileSizeBytes)}</dd>
                </div>
                <div>
                  <dt>{translate("assetId")}</dt>
                  <dd className="media-library-card__id">{asset.id}</dd>
                </div>
              </dl>
              <div className="media-library-card__actions">
                <button
                  className="admin-button admin-button--secondary"
                  type="button"
                  onClick={() => void copyValue(asset.id)}
                >
                  {translate("copyReference")}
                </button>
                <button
                  className="admin-button admin-button--secondary"
                  type="button"
                  onClick={() => void copyValue(asset.publicUrl)}
                >
                  {translate("copyUrl")}
                </button>
              </div>
              <details className="media-library-card__edit">
                <summary>{translate("editAlt")}</summary>
                <form action={updateAlt}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={asset.id} />
                  <label>
                    {translate("altAr")}
                    <input
                      name="alt_ar"
                      defaultValue={asset.altAr}
                      required
                      maxLength={500}
                    />
                  </label>
                  <label>
                    {translate("altEn")}
                    <input
                      name="alt_en"
                      defaultValue={asset.altEn}
                      required
                      maxLength={500}
                    />
                  </label>
                  <button className="admin-button" type="submit" disabled={busy}>
                    {translate("save")}
                  </button>
                </form>
              </details>
              <button
                className="admin-button admin-button--danger media-library-card__delete"
                type="button"
                disabled={busy}
                onClick={() => void removeAsset(asset)}
              >
                {translate("delete")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="media-pagination">
        <button
          type="button"
          className="admin-button admin-button--secondary"
          disabled={busy || page === 0}
          onClick={() => void refresh(page - 1)}
        >
          {translate("previousPage")}
        </button>
        <span>
          {translate("pageNumber", {
            page: new Intl.NumberFormat(
              locale === "ar" ? "ar-EG" : "en-EG",
            ).format(page + 1),
            pageSize: new Intl.NumberFormat(
              locale === "ar" ? "ar-EG" : "en-EG",
            ).format(MEDIA_PAGE_SIZE),
          })}
        </span>
        <button
          type="button"
          className="admin-button admin-button--secondary"
          disabled={busy || !hasMore}
          onClick={() => void refresh(page + 1)}
        >
          {translate("nextPage")}
        </button>
      </div>
    </div>
  );
}
