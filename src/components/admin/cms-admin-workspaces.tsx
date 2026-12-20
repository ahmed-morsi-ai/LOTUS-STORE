"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import { formatPiasters } from "@/modules/cart/formatting";
import {
  saveHomepageSectionAction,
  deleteHomepageSectionAction,
  saveHomepageBlockAction,
  deleteHomepageBlockAction,
  saveContentPageAction,
  deleteContentPageAction,
  saveFaqAction,
  deleteCmsItemAction,
  saveNavigationAction,
  saveNavigationMenuAction,
  saveSiteSettingsAction,
} from "@/modules/admin/cms-actions";

type Section = {
  id: string;
  section_type: string;
  title_ar: string | null;
  title_en: string | null;
  status: "draft" | "published" | "archived";
  sort_order: number;
};
type Block = {
  id: string;
  block_type: string;
  content: Record<string, unknown>;
  media_asset_id: string | null;
  collection_id: string | null;
  product_id: string | null;
  sort_order: number;
  homepage_section_id?: string;
};
type Page = {
  id: string; slug: string; title_ar: string; title_en: string;
  seo_title_ar: string | null; seo_title_en: string | null;
  seo_description_ar: string | null; seo_description_en: string | null;
  status: "draft" | "published" | "archived"; requires_legal_review: boolean;
};
type Faq = { id: string; question_ar: string; question_en: string; answer_ar: string; answer_en: string; status: "draft" | "published" | "archived"; sort_order: number };
type Trust = { id: string; title_ar: string; title_en: string; description_ar: string | null; description_en: string | null; icon_key: string | null; status: "draft" | "published" | "archived"; sort_order: number };
type Menu = { id: string; menu_key: "primary" | "footer"; status: "draft" | "published" | "archived" };
type NavItem = { id: string; menu_id: string; label_ar: string; label_en: string; href: string; status: "draft" | "published" | "archived"; sort_order: number };
type Settings = Record<string, unknown> & { id: number };

function StatusSelect({ value = "draft" }: { value?: string }) {
  const t = useTranslations("Admin.CMS");
  return <select name="status" defaultValue={value}><option value="draft">{t("draft")}</option><option value="published">{t("published")}</option><option value="archived">{t("archived")}</option></select>;
}

function SectionTypeSelect({ value = "hero" }: { value?: string }) {
  const t = useTranslations("Admin.CMS");
  return <select name="section_type" defaultValue={value}>
    <option value="hero">{t("section_hero")}</option>
    <option value="editorial">{t("section_editorial")}</option>
    <option value="category_feature">{t("section_category_feature")}</option>
    <option value="product_rail">{t("section_product_rail")}</option>
    <option value="story">{t("section_story")}</option>
    <option value="trust">{t("section_trust")}</option>
    <option value="custom">{t("section_custom")}</option>
  </select>;
}

function BlockTypeSelect({ value = "heading" }: { value?: string }) {
  const t = useTranslations("Admin.CMS");
  return <select name="block_type" defaultValue={value}>
    <option value="heading">{t("block_heading")}</option>
    <option value="text">{t("block_text")}</option>
    <option value="image">{t("block_image")}</option>
    <option value="cta">{t("block_cta")}</option>
    <option value="product_grid">{t("block_product_grid")}</option>
    <option value="spacer">{t("block_spacer")}</option>
  </select>;
}

function Message({ text }: { text: string }) {
  return text ? <p className="admin-form-message" role="status" aria-live="polite">{text}</p> : null;
}

export function HomepageCmsManager({ locale, initialSections, initialBlocks }: Readonly<{ locale: AdminLocale; initialSections: Section[]; initialBlocks: Block[] }>) {
  const t = useTranslations("Admin.CMS");
  const [message, setMessage] = useState("");
  async function sectionAction(formData: FormData) {
    const result = await saveHomepageSectionAction(formData);
    setMessage(result.ok ? t("saved") : t(`error_${result.code}`));
  }
  async function blockAction(formData: FormData) {
    const result = await saveHomepageBlockAction(formData);
    setMessage(result.ok ? t("saved") : t(`error_${result.code}`));
  }
  return (
    <div className="admin-resource-page">
      <header className="admin-page-heading"><h1>{t("homepageTitle")}</h1><p>{t("homepageDescription")}</p></header>
      <Message text={message} />
      {initialSections.length === 0 && <p className="admin-empty-state">{t("homepageEmpty")}</p>}
      {initialSections.map((section) => (
        <article className="admin-form-card" key={section.id}>
          <form action={sectionAction}>
            <input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={section.id}/>
            <div className="admin-form-grid">
              <label>{t("sectionType")}<SectionTypeSelect value={section.section_type}/></label>
              <label>{t("titleAr")}<input name="title_ar" defaultValue={section.title_ar ?? ""}/></label>
              <label>{t("titleEn")}<input name="title_en" defaultValue={section.title_en ?? ""}/></label>
              <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue={section.sort_order}/></label>
              <label>{t("status")}<StatusSelect value={section.status}/></label>
            </div>
            <div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button><button className="admin-button admin-button--danger" type="submit" formAction={async (fd) => { setMessage((await deleteHomepageSectionAction(fd)).ok ? t("deleted") : t("error_unavailable")); }} onClick={(event) => { if (!window.confirm(t("confirmDeleteItem"))) event.preventDefault(); }}>{t("delete")}</button></div>
          </form>
          {initialBlocks.filter((b) => b.homepage_section_id === section.id).map((block) => (
            <form className="admin-form-card" action={blockAction} key={block.id}>
              <input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={block.id}/><input type="hidden" name="section_id" value={section.id}/>
              <div className="admin-form-grid">
                <label>{t("blockType")}<BlockTypeSelect value={block.block_type}/></label>
                <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue={block.sort_order}/></label>
                <label>{t("mediaAssetId")}<input name="media_asset_id" value={block.media_asset_id ?? ""} readOnly/><span>{t("mediaPickerHint")}</span></label>
                <label className="admin-field--wide">{t("jsonContent")}<textarea dir="ltr" className="admin-textarea admin-textarea--json" name="content_json" defaultValue={JSON.stringify(block.content, null, 2)} /></label>
              </div>
              <div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button><button className="admin-button admin-button--danger" type="submit" formAction={async (fd) => { setMessage((await deleteHomepageBlockAction(fd)).ok ? t("deleted") : t("error_unavailable")); }} onClick={(event) => { if (!window.confirm(t("confirmDeleteItem"))) event.preventDefault(); }}>{t("delete")}</button></div>
            </form>
          ))}
          <form className="admin-form-card" action={blockAction}>
            <input type="hidden" name="locale" value={locale}/><input type="hidden" name="section_id" value={section.id}/>
            <div className="admin-form-grid">
              <label>{t("blockType")}<BlockTypeSelect/></label>
              <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue="0"/></label>
              <label className="admin-field--wide">{t("jsonContent")}<textarea dir="ltr" className="admin-textarea admin-textarea--json" name="content_json" defaultValue="{}"/></label>
            </div>
            <button className="admin-button" type="submit">{t("addBlock")}</button>
          </form>
        </article>
      ))}
      <form className="admin-form-card" action={sectionAction}>
        <input type="hidden" name="locale" value={locale}/>
        <div className="admin-form-grid">
          <label>{t("sectionType")}<SectionTypeSelect/></label>
          <label>{t("titleAr")}<input name="title_ar"/></label><label>{t("titleEn")}<input name="title_en"/></label>
          <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue="0"/></label><label>{t("status")}<StatusSelect/></label>
        </div><button className="admin-button" type="submit">{t("addSection")}</button>
      </form>
    </div>
  );
}

export function PagesCmsManager({ locale, initialPages }: Readonly<{ locale: AdminLocale; initialPages: Page[] }>) {
  const t = useTranslations("Admin.CMS");
  const [message, setMessage] = useState("");
  async function run(formData: FormData) {
    const result = await saveContentPageAction(formData);
    setMessage(result.ok ? t("saved") : t(`error_${result.code}`));
  }
  return <div className="admin-resource-page"><header className="admin-page-heading"><h1>{t("pagesTitle")}</h1><p>{t("pagesDescription")}</p></header><Message text={message}/>
    {initialPages.length === 0 && <p className="admin-empty-state">{t("pagesEmpty")}</p>}
    {initialPages.map((page) => <form className="admin-form-card" action={run} key={page.id}>
      <input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={page.id}/>
      <div className="admin-form-grid">
        <label>{t("slug")}<input name="slug" defaultValue={page.slug}/></label><label>{t("titleAr")}<input name="title_ar" defaultValue={page.title_ar}/></label><label>{t("titleEn")}<input name="title_en" defaultValue={page.title_en}/></label>
        <label>{t("seoTitleAr")}<input name="seo_title_ar" defaultValue={page.seo_title_ar ?? ""}/></label><label>{t("seoTitleEn")}<input name="seo_title_en" defaultValue={page.seo_title_en ?? ""}/></label>
        <label className="admin-field--wide">{t("seoDescriptionAr")}<textarea name="seo_description_ar" defaultValue={page.seo_description_ar ?? ""}/></label><label className="admin-field--wide">{t("seoDescriptionEn")}<textarea name="seo_description_en" defaultValue={page.seo_description_en ?? ""}/></label>
        <label>{t("status")}<StatusSelect value={page.status}/></label><label className="admin-checkbox"><input type="checkbox" name="requires_legal_review" value="true" defaultChecked={page.requires_legal_review}/> {t("requiresLegalReview")}</label>
      </div><div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button><button className="admin-button admin-button--danger" type="submit" formAction={async (fd) => setMessage((await deleteContentPageAction(fd)).ok ? t("deleted") : t("error_unavailable"))} onClick={(event) => { if (!window.confirm(t("confirmDeleteItem"))) event.preventDefault(); }}>{t("delete")}</button></div>
    </form>)}
    <form className="admin-form-card" action={run}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">
      <label>{t("slug")}<input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/></label><label>{t("titleAr")}<input name="title_ar" required/></label><label>{t("titleEn")}<input name="title_en" required/></label>
      <label>{t("seoTitleAr")}<input name="seo_title_ar"/></label><label>{t("seoTitleEn")}<input name="seo_title_en"/></label>
      <label className="admin-field--wide">{t("seoDescriptionAr")}<textarea name="seo_description_ar"/></label><label className="admin-field--wide">{t("seoDescriptionEn")}<textarea name="seo_description_en"/></label>
      <label>{t("status")}<StatusSelect/></label><label className="admin-checkbox"><input type="checkbox" name="requires_legal_review" value="true"/> {t("requiresLegalReview")}</label>
    </div><button className="admin-button" type="submit">{t("addPage")}</button></form>
  </div>;
}

export function FaqCmsManager({ locale, initialFaq, initialTrust }: Readonly<{ locale: AdminLocale; initialFaq: Faq[]; initialTrust: Trust[] }>) {
  const t = useTranslations("Admin.CMS");
  const [message, setMessage] = useState("");
  async function run(formData: FormData) { const result = await saveFaqAction(formData); setMessage(result.ok ? t("saved") : t(`error_${result.code}`)); }
  return <div className="admin-resource-page"><header className="admin-page-heading"><h1>{t("faqTitle")}</h1><p>{t("faqDescription")}</p></header><Message text={message}/>
    {initialFaq.length === 0 && <p className="admin-empty-state">{t("faqEmpty")}</p>}
    {initialFaq.map((item) => <form className="admin-form-card" action={run} key={item.id}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="kind" value="faq"/><input type="hidden" name="id" value={item.id}/>
      <div className="admin-form-grid"><label>{t("questionAr")}<input name="question_ar" defaultValue={item.question_ar}/></label><label>{t("questionEn")}<input name="question_en" defaultValue={item.question_en}/></label><label className="admin-field--wide">{t("answerAr")}<textarea name="answer_ar" defaultValue={item.answer_ar}/></label><label className="admin-field--wide">{t("answerEn")}<textarea name="answer_en" defaultValue={item.answer_en}/></label><label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue={item.sort_order}/></label><label>{t("status")}<StatusSelect value={item.status}/></label></div>
      <div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button><button className="admin-button admin-button--danger" type="submit" formAction={async (fd) => setMessage((await deleteCmsItemAction(fd)).ok ? t("deleted") : t("error_unavailable"))} onClick={(event) => { if (!window.confirm(t("confirmDeleteItem"))) event.preventDefault(); }}>{t("delete")}</button></div>
    </form>)}
    <form className="admin-form-card" action={run}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="kind" value="faq"/><div className="admin-form-grid"><label>{t("questionAr")}<input name="question_ar" required/></label><label>{t("questionEn")}<input name="question_en" required/></label><label className="admin-field--wide">{t("answerAr")}<textarea name="answer_ar" required/></label><label className="admin-field--wide">{t("answerEn")}<textarea name="answer_en" required/></label><label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue="0"/></label><label>{t("status")}<StatusSelect/></label></div><button className="admin-button" type="submit">{t("addFaq")}</button></form>
    <h2>{t("trustTitle")}</h2>
    {initialTrust.length === 0 && <p className="admin-empty-state">{t("trustEmpty")}</p>}
    {initialTrust.map((item) => <form className="admin-form-card" action={run} key={item.id}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="kind" value="trust"/><input type="hidden" name="id" value={item.id}/><div className="admin-form-grid"><label>{t("titleAr")}<input name="title_ar" defaultValue={item.title_ar}/></label><label>{t("titleEn")}<input name="title_en" defaultValue={item.title_en}/></label><label>{t("descriptionAr")}<input name="description_ar" defaultValue={item.description_ar ?? ""}/></label><label>{t("descriptionEn")}<input name="description_en" defaultValue={item.description_en ?? ""}/></label><label>{t("iconKey")}<input name="icon_key" defaultValue={item.icon_key ?? ""}/></label><label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue={item.sort_order}/></label><label>{t("status")}<StatusSelect value={item.status}/></label></div><div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button><button className="admin-button admin-button--danger" type="submit" formAction={async (fd) => setMessage((await deleteCmsItemAction(fd)).ok ? t("deleted") : t("error_unavailable"))} onClick={(event) => { if (!window.confirm(t("confirmDeleteItem"))) event.preventDefault(); }}>{t("delete")}</button></div></form>)}
    <form className="admin-form-card" action={run}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="kind" value="trust"/><div className="admin-form-grid"><label>{t("titleAr")}<input name="title_ar" required/></label><label>{t("titleEn")}<input name="title_en" required/></label><label>{t("descriptionAr")}<input name="description_ar"/></label><label>{t("descriptionEn")}<input name="description_en"/></label><label>{t("iconKey")}<input name="icon_key"/></label><label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue="0"/></label><label>{t("status")}<StatusSelect/></label></div><button className="admin-button" type="submit">{t("addTrust")}</button></form>
  </div>;
}

export function NavigationCmsManager({ locale, initialItems, initialMenus }: Readonly<{ locale: AdminLocale; initialItems: NavItem[]; initialMenus: Menu[] }>) {
  const t = useTranslations("Admin.CMS");
  const [message, setMessage] = useState("");
  async function run(formData: FormData) { const result = await saveNavigationAction(formData); setMessage(result.ok ? t("saved") : t(`error_${result.code}`)); }
  async function remove(formData: FormData) {
    const result = await deleteCmsItemAction(formData);
    setMessage(result.ok ? t("deleted") : t(`error_${result.code}`));
  }
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmDeleteLink"))) event.preventDefault();
  }
  async function saveMenu(formData: FormData) {
    const result = await saveNavigationMenuAction(formData);
    setMessage(result.ok ? t("saved") : t(`error_${result.code}`));
  }
  const menuKeys = ["primary", "footer"] as const;
  const missingMenus = menuKeys.filter((key) => !initialMenus.some((menu) => menu.menu_key === key));
  return <div className="admin-resource-page"><header className="admin-page-heading"><h1>{t("navigationTitle")}</h1><p>{t("navigationDescription")}</p></header><Message text={message}/>
    {initialMenus.length === 0 && <p className="admin-empty-state">{t("navigationEmpty")}</p>}
    {initialMenus.map((menu) => {
      const items = initialItems.filter((item) => item.menu_id === menu.id);
      return <section className="admin-form-card" key={menu.id}>
        <h2>{t(menu.menu_key)}</h2>
        <form action={saveMenu}>
          <input type="hidden" name="locale" value={locale}/>
          <input type="hidden" name="id" value={menu.id}/>
          <div className="admin-form-grid">
            <label>{t("menuSlot")}<select name="menu_key" defaultValue={menu.menu_key}><option value="primary">{t("primary")}</option><option value="footer">{t("footer")}</option></select></label>
            <label>{t("status")}<StatusSelect value={menu.status}/></label>
          </div>
          <button className="admin-button" type="submit">{t("saveMenu")}</button>
        </form>
        {items.length === 0 && <p className="admin-empty-state">{t("menuItemsEmpty")}</p>}
        {items.map((item) => <article className="admin-form-card" key={item.id}>
          <form action={run}>
            <input type="hidden" name="locale" value={locale}/>
            <input type="hidden" name="id" value={item.id}/>
            <input type="hidden" name="menu_key" value={menu.menu_key}/>
            <div className="admin-form-grid">
              <label>{t("labelAr")}<input name="label_ar" defaultValue={item.label_ar} required/></label>
              <label>{t("labelEn")}<input name="label_en" defaultValue={item.label_en} required/></label>
              <label className="admin-field--wide">{t("href")}<input dir="ltr" name="href" defaultValue={item.href} required/></label>
              <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue={item.sort_order}/></label>
              <label>{t("status")}<StatusSelect value={item.status}/></label>
            </div>
            <button className="admin-button" type="submit">{t("save")}</button>
          </form>
          <form className="admin-inline-actions" action={remove} onSubmit={confirmDelete}>
            <input type="hidden" name="locale" value={locale}/>
            <input type="hidden" name="id" value={item.id}/>
            <input type="hidden" name="kind" value="navigation"/>
            <button className="admin-button admin-button--danger" type="submit">{t("delete")}</button>
          </form>
        </article>)}
        <form className="admin-form-card" action={run}>
          <input type="hidden" name="locale" value={locale}/>
          <input type="hidden" name="menu_key" value={menu.menu_key}/>
          <div className="admin-form-grid">
            <label>{t("labelAr")}<input name="label_ar" required/></label>
            <label>{t("labelEn")}<input name="label_en" required/></label>
            <label className="admin-field--wide">{t("href")}<input dir="ltr" name="href" required/></label>
            <label>{t("sortOrder")}<input name="sort_order" type="number" defaultValue="0"/></label>
            <label>{t("status")}<StatusSelect/></label>
          </div>
          <button className="admin-button" type="submit">{t("addLink")}</button>
        </form>
      </section>;
    })}
    {missingMenus.map((menuKey) => <form className="admin-form-card" action={saveMenu} key={menuKey}>
      <input type="hidden" name="locale" value={locale}/>
      <input type="hidden" name="menu_key" value={menuKey}/>
      <p>{t("newMenuFor", { slot: t(menuKey) })}</p>
      <div className="admin-form-grid"><label>{t("status")}<StatusSelect/></label></div>
      <button className="admin-button" type="submit">{t("addMenu")}</button>
    </form>)}
  </div>;
}

export function SettingsCmsManager({ locale, initialSettings, envLocked }: Readonly<{ locale: AdminLocale; initialSettings: Settings; envLocked: boolean }>) {
  const t = useTranslations("Admin.CMS");
  const [message, setMessage] = useState("");
  async function run(formData: FormData) { const result = await saveSiteSettingsAction(formData); setMessage(result.ok ? t("saved") : t(`error_${result.code}`)); }
  const text = (key: string) => typeof initialSettings[key] === "string" ? String(initialSettings[key]) : "";
  const checkbox = (key: string) => Boolean(initialSettings[key]);
  const piastersText = (key: string) => {
    const value = initialSettings[key];
    if (typeof value === "string" && /^\d+$/.test(value)) return value;
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return String(value);
    if (typeof value === "bigint" && value >= BigInt(0)) return value.toString();
    return "";
  };
  const codFeePiasters = piastersText("cod_fee_piasters") || "0";
  const freeShippingThresholdPiasters = piastersText("free_shipping_threshold_piasters");
  return <div className="admin-resource-page"><header className="admin-page-heading"><h1>{t("settingsTitle")}</h1><p>{t("settingsDescription")}</p></header><Message text={message}/>
    {envLocked && <p className="admin-form-message admin-form-message--error" role="alert">{t("fragranceEnvLocked")}</p>}
    <form className="admin-form-card" action={run}><input type="hidden" name="locale" value={locale}/>
      <div className="admin-form-grid">
        {["brand_name_ar","brand_name_en","tagline_ar","tagline_en","contact_email","contact_phone","contact_address_ar","contact_address_en","whatsapp_number","working_hours_ar","working_hours_en"].map((key) => <label key={key}>{t(key)}<input name={key} defaultValue={text(key)} maxLength={500}/></label>)}
        {["cod_enabled","fragrance_sales_enabled","online_payments_enabled","maintenance_mode","show_prices","legal_draft_notice_enabled"].map((key) => <label className="admin-checkbox" key={key}><input type="checkbox" name={key} value="true" defaultChecked={checkbox(key)}/> {t(key)}</label>)}
        <label className="admin-money-field">{t("codFeePiasters")}<input dir="ltr" name="cod_fee_piasters" type="number" inputMode="numeric" min="0" step="1" defaultValue={codFeePiasters}/><small className="admin-form-hint" dir="auto">{t("piasterValueHint", { amount: formatPiasters(codFeePiasters, locale) })}</small></label>
        <label className="admin-money-field">{t("freeShippingThreshold")}<input dir="ltr" name="free_shipping_threshold_piasters" type="number" inputMode="numeric" min="0" step="1" defaultValue={freeShippingThresholdPiasters}/><small className="admin-form-hint" dir="auto">{freeShippingThresholdPiasters ? t("piasterValueHint", { amount: formatPiasters(freeShippingThresholdPiasters, locale) }) : t("freeShippingThresholdHint")}</small></label>
      </div><button className="admin-button" type="submit">{t("saveSettings")}</button>
    </form>
  </div>;
}
