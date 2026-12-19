"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCart } from "@/components/storefront/cart-provider";
import { formatPiasters } from "@/modules/cart/formatting";
import { quoteCheckout, type CheckoutQuoteResult } from "@/modules/checkout/actions";
import {
  getCheckoutAttemptKey,
  rotateCheckoutAttemptKey,
} from "@/modules/checkout/idempotency";
import { egyptPhoneSchema } from "@/modules/checkout/phone";
import {
  placeOrder,
  type PlaceOrderState,
} from "@/modules/checkout/submit-action";
import type { CheckoutOptions } from "@/modules/checkout/data";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";
import { z } from "zod";

type CheckoutContact = Readonly<{
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  governorate_code: string;
  city: string;
  area: string;
  street: string;
  building: string;
  floor: string;
  apartment: string;
  delivery_notes: string;
}>;

const checkoutContactSchema = z.object({
  customer_name: z.string().trim().min(2).max(160),
  customer_phone: egyptPhoneSchema,
  customer_email: z
    .union([z.string().trim().email().max(320), z.literal("")])
    .transform((email) => email || ""),
  governorate_code: z.string().trim().min(1).max(80),
  city: z.string().trim().min(1).max(160),
  area: z.string().trim().min(1).max(160),
  street: z.string().trim().min(1).max(300),
  building: z.string().trim().max(100),
  floor: z.string().trim().max(40),
  apartment: z.string().trim().max(40),
  delivery_notes: z.string().trim().max(500),
});

const initialOrderState: PlaceOrderState = { status: "idle" };

function getContact(formData: FormData) {
  return checkoutContactSchema.safeParse({
    customer_name: formData.get("customer_name"),
    customer_phone: formData.get("customer_phone"),
    customer_email: formData.get("customer_email") ?? "",
    governorate_code: formData.get("governorate_code"),
    city: formData.get("city"),
    area: formData.get("area"),
    street: formData.get("street"),
    building: formData.get("building") ?? "",
    floor: formData.get("floor") ?? "",
    apartment: formData.get("apartment") ?? "",
    delivery_notes: formData.get("delivery_notes") ?? "",
  });
}

function discountCodeFrom(formData: FormData) {
  const value = formData.get("discount_code");
  return typeof value === "string" ? value.trim() : "";
}

function observedPrices(quote: ReturnType<typeof useCart>["quote"]) {
  if (!quote?.ok) {
    return [];
  }
  return quote.items.flatMap((item) =>
    item.price_piasters === null
      ? []
      : [
          {
            variant_id: item.variant_id,
            price_piasters: item.price_piasters,
          },
        ],
  );
}

function quoteErrorKey(reason: string) {
  const keys: Record<string, string> = {
    configuration: "checkoutConfigurationError",
    unavailable: "checkoutUnavailable",
    items_unavailable: "cartResolveIssues",
    price_changed: "cartPriceChanged",
    prices_hidden: "checkoutPricesUnavailable",
    payment_disabled: "checkoutPaymentUnavailable",
    checkout_maintenance: "checkoutUnavailable",
    invalid_shipping: "checkoutInvalidShipping",
    invalid_discount: "checkoutInvalidDiscount",
    invalid: "checkoutInvalid",
  };
  return keys[reason] ?? "checkoutUnavailable";
}

export function CheckoutForm({
  locale,
  options,
}: Readonly<{
  locale: StorefrontLocale;
  options: CheckoutOptions;
}>) {
  const translate = useTranslations("Storefront");
  const cart = useCart();
  const formRef = useRef<HTMLFormElement>(null);
  const previousLines = useRef<string | null>(null);
  const [step, setStep] = useState(1);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [contact, setContact] = useState<CheckoutContact | null>(null);
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quotedCart, setQuotedCart] = useState<
    Awaited<ReturnType<typeof cart.refreshQuote>> | null
  >(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [orderState, submitAction, submitting] = useActionState(
    placeOrder,
    initialOrderState,
  );

  useEffect(() => {
    const signature = JSON.stringify(cart.lines);
    if (previousLines.current !== null && previousLines.current !== signature) {
      setQuote(null);
      setQuotedCart(null);
      setQuoteError(null);
    }
    previousLines.current = signature;
  }, [cart.lines]);

  const handleChange = () => {
    setQuote(null);
    setQuotedCart(null);
    setQuoteError(null);
  };

  const moveToDelivery = () => {
    const form = formRef.current;
    if (!form) {
      return;
    }
    const parsed = getContact(new FormData(form));
    if (!parsed.success) {
      setQuoteError("checkoutInvalid");
      return;
    }
    if (!idempotencyKey) {
      setIdempotencyKey(getCheckoutAttemptKey());
    }
    setContact(parsed.data);
    setQuoteError(null);
    setStep(2);
  };

  const getQuote = async () => {
    const form = formRef.current;
    if (!form || cart.lines.length === 0) {
      setQuoteError("checkoutCartEmpty");
      return;
    }
    const formData = new FormData(form);
    const parsed = getContact(formData);
    if (!parsed.success) {
      setQuoteError("checkoutInvalid");
      setStep(1);
      return;
    }
    setContact(parsed.data);
    setQuoting(true);
    setQuoteError(null);

    const refreshedCart = await cart.refreshQuote();
    if (!refreshedCart.ok) {
      setQuote(null);
      setQuotedCart(refreshedCart);
      setQuoteError(quoteErrorKey(refreshedCart.reason));
      setQuoting(false);
      return;
    }

    setQuotedCart(refreshedCart);
    const result = await quoteCheckout({
      locale,
      lines: cart.lines,
      observedPrices: observedPrices(refreshedCart),
      governorate_code: parsed.data.governorate_code,
      discount_code: discountCodeFrom(formData) || null,
    });
    setQuote(result);
    if (!result.ok) {
      setQuoteError(quoteErrorKey(result.reason));
    }
    setQuoting(false);
  };

  const statusKey =
    orderState.status === "idle"
      ? null
      : orderState.status === "invalid"
        ? "checkoutInvalid"
        : quoteErrorKey(orderState.status);
  const canReview =
    quote?.ok &&
    cart.lines.length > 0;
  const quoteReady =
    quote?.ok &&
    cart.lines.length > 0 &&
    options.codEnabled &&
    !options.maintenanceMode;

  return (
    <form
      action={submitAction}
      className="checkout-form"
      onChange={handleChange}
      ref={formRef}
    >
      <input name="locale" type="hidden" value={locale} />
      <input
        name="idempotency_key"
        type="hidden"
        value={idempotencyKey}
      />
      <input
        name="cart_lines"
        type="hidden"
        value={JSON.stringify(cart.lines)}
      />
      <input
        name="observed_prices"
        type="hidden"
        value={JSON.stringify(observedPrices(quotedCart))}
      />

      <ol aria-label={translate("checkoutSteps")} className="checkout-steps">
        {[1, 2, 3].map((number) => (
          <li
            aria-current={step === number ? "step" : undefined}
            className={step === number ? "is-current" : undefined}
            key={number}
          >
            {translate(
              number === 1
                ? "checkoutContactStep"
                : number === 2
                  ? "checkoutDeliveryStep"
                  : "checkoutReviewStep",
            )}
          </li>
        ))}
      </ol>

      <fieldset className="checkout-step" hidden={step !== 1}>
        <legend>{translate("checkoutContactStep")}</legend>
        <div className="checkout-fields">
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-name">
              {translate("checkoutName")}
            </label>
            <input
              autoComplete="name"
              className="text-field__control"
              id="checkout-name"
              maxLength={160}
              minLength={2}
              name="customer_name"
              required
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-phone">
              {translate("checkoutPhone")}
            </label>
            <input
              autoComplete="tel"
              className="text-field__control"
              id="checkout-phone"
              maxLength={40}
              name="customer_phone"
              required
              type="tel"
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-email">
              {translate("checkoutEmail")}
            </label>
            <input
              autoComplete="email"
              className="text-field__control"
              id="checkout-email"
              maxLength={320}
              name="customer_email"
              type="email"
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-governorate">
              {translate("checkoutGovernorate")}
            </label>
            <select
              className="text-field__control"
              defaultValue=""
              id="checkout-governorate"
              name="governorate_code"
              required
            >
              <option disabled value="">
                {translate("checkoutChooseGovernorate")}
              </option>
              {options.shippingZones.map((zone) => (
                <option key={zone.governorateCode} value={zone.governorateCode}>
                  {zone.name}
                </option>
              ))}
            </select>
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-city">
              {translate("checkoutCity")}
            </label>
            <input
              autoComplete="address-level2"
              className="text-field__control"
              id="checkout-city"
              maxLength={160}
              name="city"
              required
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-area">
              {translate("checkoutArea")}
            </label>
            <input
              className="text-field__control"
              id="checkout-area"
              maxLength={160}
              name="area"
              required
            />
          </div>
          <div className="text-field checkout-fields__wide">
            <label className="text-field__label" htmlFor="checkout-street">
              {translate("checkoutStreet")}
            </label>
            <input
              autoComplete="street-address"
              className="text-field__control"
              id="checkout-street"
              maxLength={300}
              name="street"
              required
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-building">
              {translate("checkoutBuilding")}
            </label>
            <input
              className="text-field__control"
              id="checkout-building"
              maxLength={100}
              name="building"
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-floor">
              {translate("checkoutFloor")}
            </label>
            <input
              className="text-field__control"
              id="checkout-floor"
              maxLength={40}
              name="floor"
            />
          </div>
          <div className="text-field">
            <label className="text-field__label" htmlFor="checkout-apartment">
              {translate("checkoutApartment")}
            </label>
            <input
              className="text-field__control"
              id="checkout-apartment"
              maxLength={40}
              name="apartment"
            />
          </div>
          <div className="text-field checkout-fields__wide">
            <label className="text-field__label" htmlFor="checkout-notes">
              {translate("checkoutDeliveryNotes")}
            </label>
            <textarea
              className="text-field__control"
              id="checkout-notes"
              maxLength={500}
              name="delivery_notes"
              rows={3}
            />
          </div>
        </div>
        <button
          className="ui-button ui-button--primary"
          onClick={moveToDelivery}
          type="button"
        >
          {translate("checkoutContinue")}
        </button>
      </fieldset>

      <fieldset className="checkout-step" hidden={step !== 2}>
        <legend>{translate("checkoutDeliveryStep")}</legend>
        <div className="checkout-payment-options">
          <label className="checkout-payment-option">
            <input
              checked={options.codEnabled}
              disabled={!options.codEnabled}
              name="payment_method"
              readOnly
              type="radio"
              value="cod"
            />
            <span>
              <strong>{translate("checkoutCod")}</strong>
              {options.codEnabled && options.codFeePiasters !== "0" && (
                <small>
                  {translate("checkoutCodFee", {
                    amount: formatPiasters(options.codFeePiasters, locale),
                  })}
                </small>
              )}
              {!options.codEnabled && (
                <small>{translate("checkoutCodUnavailable")}</small>
              )}
            </span>
          </label>
          <label className="checkout-payment-option">
            <input
              disabled
              name="payment_method"
              readOnly
              type="radio"
              value="online"
            />
            <span>
              <strong>{translate("checkoutOnline")}</strong>
              <small>
                {options.onlinePaymentsEnabled
                  ? translate("checkoutOnlineNotImplemented")
                  : translate("checkoutOnlineUnavailable")}
              </small>
            </span>
          </label>
        </div>
        <div className="checkout-discount">
          <label className="text-field__label" htmlFor="checkout-discount">
            {translate("checkoutDiscountCode")}
          </label>
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="text-field__control"
            id="checkout-discount"
            maxLength={64}
            name="discount_code"
          />
        </div>
        <div className="checkout-step__actions">
          <button
            className="ui-button ui-button--secondary"
            onClick={() => setStep(1)}
            type="button"
          >
            {translate("checkoutBack")}
          </button>
          <button
            className="ui-button ui-button--primary"
            disabled={quoting || !options.codEnabled || options.maintenanceMode}
            onClick={() => void getQuote()}
            type="button"
          >
            {quoting
              ? translate("checkoutQuoting")
              : translate("checkoutGetQuote")}
          </button>
        </div>
        {quote?.ok && (
          <button
            className="ui-button ui-button--secondary"
            onClick={() => setStep(3)}
            type="button"
          >
            {translate("checkoutReviewButton")}
          </button>
        )}
      </fieldset>

      {step === 3 && quote?.ok && contact && (
        <fieldset className="checkout-step">
          <legend>{translate("checkoutReviewStep")}</legend>
          <dl className="checkout-review">
            <div>
              <dt>{translate("checkoutSubtotal")}</dt>
              <dd>{formatPiasters(quote.subtotal_piasters, locale)}</dd>
            </div>
            <div>
              <dt>{translate("checkoutDiscount")}</dt>
              <dd>{formatPiasters(quote.discount_piasters, locale)}</dd>
            </div>
            <div>
              <dt>
                {translate("checkoutShipping")} ({quote.shipping_name})
              </dt>
              <dd>{formatPiasters(quote.shipping_piasters, locale)}</dd>
            </div>
            {quote.cod_fee_piasters !== "0" && (
              <div>
                <dt>{translate("checkoutCodFeeLabel")}</dt>
                <dd>{formatPiasters(quote.cod_fee_piasters, locale)}</dd>
              </div>
            )}
            <div className="checkout-review__total">
              <dt>{translate("checkoutTotal")}</dt>
              <dd>{formatPiasters(quote.total_piasters, locale)}</dd>
            </div>
          </dl>
          {options.freeShippingThresholdPiasters !== null &&
            BigInt(quote.subtotal_piasters) >=
              BigInt(options.freeShippingThresholdPiasters) && (
              <p className="checkout-form__success" role="status">
                {translate("freeShippingThresholdReached")}
              </p>
            )}
          {quote.discount_code && (
            <p className="checkout-form__success" role="status">
              {translate("checkoutDiscountApplied", {
                code: quote.discount_code,
              })}
            </p>
          )}
          <div className="checkout-review__destination">
            <p>{contact.customer_name}</p>
            <p>{contact.customer_phone}</p>
            <p>
              {contact.street}, {contact.area}, {contact.city}
            </p>
          </div>
          <div className="checkout-step__actions">
            <button
              className="ui-button ui-button--secondary"
              onClick={() => setStep(2)}
              type="button"
            >
              {translate("checkoutBack")}
            </button>
            <button
              className="ui-button ui-button--primary"
              disabled={
                submitting ||
                !idempotencyKey ||
                !quoteReady ||
                !canReview
              }
              type="submit"
            >
              {submitting
                ? translate("checkoutPlacingOrder")
                : translate("checkoutPlaceOrder")}
            </button>
          </div>
        </fieldset>
      )}

      {quoteError && (
        <p aria-live="polite" className="checkout-form__error" role="status">
          {translate(quoteError)}
        </p>
      )}
      {statusKey && (
        <p aria-live="polite" className="checkout-form__error" role="status">
          {translate(statusKey)}
        </p>
      )}
      {orderState.status === "idempotency_conflict" && (
        <button
          className="ui-button ui-button--secondary"
          onClick={() => setIdempotencyKey(rotateCheckoutAttemptKey())}
          type="button"
        >
          {translate("checkoutNewAttempt")}
        </button>
      )}
    </form>
  );
}
