"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MediaAssetPicker } from "@/components/admin/media-asset-picker";
import type { AdminLocale } from "@/lib/auth/admin";
import type { ProductEditorData } from "@/modules/admin/products-data";
import type { MediaAsset } from "@/modules/admin/media-contract";
import { saveProductGalleryAction } from "@/modules/admin/product-actions";

type GalleryItem = ProductEditorData["gallery"][number];

export function ProductGalleryManager({
  locale,
  productId,
  initialGallery,
}: Readonly<{
  locale: AdminLocale;
  productId: string;
  initialGallery: GalleryItem[];
}>) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const [items, setItems] = useState(initialGallery);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function addAsset(asset: MediaAsset | null) {
    if (!asset || items.some((item) => item.mediaAssetId === asset.id)) {
      if (asset) {
        setMessage(translate("galleryDuplicate"));
      }
      return;
    }
    if (items.length >= 100) {
      setMessage(translate("galleryLimit"));
      return;
    }
    setItems((current) => [
      ...current.map((item, sortOrder) => ({ ...item, sortOrder })),
      {
        mediaAssetId: asset.id,
        sortOrder: current.length,
        isPrimary: current.length === 0,
        asset,
      },
    ]);
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) {
      return;
    }
    setItems((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((item, sortOrder) => ({ ...item, sortOrder }));
    });
  }

  function setPrimary(mediaAssetId: string) {
    setItems((current) =>
      current.map((item) => ({
        ...item,
        isPrimary: item.mediaAssetId === mediaAssetId,
      })),
    );
  }

  function detach(mediaAssetId: string) {
    setItems((current) => {
      const next = current.filter((item) => item.mediaAssetId !== mediaAssetId);
      if (!next.some((item) => item.isPrimary) && next[0]) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next.map((item, sortOrder) => ({ ...item, sortOrder }));
    });
  }

  async function save() {
    setBusy(true);
    setMessage("");
    const result = await saveProductGalleryAction({
      locale,
      productId,
      items: items.map(({ mediaAssetId, sortOrder, isPrimary }) => ({
        mediaAssetId,
        sortOrder,
        isPrimary,
      })),
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("gallerySaved"));
    router.refresh();
  }

  return (
    <section className="admin-product-section admin-product-gallery">
      <header className="admin-product-section__heading">
        <h2>{translate("galleryTitle")}</h2>
        <p>{translate("galleryDescription")}</p>
      </header>
      <MediaAssetPicker
        locale={locale}
        value={null}
        selectedAsset={null}
        onChange={addAsset}
      />
      {items.length === 0 ? (
        <p className="admin-empty-state">{translate("emptyGallery")}</p>
      ) : (
        <ol className="admin-product-gallery__list">
          {items.map((item, index) => (
            <li className="admin-product-gallery__item" key={item.mediaAssetId}>
              <Image
                src={item.asset.publicUrl}
                alt={locale === "ar" ? item.asset.altAr : item.asset.altEn}
                width={160}
                height={120}
                unoptimized
              />
              <div className="admin-product-gallery__content">
                <span>
                  {locale === "ar" ? item.asset.altAr : item.asset.altEn}
                </span>
                {item.isPrimary && (
                  <strong>{translate("primaryImage")}</strong>
                )}
                <div className="admin-form-actions">
                  <button
                    className="admin-button admin-button--secondary"
                    type="button"
                    disabled={busy || index === 0}
                    onClick={() => moveItem(index, -1)}
                  >
                    {translate("moveUp")}
                  </button>
                  <button
                    className="admin-button admin-button--secondary"
                    type="button"
                    disabled={busy || index === items.length - 1}
                    onClick={() => moveItem(index, 1)}
                  >
                    {translate("moveDown")}
                  </button>
                  <button
                    className="admin-button admin-button--secondary"
                    type="button"
                    aria-pressed={item.isPrimary}
                    disabled={busy || item.isPrimary}
                    onClick={() => setPrimary(item.mediaAssetId)}
                  >
                    {translate("makePrimary")}
                  </button>
                  <button
                    className="admin-button admin-button--danger"
                    type="button"
                    disabled={busy}
                    onClick={() => detach(item.mediaAssetId)}
                  >
                    {translate("detachMedia")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
      <button
        className="admin-button"
        type="button"
        disabled={busy}
        onClick={() => void save()}
      >
        {translate("saveGallery")}
      </button>
    </section>
  );
}
