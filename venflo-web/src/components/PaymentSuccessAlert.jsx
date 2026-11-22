import './PaymentSuccessAlert.css';

/**
 * Animated payment alert card adapted from Uiverse.io (chase2k25/nice-bobcat-53).
 * Supports `variant="success"` (default) and `variant="failed"`.
 */
export default function PaymentSuccessAlert({
  label,
  onClick,
  ariaLabel,
  autoAnimate = true,
  variant = 'success',
}) {
  const isFailed = variant === 'failed';
  const resolvedLabel = label ?? (isFailed ? 'Payment Failed' : 'Payment Paid!');
  const resolvedAriaLabel =
    ariaLabel ??
    (isFailed
      ? 'Payment failed — try again or use a different payment method'
      : 'Payment successful — view billing details');

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={resolvedAriaLabel}
      className={`vf-pay-alert-container${autoAnimate ? ' vf-pay-alert-container--active' : ''}${
        isFailed ? ' vf-pay-alert-container--failed' : ''
      }`}
    >
      <div className="vf-pay-alert-left-side">
        <div className="vf-pay-alert-card">
          <div className="vf-pay-alert-card-line" />
          <div className="vf-pay-alert-buttons" />
        </div>
        <div className="vf-pay-alert-post">
          <div className="vf-pay-alert-post-line" />
          <div className="vf-pay-alert-screen">
            <div className="vf-pay-alert-icon">{isFailed ? '✕' : '!'}</div>
          </div>
          <div className="vf-pay-alert-numbers" />
          <div className="vf-pay-alert-numbers-line2" />
        </div>
      </div>
      <div className="vf-pay-alert-right-side">
        <div className="vf-pay-alert-new">{resolvedLabel}</div>
        <svg
          className="vf-pay-alert-arrow"
          xmlns="http://www.w3.org/2000/svg"
          width="512"
          height="512"
          viewBox="0 0 451.846 451.847"
          aria-hidden="true"
        >
          <path
            d="M345.441 248.292L151.154 442.573c-12.359 12.365-32.397 12.365-44.75 0-12.354-12.354-12.354-32.391 0-44.744L278.318 225.92 106.409 54.017c-12.354-12.359-12.354-32.394 0-44.748 12.354-12.359 32.391-12.359 44.75 0l194.287 194.284c6.177 6.18 9.262 14.271 9.262 22.366 0 8.099-3.091 16.196-9.267 22.373z"
            fill={isFailed ? '#fdecec' : '#e0f7fa'}
          />
        </svg>
      </div>
    </button>
  );
}
