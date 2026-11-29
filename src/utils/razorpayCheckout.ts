export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (
    event: 'payment.failed',
    handler: (resp: { error?: { description?: string; reason?: string } }) => void
  ) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayCheckoutInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => {
        scriptPromise = null;
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export interface LaunchRazorpayParams {
  keyId: string;
  amountInPaise: number;
  currency?: string;
  orderId?: string | null;
  name: string;
  description: string;
  themeColor?: string;
  prefill?: {
    name?: string;
    contact?: string;
    email?: string;
  };
  notes?: Record<string, string>;
}

export type RazorpayLaunchOutcome =
  | { status: 'success'; response: RazorpaySuccessResponse }
  | { status: 'cancelled' }
  | { status: 'failed'; error: string };

export async function openRazorpayCheckout(
  params: LaunchRazorpayParams
): Promise<RazorpayLaunchOutcome> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    return {
      status: 'failed',
      error:
        'Could not load Razorpay Checkout script. Please check your internet connection and try again.',
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: RazorpayLaunchOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const options: Record<string, unknown> = {
      key: params.keyId,
      amount: params.amountInPaise,
      currency: params.currency || 'INR',
      name: params.name,
      description: params.description,
      prefill: params.prefill || {},
      notes: params.notes || {},
      theme: {
        color: params.themeColor || '#10B981',
      },
      handler: (response: RazorpaySuccessResponse) => {
        finish({ status: 'success', response });
      },
      modal: {
        ondismiss: () => {
          finish({ status: 'cancelled' });
        },
        escape: true,
      },
    };

    if (params.orderId) {
      options.order_id = params.orderId;
    }

    try {
      const RazorpayCtor = window.Razorpay!;
      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', (resp) => {
        finish({
          status: 'failed',
          error:
            resp?.error?.description ||
            resp?.error?.reason ||
            'Payment failed in Razorpay Checkout.',
        });
      });
      rzp.open();
    } catch (err) {
      finish({
        status: 'failed',
        error:
          err instanceof Error
            ? err.message
            : 'Unable to initialize Razorpay Checkout.',
      });
    }
  });
}
