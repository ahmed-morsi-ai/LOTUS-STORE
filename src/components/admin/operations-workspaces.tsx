"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AdminLocale } from "@/lib/auth/admin";
import { formatPiasters } from "@/modules/cart/formatting";
import { formatPiastersAsEgp } from "@/modules/admin/money";
import {
  assignAdminRoleAction,
  deleteDiscountAction,
  deleteExpenseAction,
  deleteShippingZoneAction,
  removeAdminRoleAction,
  saveDiscountAction,
  saveExpenseAction,
  saveShippingZoneAction,
  setShippingMappingActiveAction,
  syncBostaAreasAction,
} from "@/modules/admin/operations-actions";

type Discount = {
  id: string;
  code: string;
  discount_type: "fixed_piasters" | "percentage_basis_points";
  value: string;
  max_discount_piasters: string | null;
  minimum_subtotal_piasters: string;
  usage_limit: string | null;
  usage_count: string;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
};
type Expense = { id: string; description: string; amount_piasters: string; category: string; incurred_on: string; notes: string | null };
type Waitlist = { id: string; email: string; locale: "ar" | "en"; consented_at: string; created_at: string };
type Audit = { id: string; action: string; target_type: string; created_at: string };
type RoleRow = { user_id: string; role: "owner" | "catalog_manager" | "fulfillment_operator" | "support" };
type Zone = { id: string; governorate_code: string; name_ar: string; name_en: string; fee_piasters: string; is_active: boolean };
type Mapping = { id: string; governorate_code: string; city_id: string | null; city_name: string | null; zone_id: string | null; zone_name: string | null; district_id: string | null; district_name: string | null; is_active: boolean };

function Feedback({ message }: Readonly<{ message: string }>) {
  return message ? <p className="admin-form-message" role="status" aria-live="polite">{message}</p> : null;
}

function useOperationFeedback() {
  const t = useTranslations("Admin.Operations");
  const [message, setMessage] = useState("");
  function show(result: { ok: boolean; code?: string; demo?: boolean; count?: number }) {
    setMessage(result.ok
      ? t(result.demo ? "demoNoWrite" : result.count !== undefined ? "syncCount" : "saved", result.count !== undefined ? { count: result.count } : {})
      : t(`error_${result.code ?? "unavailable"}`));
  }
  return { message, show };
}

function formatBasisPoints(value: string) {
  const points = BigInt(value);
  return `${points / BigInt(100)}.${(points % BigInt(100)).toString().padStart(2, "0")}`;
}

export function DiscountsWorkspace({ locale, items }: Readonly<{ locale: AdminLocale; items: Discount[] }>) {
  const t = useTranslations("Admin.Operations");
  const feedback = useOperationFeedback();
  async function save(formData: FormData) { feedback.show(await saveDiscountAction(formData)); }
  async function remove(formData: FormData) { feedback.show(await deleteDiscountAction(formData)); }
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmDeleteDiscount"))) event.preventDefault();
  }
  function fields(item?: Discount) {
    return <>
      {item && <input type="hidden" name="id" value={item.id}/>}
      <label>{t("code")}<input name="code" required maxLength={64} defaultValue={item?.code ?? ""} autoCapitalize="characters"/></label>
      <label>{t("discountType")}<select name="discount_type" defaultValue={item?.discount_type ?? "fixed_piasters"}><option value="fixed_piasters">{t("fixed")}</option><option value="percentage_basis_points">{t("percentage")}</option></select></label>
      <label>{t("fixedValueEgp")}<input name="value_egp" inputMode="decimal" defaultValue={item?.discount_type === "fixed_piasters" ? formatPiastersAsEgp(item.value) : ""}/></label>
      <label>{t("percentageValue")}<input name="value_percent" inputMode="decimal" defaultValue={item?.discount_type === "percentage_basis_points" ? formatBasisPoints(item.value) : ""}/></label>
      <label>{t("maximumDiscountEgp")}<input name="max_discount_egp" inputMode="decimal" defaultValue={item?.max_discount_piasters ? formatPiastersAsEgp(item.max_discount_piasters) : ""}/></label>
      <label>{t("minimumSubtotalEgp")}<input name="minimum_subtotal_egp" inputMode="decimal" defaultValue={item ? formatPiastersAsEgp(item.minimum_subtotal_piasters) : "0.00"}/></label>
      <label>{t("usageLimit")}<input name="usage_limit" inputMode="numeric" defaultValue={item?.usage_limit ?? ""}/></label>
      <label>{t("usageCount")}<input value={item?.usage_count ?? "0"} readOnly/></label>
      <label>{t("startsAtUtc")}<input name="starts_at" type="datetime-local" defaultValue={item?.starts_at?.slice(0, 16) ?? ""}/></label>
      <label>{t("endsAtUtc")}<input name="ends_at" type="datetime-local" defaultValue={item?.ends_at?.slice(0, 16) ?? ""}/></label>
      <label>{t("active")}<select name="is_active" defaultValue={item?.is_active ? "true" : "false"}><option value="true">{t("yes")}</option><option value="false">{t("no")}</option></select></label>
    </>;
  }
  return <section className="admin-resource-page">
    <header className="admin-page-heading"><h1>{t("discountsTitle")}</h1><p>{t("discountsDescription")}</p></header>
    <Feedback message={feedback.message}/>
    {items.length === 0 ? <p className="admin-empty-state">{t("discountsEmpty")}</p> : items.map((item) => <article className="admin-form-card" key={item.id}>
      <form action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{fields(item)}</div>
        <div className="admin-inline-actions"><button className="admin-button" type="submit">{t("save")}</button></div>
      </form>
      <form action={remove} onSubmit={confirmDelete}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={item.id}/><button className="admin-button admin-button--danger" type="submit">{t("delete")}</button></form>
    </article>)}
    <form className="admin-form-card" action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{fields()}</div><button className="admin-button" type="submit">{t("addDiscount")}</button></form>
  </section>;
}

export function ExpensesWorkspace({ locale, items, totalPiasters, page, hasMore }: Readonly<{ locale: AdminLocale; items: Expense[]; totalPiasters: string; page: number; hasMore: boolean }>) {
  const t = useTranslations("Admin.Operations");
  const feedback = useOperationFeedback();
  async function save(formData: FormData) { feedback.show(await saveExpenseAction(formData)); }
  async function remove(formData: FormData) { feedback.show(await deleteExpenseAction(formData)); }
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmDeleteExpense"))) event.preventDefault();
  }
  function fields(item?: Expense) {
    return <>
      {item && <input type="hidden" name="id" value={item.id}/>}
      <label>{t("expenseDescription")}<input name="description" required maxLength={500} defaultValue={item?.description ?? ""}/></label>
      <label>{t("expenseAmountEgp")}<input name="amount_egp" required inputMode="decimal" defaultValue={item ? formatPiastersAsEgp(item.amount_piasters) : ""}/></label>
      <label>{t("expenseCategory")}<input name="category" required maxLength={100} defaultValue={item?.category ?? ""}/></label>
      <label>{t("expenseDate")}<input name="incurred_on" type="date" required defaultValue={item?.incurred_on ?? new Date().toISOString().slice(0, 10)}/></label>
      <label className="admin-field--wide">{t("notes")}<textarea name="notes" maxLength={2000} defaultValue={item?.notes ?? ""}/></label>
    </>;
  }
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("expensesTitle")}</h1><p>{t("expensesDescription")}</p></header>
    <Feedback message={feedback.message}/>
    <dl className="admin-financial-grid"><div><dt>{t("totalExpenses")}</dt><dd>{formatPiasters(totalPiasters, locale)}</dd></div></dl>
    {items.length === 0 ? <p className="admin-empty-state">{t("expensesEmpty")}</p> : items.map((item) => <article className="admin-form-card" key={item.id}>
      <form action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{fields(item)}</div><button className="admin-button" type="submit">{t("save")}</button></form>
      <form action={remove} onSubmit={confirmDelete}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={item.id}/><button className="admin-button admin-button--danger" type="submit">{t("delete")}</button></form>
    </article>)}
    <form className="admin-form-card" action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{fields()}</div><button className="admin-button" type="submit">{t("addExpense")}</button></form>
    {(page > 0 || hasMore) && <nav className="admin-pagination" aria-label={t("expensePagination")}>{page > 0 && <Link className="admin-button admin-button--secondary" href={`/admin/expenses?page=${page - 1}`}>{t("previous")}</Link>}{hasMore && <Link className="admin-button admin-button--secondary" href={`/admin/expenses?page=${page + 1}`}>{t("next")}</Link>}</nav>}
  </section>;
}

export function WaitlistWorkspace({ locale, items, query, filterLocale, page, hasMore, count }: Readonly<{ locale: AdminLocale; items: Waitlist[]; query: string; filterLocale: string; page: number; hasMore: boolean; count: number }>) {
  const t = useTranslations("Admin.Operations");
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("waitlistTitle")}</h1><p>{t("waitlistDescription")}</p></header>
    <p className="admin-form-message" role="status">{t("waitlistSchemaReadOnly")}</p>
    <form className="admin-toolbar" method="get"><label>{t("searchEmail")}<input type="search" name="q" defaultValue={query} maxLength={120}/></label><label>{t("filterLocale")}<select name="locale_filter" defaultValue={filterLocale}><option value="">{t("allLocales")}</option><option value="ar">{t("localeArabic")}</option><option value="en">{t("localeEnglish")}</option></select></label><button className="admin-button" type="submit">{t("filter")}</button></form>
    {count > 0 && <p className="admin-form-hint">{t("subscriberCount", { count })}</p>}
    {items.length === 0 ? <p className="admin-empty-state">{query || filterLocale ? t("waitlistFilteredEmpty") : t("waitlistEmpty")}</p> :
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t("email")}</th><th>{t("locale")}</th><th>{t("consentedAt")}</th><th>{t("createdAt")}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td dir="ltr">{item.email}</td><td>{item.locale}</td><td>{item.consented_at}</td><td>{item.created_at}</td></tr>)}</tbody></table></div>}
    <a className="admin-button admin-button--compact" href={`/api/admin/waitlist.csv?locale=${locale}`}>{t("downloadCsv")}</a>
    {(page > 0 || hasMore) && <nav className="admin-pagination" aria-label={t("pagination")}>{page > 0 && <Link className="admin-button admin-button--secondary" href={`/admin/waitlist?q=${encodeURIComponent(query)}&locale_filter=${filterLocale}&page=${page - 1}`}>{t("previous")}</Link>}{hasMore && <Link className="admin-button admin-button--secondary" href={`/admin/waitlist?q=${encodeURIComponent(query)}&locale_filter=${filterLocale}&page=${page + 1}`}>{t("next")}</Link>}</nav>}
  </section>;
}

export function AuditWorkspace({ items, action, targetType, page, hasMore }: Readonly<{ items: Audit[]; action: string; targetType: string; page: number; hasMore: boolean }>) {
  const t = useTranslations("Admin.Operations");
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("auditTitle")}</h1><p>{t("auditDescription")}</p></header>
    <form className="admin-toolbar" method="get"><label>{t("action")}<input name="action" defaultValue={action} maxLength={120}/></label><label>{t("targetType")}<input name="target_type" defaultValue={targetType} maxLength={120}/></label><button className="admin-button" type="submit">{t("filter")}</button></form>
    {items.length === 0 ? <p className="admin-empty-state">{action || targetType ? t("auditFilteredEmpty") : t("auditEmpty")}</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t("createdAt")}</th><th>{t("action")}</th><th>{t("targetType")}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{item.created_at}</td><td>{item.action}</td><td>{item.target_type}</td></tr>)}</tbody></table></div>}
    {(page > 0 || hasMore) && <nav className="admin-pagination" aria-label={t("pagination")}>{page > 0 && <Link className="admin-button admin-button--secondary" href={`/admin/audit?action=${encodeURIComponent(action)}&target_type=${encodeURIComponent(targetType)}&page=${page - 1}`}>{t("previous")}</Link>}{hasMore && <Link className="admin-button admin-button--secondary" href={`/admin/audit?action=${encodeURIComponent(action)}&target_type=${encodeURIComponent(targetType)}&page=${page + 1}`}>{t("next")}</Link>}</nav>}
  </section>;
}

export function TeamRolesWorkspace({ locale, userId, items, ownerCount }: Readonly<{ locale: AdminLocale; userId: string; items: RoleRow[]; ownerCount: number }>) {
  const t = useTranslations("Admin.Operations");
  const feedback = useOperationFeedback();
  async function assign(formData: FormData) { feedback.show(await assignAdminRoleAction(formData)); }
  async function remove(formData: FormData) { feedback.show(await removeAdminRoleAction(formData)); }
  function confirmRemove(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmRemoveRole"))) event.preventDefault();
  }
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("rolesTitle")}</h1><p>{t("rolesDescription")}</p></header>
    <Feedback message={feedback.message}/><p className="admin-summary-card">{t("ownerCount", { count: ownerCount })}</p>
    {items.length === 0 ? <p className="admin-empty-state">{t("rolesEmpty")}</p> : items.map((item) => <article className="admin-form-card admin-role-row" key={item.user_id}>
      <div className="admin-role-row__identity"><span className="admin-role-row__badge">{t(`role_${item.role}`)}</span><bdi className="admin-role-row__user-id" dir="ltr">{item.user_id}</bdi></div>
      <form action={assign}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="user_id" value={item.user_id}/><label>{t("role")}<select name="role" defaultValue={item.role}><option value="owner">{t("role_owner")}</option><option value="catalog_manager">{t("role_catalog_manager")}</option><option value="fulfillment_operator">{t("role_fulfillment_operator")}</option><option value="support">{t("role_support")}</option></select></label><button className="admin-button" type="submit" disabled={item.user_id === userId}>{t("assignRole")}</button></form>
      <form action={remove} onSubmit={confirmRemove}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="user_id" value={item.user_id}/><button className="admin-button admin-button--danger" type="submit" disabled={item.user_id === userId || (item.role === "owner" && ownerCount <= 1)}>{t("removeRole")}</button></form>
    </article>)}
    <form className="admin-form-card" action={assign}><h2>{t("grantRole")}</h2><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid"><label>{t("userId")}<input name="user_id" required dir="ltr" pattern="[0-9a-fA-F-]{36}"/></label><label>{t("role")}<select name="role"><option value="catalog_manager">{t("role_catalog_manager")}</option><option value="fulfillment_operator">{t("role_fulfillment_operator")}</option><option value="support">{t("role_support")}</option><option value="owner">{t("role_owner")}</option></select></label></div><button className="admin-button" type="submit">{t("assignRole")}</button></form>
  </section>;
}

export function ShippingWorkspace({ locale, zones, mappings, bostaConfigured, demoMode, pickupConfigured, webhookConfigured }: Readonly<{ locale: AdminLocale; zones: Zone[]; mappings: Mapping[]; bostaConfigured: boolean; demoMode: boolean; pickupConfigured: boolean; webhookConfigured: boolean }>) {
  const t = useTranslations("Admin.Operations");
  const feedback = useOperationFeedback();
  async function save(formData: FormData) { feedback.show(await saveShippingZoneAction(formData)); }
  async function remove(formData: FormData) { feedback.show(await deleteShippingZoneAction(formData)); }
  async function sync(formData: FormData) { feedback.show(await syncBostaAreasAction(formData)); }
  async function toggle(formData: FormData) { feedback.show(await setShippingMappingActiveAction(formData)); }
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmDeleteZone"))) event.preventDefault();
  }
  function zoneFields(item?: Zone) {
    return <>
      {item && <input type="hidden" name="id" value={item.id}/>}
      <label>{t("governorateCode")}<input name="governorate_code" required maxLength={80} pattern="[a-z0-9_-]+" defaultValue={item?.governorate_code ?? ""}/></label>
      <label>{t("zoneNameAr")}<input name="name_ar" required maxLength={160} defaultValue={item?.name_ar ?? ""}/></label>
      <label>{t("zoneNameEn")}<input name="name_en" required maxLength={160} defaultValue={item?.name_en ?? ""}/></label>
      <label>{t("feeEgp")}<input name="fee_egp" required inputMode="decimal" defaultValue={item ? formatPiastersAsEgp(item.fee_piasters) : ""}/></label>
      <label>{t("active")}<select name="is_active" defaultValue={item?.is_active ? "true" : "false"}><option value="true">{t("yes")}</option><option value="false">{t("no")}</option></select></label>
    </>;
  }
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("shippingTitle")}</h1><p>{t("shippingDescription")}</p></header>
    <Feedback message={feedback.message}/>
    <section className="admin-form-card"><h2>{t("shippingZones")}</h2>
      {zones.length === 0 ? <p className="admin-empty-state">{t("zonesEmpty")}</p> : zones.map((zone) => <article className="admin-form-card" key={zone.id}>
        <form action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{zoneFields(zone)}</div><button className="admin-button" type="submit">{t("save")}</button></form>
        <form action={remove} onSubmit={confirmDelete}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={zone.id}/><button className="admin-button admin-button--danger" type="submit">{t("delete")}</button></form>
      </article>)}
      <form className="admin-form-card" action={save}><input type="hidden" name="locale" value={locale}/><div className="admin-form-grid">{zoneFields()}</div><button className="admin-button" type="submit">{t("addZone")}</button></form>
    </section>
    <section className="admin-form-card"><h2>{t("bostaConfiguration")}</h2><dl className="admin-summary-list"><div><dt>{t("apiKeyStatus")}</dt><dd>{t(bostaConfigured ? "configured" : "missing")}</dd></div><div><dt>{t("demoMode")}</dt><dd>{t(demoMode ? "enabled" : "disabled")}</dd></div><div><dt>{t("pickupStatus")}</dt><dd>{t(pickupConfigured ? "configured" : "missing")}</dd></div><div><dt>{t("webhookStatus")}</dt><dd>{t(webhookConfigured ? "configured" : "missing")}</dd></div></dl><p>{t("bostaSecretNotice")}</p></section>
    <section className="admin-form-card"><h2>{t("areaMappings")}</h2><form action={sync} className="admin-toolbar"><input type="hidden" name="locale" value={locale}/><label>{t("mappingGovernorate")}<select name="governorate_code" required>    {zones.map((zone) => <option value={zone.governorate_code} key={zone.id}>{locale === "ar" ? zone.name_ar : zone.name_en} ({zone.governorate_code})</option>)}</select></label><button className="admin-button" type="submit">{t("syncBostaAreas")}</button></form>
      {mappings.length === 0 ? <p className="admin-empty-state">{t("mappingsEmpty")}</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t("governorateCode")}</th><th>{t("city")}</th><th>{t("zone")}</th><th>{t("district")}</th><th>{t("active")}</th></tr></thead><tbody>{mappings.map((mapping) => <tr key={mapping.id}><td>{mapping.governorate_code}</td><td>{mapping.city_name}</td><td>{mapping.zone_name}</td><td>{mapping.district_name ?? "—"}</td><td><form action={toggle}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="id" value={mapping.id}/><select name="is_active" defaultValue={mapping.is_active ? "true" : "false"}><option value="true">{t("yes")}</option><option value="false">{t("no")}</option></select><button className="admin-button" type="submit">{t("save")}</button></form></td></tr>)}</tbody></table></div>}
    </section>
  </section>;
}
