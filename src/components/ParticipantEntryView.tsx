import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Home,
  ImagePlus,
  Loader2,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  calculateSubjectFeeBreakdown,
  formatSubmittedByLabel,
  normalizeRegLookupInput,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import { getUiText } from '../data/uiTextCatalog';
import { EventConfig, ParticipantRecord } from '../types/event';
import { downloadParticipantFormPdf } from '../utils/generateRegistrationPdf';
import { openRazorpayCheckout } from '../utils/razorpayCheckout';
import { showToast } from './ToastNotification';
import { QrCodeCanvas } from './QrCodeCanvas';
import {
  RegistrationForm,
  RegistrationSubmission,
} from './RegistrationForm';

interface ParticipantEntryViewProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  nextSerialNo: number;
  onRegister: (
    data: RegistrationSubmission,
    serverRecord?: ParticipantRecord
  ) => { ok: true; record: ParticipantRecord } | { ok: false; error: string };
  onSelectExisting: (
    participantId: string,
    serverRecord?: ParticipantRecord
  ) => void;
  onBackHome: () => void;
}

function generateUniquePayCode(): string {
  const digits = Math.floor(100000 + Math.random() * 900000);
  return `PAY-${digits}`;
}

function sanitizeGatewayUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
    ? `https://${trimmed}`
    : '';
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function compressPaymentProofFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 650_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.5);
        }
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.length < 1_800_000) {
          resolve(reader.result);
        } else {
          reject(new Error('Image too large or unsupported format.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

export const ParticipantEntryView: React.FC<ParticipantEntryViewProps> = ({
  event,
  participants,
  nextSerialNo,
  onRegister,
  onSelectExisting,
  onBackHome,
}) => {
  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const [mode, setMode] = useState<'register' | 'lookup'>('register');
  const [lookupQuery, setLookupQuery] = useState(() => `${regPrefix}-`);
  const [error, setError] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);

  const [pendingSubmission, setPendingSubmission] =
    useState<RegistrationSubmission | null>(null);
  const [showPaymentStep, setShowPaymentStep] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [proofLoading, setProofLoading] = useState(false);
  const [uniquePayCode, setUniquePayCode] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [upiAppOpened, setUpiAppOpened] = useState(false);
  const [confirmedRecord, setConfirmedRecord] =
    useState<ParticipantRecord | null>(null);
  const [confirmedPdfBusy, setConfirmedPdfBusy] = useState(false);
  const [copiedPassRegNo, setCopiedPassRegNo] = useState(false);
  const [serverPublicConfig, setServerPublicConfig] = useState<{
    activeMode?: 'test' | 'live';
    serverKeyId?: string | null;
    testKeyId?: string | null;
    liveKeyId?: string | null;
  } | null>(null);
  const [razorpayBusy, setRazorpayBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);

  const entryTopRef = useRef<HTMLDivElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLookupQuery((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || /^[A-Z0-9]{1,8}-$/.test(trimmed.toUpperCase())) {
        return `${regPrefix}-`;
      }
      return prev;
    });
  }, [regPrefix]);

  useEffect(() => {
    let active = true;
    fetch('/api/razorpay/public-config')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            activeMode?: 'test' | 'live';
            serverKeyId?: string | null;
            testKeyId?: string | null;
            liveKeyId?: string | null;
          } | null
        ) => {
          if (active && data) {
            setServerPublicConfig(data);
          }
        }
      )
      .catch(() => {
        // Ignore if status check unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const activePaymentMode = event.activeOnlinePaymentMode || 'gateway';
  const razorpayMode: 'test' | 'live' =
    event.razorpayMode === 'live' || event.razorpayMode === 'test'
      ? event.razorpayMode
      : serverPublicConfig?.activeMode || 'test';
  const legacyRazorpayKeyId = (event.razorpayKeyId || '').trim();
  const effectiveRazorpayKeyId =
    razorpayMode === 'live'
      ? (event.razorpayLiveKeyId || '').trim() ||
        (legacyRazorpayKeyId.toLowerCase().startsWith('rzp_live_')
          ? legacyRazorpayKeyId
          : '') ||
        (serverPublicConfig?.liveKeyId || '').trim()
      : (event.razorpayTestKeyId || '').trim() ||
        (legacyRazorpayKeyId.toLowerCase().startsWith('rzp_test_')
          ? legacyRazorpayKeyId
          : '') ||
        (serverPublicConfig?.testKeyId || '').trim() ||
        (serverPublicConfig?.serverKeyId || '').trim();
  const isRazorpayConfigured = Boolean(effectiveRazorpayKeyId);

  const pendingFeeBreakdown = pendingSubmission
    ? calculateSubjectFeeBreakdown(
        pendingSubmission.subjects,
        event,
        pendingSubmission.specialSubjects || [],
        { includeOnlineProcessingFee: true }
      )
    : null;

  const computedPendingFee = pendingSubmission
    ? Number(
        pendingSubmission.paidAmount ??
          pendingFeeBreakdown?.totalAmount ??
          0
      )
    : Number(event.registrationFee?.trim() || '100');

  const feeAmount = Number.isFinite(computedPendingFee)
    ? String(computedPendingFee)
    : '100';
  const numericFee = Number(feeAmount);
  const hasFee = !Number.isNaN(numericFee) && numericFee > 0;
  const upiId = (event.upiId || '').trim();
  const payeeName = (event.upiPayeeName || '').trim() || event.title;
  const gatewayName = (event.gatewayName || '').trim() || 'Razorpay';
  const gatewayUrl = sanitizeGatewayUrl(event.gatewayUrl);
  const customQrUrl = (event.customPaymentQrUrl || '').trim();

  const upiUri = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
        payeeName
      )}&am=${encodeURIComponent(hasFee ? feeAmount : '0')}&cu=INR&tn=${encodeURIComponent(
        uniquePayCode || 'ShishuUtsav'
      )}`
    : '';

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const q = lookupQuery.trim().toLowerCase();
    const emptyPrefix = `${regPrefix.toLowerCase()}-`;
    if (!q || q === emptyPrefix || q === regPrefix.toLowerCase()) {
      setError(
        `Enter your Unique Registration No. after ${regPrefix}- (e.g. ${regPrefix}-7K9M2PX).`
      );
      return;
    }

    const found = participants.find(
      (p) =>
        p.passCode.trim().toLowerCase() === q ||
        (p.paymentUniqueCode
          ? p.paymentUniqueCode.trim().toLowerCase() === q
          : false)
    );

    if (found) {
      onSelectExisting(found.id);
      return;
    }

    try {
      const res = await fetch('/api/registrations/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: lookupQuery.trim() }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          record?: ParticipantRecord;
        };
        if (data.ok && data.record) {
          onSelectExisting(data.record.id, data.record);
          return;
        }
      }
    } catch {
      // Fallback to local message
    }

    setError(getUiText(event, 'entry.lookupNotFound'));
  };

  const submitAuthoritativeRegistration = async (
    submission: RegistrationSubmission,
    extra: {
      paymentVerificationToken?: string;
      paymentUniqueCode?: string;
      paymentChannel?: string;
      paymentRef?: string;
      paymentProofUrl?: string;
    }
  ): Promise<{ ok: true; record: ParticipantRecord } | { ok: false; error: string }> => {
    try {
      const res = await fetch('/api/registrations/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...submission,
          ...extra,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        record?: ParticipantRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.record) {
        if (res.status >= 500) {
          showToast({
            title: 'Registration Server Error',
            message:
              data.error ||
              'The registration server returned an error. Please retry shortly.',
            variant: 'error',
            dedupeKey: 'participant-registration-submit',
            cooldownMs: 4000,
          });
        }
        return {
          ok: false,
          error: data.error || 'Registration could not be verified by server.',
        };
      }
      return { ok: true, record: data.record };
    } catch {
      showToast({
        title: 'Server Unreachable',
        message:
          'Could not reach the registration server. Please check your internet connection and retry.',
        variant: 'error',
        dedupeKey: 'participant-registration-submit',
        cooldownMs: 4000,
      });
      return {
        ok: false,
        error: 'Could not reach registration server. Please check connection and retry.',
      };
    }
  };

  const launchRazorpayAutoPay = async (
    submission: RegistrationSubmission,
    payCode: string
  ) => {
    const amountNum = Number(
      calculateSubjectFeeBreakdown(
        submission.subjects,
        event,
        submission.specialSubjects || [],
        { includeOnlineProcessingFee: true }
      ).totalAmount
    );

    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      const serverRes = await submitAuthoritativeRegistration(submission, {
        paymentChannel: 'Zero Fee',
        paymentUniqueCode: payCode,
      });
      if (!serverRes.ok) {
        setError(serverRes.error);
        return;
      }
      const res = onRegister(
        {
          ...submission,
          paymentMethod: 'Online',
          paymentStatus: serverRes.record.paymentStatus || 'confirmed',
          paymentChannel: 'Zero Fee',
          paidAmount: '0',
          formStatus: serverRes.record.formStatus,
        },
        serverRes.record
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPendingSubmission(null);
      setShowPaymentStep(false);
      setConfirmedRecord(res.record);
      return;
    }

    setRazorpayBusy(true);
    setError('');

    try {
      const orderRes = await fetch('/api/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: razorpayMode,
          amount: amountNum,
          subjects: submission.subjects,
          specialSubjects: submission.specialSubjects || [],
          keyId: effectiveRazorpayKeyId,
          receipt: payCode,
          notes: {
            name: submission.nameEnglish || submission.fullName,
            phone: submission.phone,
            division: submission.division,
            subjects: [...submission.subjects, ...(submission.specialSubjects || [])]
              .join(', ')
              .slice(0, 160),
          },
        }),
      });

      const orderData = (await orderRes.json()) as {
        error?: string;
        orderId?: string | null;
        amount?: number;
        currency?: string;
        keyId?: string;
      };

      if (!orderRes.ok || !orderData.keyId) {
        setError(
          orderData.error ||
            'Could not start Razorpay payment. Check Razorpay credentials in Admin Panel.'
        );
        setRazorpayBusy(false);
        return;
      }

      const combinedItemCount =
        submission.subjects.length + (submission.specialSubjects || []).length;

      const checkoutOutcome = await openRazorpayCheckout({
        keyId: orderData.keyId,
        amountInPaise: orderData.amount || Math.round(amountNum * 100),
        currency: orderData.currency || 'INR',
        orderId: orderData.orderId || null,
        name: (event.razorpayCheckoutName || '').trim() || event.title,
        description: `${combinedItemCount} Item${
          combinedItemCount === 1 ? '' : 's'
        } (${submission.division})`,
        themeColor: event.razorpayThemeColor || '#10B981',
        prefill: {
          name: submission.nameEnglish || submission.fullName,
          contact: submission.phone,
        },
        notes: {
          division: submission.division,
          payCode,
        },
      });

      if (checkoutOutcome.status === 'cancelled') {
        setError(
          'Razorpay payment popup was closed before completion. Click "Pay via Razorpay" below to complete payment.'
        );
        setRazorpayBusy(false);
        return;
      }

      if (checkoutOutcome.status === 'failed') {
        setError(checkoutOutcome.error);
        setRazorpayBusy(false);
        return;
      }

      // Verify Razorpay payment with server & obtain single-use HMAC verification token
      const verifyRes = await fetch('/api/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: razorpayMode,
          subjects: submission.subjects,
          specialSubjects: submission.specialSubjects || [],
          razorpay_payment_id: checkoutOutcome.response.razorpay_payment_id,
          razorpay_order_id: checkoutOutcome.response.razorpay_order_id,
          razorpay_signature: checkoutOutcome.response.razorpay_signature,
        }),
      });

      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        signatureVerified?: boolean;
        paymentId?: string;
        orderId?: string | null;
        paymentVerificationToken?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified || !verifyData.paymentVerificationToken) {
        setError(
          verifyData.error ||
            'Razorpay payment verification failed. Please contact Admin Support.'
        );
        setRazorpayBusy(false);
        return;
      }

      const serverRes = await submitAuthoritativeRegistration(submission, {
        paymentVerificationToken: verifyData.paymentVerificationToken,
        paymentUniqueCode: payCode,
        paymentChannel: gatewayName,
      });
      if (!serverRes.ok) {
        setError(serverRes.error);
        setRazorpayBusy(false);
        return;
      }

      const res = onRegister(
        {
          ...submission,
          paymentMethod: 'Online',
          paymentStatus: serverRes.record.paymentStatus || 'processing',
          paymentUniqueCode: payCode,
          paymentChannel: gatewayName,
          paymentRef: serverRes.record.paymentRef,
          paidAmount: serverRes.record.paidAmount || String(amountNum),
          razorpayPaymentId: serverRes.record.razorpayPaymentId,
          razorpayOrderId: serverRes.record.razorpayOrderId,
          razorpaySignatureVerified: serverRes.record.razorpaySignatureVerified,
          formStatus: serverRes.record.formStatus,
        },
        serverRes.record
      );

      if (!res.ok) {
        setError(res.error);
        setRazorpayBusy(false);
        return;
      }

      setPendingSubmission(null);
      setShowPaymentStep(false);
      setPaymentRef('');
      setPaymentProofUrl('');
      setUniquePayCode('');
      setUpiAppOpened(false);
      setError('');
      setCopiedPassRegNo(false);
      setRazorpayBusy(false);
      setConfirmedRecord(res.record);
    } catch {
      showToast({
        title: 'Payment Server Unreachable',
        message:
          'Network error while connecting to the registration payment server. Please retry.',
        variant: 'error',
        dedupeKey: 'participant-razorpay-network',
        cooldownMs: 4000,
      });
      setError(
        'Network error while connecting to Razorpay payment server. Please retry.'
      );
      setRazorpayBusy(false);
    }
  };

  const handleProceedToPayment = (data: RegistrationSubmission) => {
    if (event.upiEnabled === false) {
      setError('');
      setSubmitBusy(true);
      void submitAuthoritativeRegistration(data, {
        paymentChannel: 'Direct',
      })
        .then((serverRes) => {
          if (!serverRes.ok) {
            setError(serverRes.error);
            return;
          }
          const res = onRegister(
            {
              ...data,
              paymentMethod: 'Online',
              paymentStatus: serverRes.record.paymentStatus || 'confirmed',
              paymentChannel: 'Direct',
              paidAmount: serverRes.record.paidAmount || '0',
              formStatus: serverRes.record.formStatus,
            },
            serverRes.record
          );
          if (!res.ok) {
            setError(res.error);
            return;
          }
          setCopiedPassRegNo(false);
          setConfirmedRecord(res.record);
        })
        .finally(() => setSubmitBusy(false));
      return true;
    }

    const payCode = generateUniquePayCode();
    setError('');
    setPendingSubmission(data);
    setUniquePayCode(payCode);
    setPaymentProofUrl('');
    setUpiAppOpened(false);
    setShowPaymentStep(true);

    if (activePaymentMode === 'gateway' && isRazorpayConfigured) {
      void launchRazorpayAutoPay(data, payCode);
    }

    return true;
  };

  const handleProofFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setProofLoading(true);
    try {
      const compressed = await compressPaymentProofFile(file);
      setPaymentProofUrl(compressed);
    } catch {
      setError('Could not load this image. Please attach a valid JPG/PNG screenshot or take a camera photo.');
    } finally {
      setProofLoading(false);
    }
  };

  const handleConfirmPaymentAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSubmission || submitBusy) return;

    if (!paymentProofUrl) {
      setError(
        'Payment screenshot or camera photo is mandatory to confirm your payment.'
      );
      return;
    }

    if (event.requireUtr && !paymentRef.trim()) {
      setError(
        activePaymentMode === 'upi_redirect'
          ? 'Please enter your UPI Transaction / UTR Reference No.'
          : activePaymentMode === 'gateway'
          ? 'Please enter your Payment Gateway Transaction ID.'
          : 'Please enter your Payment Reference / UTR No.'
      );
      return;
    }

    const paymentChannel =
      activePaymentMode === 'upi_redirect'
        ? 'UPI Redirect'
        : activePaymentMode === 'gateway'
        ? gatewayName
        : 'QR Code';

    setSubmitBusy(true);
    setError('');

    const serverRes = await submitAuthoritativeRegistration(pendingSubmission, {
      paymentUniqueCode: uniquePayCode,
      paymentChannel,
      paymentRef: paymentRef.trim() || undefined,
      paymentProofUrl,
    });
    setSubmitBusy(false);

    if (!serverRes.ok) {
      setError(serverRes.error);
      return;
    }

    const res = onRegister(
      {
        ...pendingSubmission,
        paymentMethod: 'Online',
        paymentStatus: 'processing',
        paymentUniqueCode: uniquePayCode,
        paymentChannel,
        paymentRef: paymentRef.trim() || undefined,
        paymentProofUrl,
        paidAmount: serverRes.record.paidAmount || feeAmount,
        formStatus: serverRes.record.formStatus,
      },
      serverRes.record
    );

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setPendingSubmission(null);
    setShowPaymentStep(false);
    setPaymentRef('');
    setPaymentProofUrl('');
    setUniquePayCode('');
    setUpiAppOpened(false);
    setError('');
    setCopiedPassRegNo(false);
    setConfirmedRecord(res.record);
  };

  const handleOkAfterConfirm = () => {
    setConfirmedRecord(null);
    setCopiedPassRegNo(false);
    setPendingSubmission(null);
    setShowPaymentStep(false);
    setError('');
    setMode('register');
    entryTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyConfirmedRegNo = () => {
    if (!confirmedRecord) return;
    navigator.clipboard?.writeText(confirmedRecord.passCode).then(() => {
      setCopiedPassRegNo(true);
      setTimeout(() => setCopiedPassRegNo(false), 1800);
    });
  };

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyUniqueCode = async () => {
    if (!uniquePayCode) return;
    try {
      await navigator.clipboard.writeText(uniquePayCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div ref={entryTopRef} className="w-full max-w-2xl mx-auto px-4 sm:px-6 pb-12 pt-4">
      <button
        type="button"
        onClick={onBackHome}
        aria-label="Back to Home"
        className="ios-glass-pill inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full text-white text-sm font-semibold mb-6 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4 text-[#389BFF]" />
        <Home className="h-4 w-4 text-white/80" />
        <span>{getUiText(event, 'brand.backHomeBtn')}</span>
      </button>

      {showSchedule ? (
        <section className="settings-slide-in ios-glass-card rounded-[26px] overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-white/12 bg-white/[0.04] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowSchedule(false)}
                aria-label="Back to registration"
                className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-[0.96] border border-white/15 text-[13px] font-semibold text-[#389BFF] inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{getUiText(event, 'entry.backBtn')}</span>
              </button>

              <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                <Calendar className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-xl font-bold text-white truncate">
                  {getUiText(event, 'entry.scheduleHeading')}
                </h2>
                <p className="text-xs text-neutral-400 truncate">
                  {event.dateLabel} · {event.timeLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-2">
                <Calendar className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-white font-medium block">
                    {event.dateLabel}
                  </span>
                  <span className="text-neutral-400 block mt-0.5">
                    {event.timeLabel}
                  </span>
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-2">
                <MapPin className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-white font-medium block">
                    {event.venue}
                  </span>
                  <span className="text-neutral-400 block mt-0.5">
                    {event.city}
                  </span>
                </div>
              </div>
            </div>

            {event.schedule.length === 0 ? (
              <p className="text-xs text-neutral-400 py-2">
                {getUiText(event, 'entry.scheduleEmpty')}
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {event.schedule.map((slot) => (
                  <div
                    key={slot.id}
                    className="py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">
                        {slot.title}
                      </p>
                      <p className="text-xs text-neutral-400">
                        {slot.stage} · {slot.speaker}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-xs text-amber-300 tabular-nums block">
                        {slot.time}
                      </span>
                      {slot.date && (
                        <span className="text-[11px] text-neutral-400 block">
                          {slot.date}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          <div className="ios-glass-card rounded-[28px] p-5 sm:p-6 settings-slide-back">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/12">
          <div>
            <p className="text-xs font-semibold text-[#30D158]">{event.title}</p>
            <h1 className="font-display text-xl font-bold text-white mt-0.5">
              {showPaymentStep
                ? getUiText(event, 'entry.headingPayment')
                : getUiText(event, 'entry.headingRegister')}
            </h1>
          </div>

          {!showPaymentStep && (
            <div className="ios-segmented flex items-center gap-1 p-1 rounded-full shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#30D158] text-neutral-950 shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {getUiText(event, 'entry.tabNewPass')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('lookup');
                  setLookupQuery((prev) =>
                    prev.trim() ? prev : `${regPrefix}-`
                  );
                  setError('');
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
                  mode === 'lookup'
                    ? 'bg-[#30D158] text-neutral-950 shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {getUiText(event, 'entry.tabFindPass')}
              </button>
            </div>
          )}
        </div>

        {mode === 'register' ? (
          !event.registrationOpen ? (
            <div className="mt-5 p-5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-center space-y-2">
              <Lock className="h-6 w-6 text-rose-400 mx-auto" />
              <p className="text-sm font-semibold text-white">
                {event.registrationClosedLabel || 'Registration Closed'}
              </p>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {event.registrationClosedMessage ||
                  'Registration timeline has ended. New entries are no longer accepted.'}
              </p>
            </div>
          ) : showPaymentStep && pendingSubmission ? (
            <form
              onSubmit={(e) => void handleConfirmPaymentAndSubmit(e)}
              className="mt-5 space-y-5"
            >
              {/* Form Summary before Payment */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-2.5">
                <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-white/10">
                  <div>
                    <p className="text-sm font-bold text-white">
                      {pendingSubmission.nameEnglish}
                      {pendingSubmission.nameBengali
                        ? ` (${pendingSubmission.nameBengali})`
                        : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-neutral-400 block">
                      {getUiText(event, 'payment.payableAmountLabel')}
                    </span>
                    <span className="font-mono text-lg font-bold text-emerald-400 tabular-nums">
                      {hasFee ? `₹${feeAmount}` : 'Free'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-300">
                  <div>
                    <span className="text-neutral-400">বিভাগ:</span>{' '}
                    <span className="text-amber-300 font-medium">
                      {pendingSubmission.division}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-400">মোবাইল:</span>{' '}
                    <span className="font-mono text-white">
                      {pendingSubmission.phone}
                    </span>
                  </div>
                  {pendingSubmission.subjects.length > 0 && (
                    <div className="sm:col-span-2">
                      <span className="text-neutral-400">৯) বিষয়:</span>{' '}
                      <span className="text-white">
                        {pendingSubmission.subjects.join(' · ')}
                      </span>
                    </div>
                  )}
                  {pendingSubmission.specialSubjects &&
                    pendingSubmission.specialSubjects.length > 0 && (
                      <div className="sm:col-span-2">
                        <span className="text-[#64B5F6]">১০) বিশেষ বিষয়:</span>{' '}
                        <span className="text-white">
                          {pendingSubmission.specialSubjects.join(' · ')}
                        </span>
                      </div>
                    )}
                </div>
              </div>

              {/* Active Admin-Selected Payment Option Banner */}
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                    {activePaymentMode === 'qr' ? (
                      <QrCode className="h-4 w-4" />
                    ) : activePaymentMode === 'gateway' ? (
                      <CreditCard className="h-4 w-4" />
                    ) : (
                      <Smartphone className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">
                      UPI Only
                    </p>
                    <p className="text-[11px] text-emerald-200/80">
                      {activePaymentMode === 'qr'
                        ? 'Scan the official QR, attach your screenshot/photo below. Status stays Processing until Admin verifies.'
                        : activePaymentMode === 'gateway'
                        ? 'Pay on the gateway, attach your screenshot/photo below. Status stays Processing until Admin verifies.'
                        : event.upiDescription ||
                          'Pay via UPI app with your Unique Code. Status stays Processing until Admin confirms.'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-mono text-xs font-bold text-emerald-300 block">
                    {hasFee ? `₹${feeAmount}` : 'Free'}
                  </span>
                  {pendingFeeBreakdown && pendingFeeBreakdown.processingFee > 0 && (
                    <span className="text-[10px] text-amber-200/90 font-mono block">
                      Incl. +₹{pendingFeeBreakdown.processingFee}{' '}
                      {pendingFeeBreakdown.processingFeeLabel}
                    </span>
                  )}
                </div>
              </div>

              {event.paymentInstructions && (
                <p className="text-xs text-neutral-300 bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5">
                  {event.paymentInstructions}
                </p>
              )}

              {/* OPTION 1: Admin Uploaded Custom Payment QR */}
              {activePaymentMode === 'qr' && (
                <div className="p-5 rounded-xl bg-white/[0.03] border border-white/15 flex flex-col items-center text-center gap-4">
                  {customQrUrl ? (
                    <>
                      <div className="p-3 rounded-2xl bg-white shadow-lg inline-block">
                        <img
                          src={customQrUrl}
                          alt="Official Payment QR"
                          className="w-48 h-48 object-contain"
                        />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-white">
                          Scan with any UPI app to pay {hasFee ? `₹${feeAmount}` : ''}
                        </p>
                        <p className="text-[11px] text-neutral-400">
                          After payment, attach your mandatory screenshot/photo below. Payment stays in Processing until Admin verifies.
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="py-4 space-y-1.5">
                      <QrCode className="h-8 w-8 text-amber-400 mx-auto opacity-80" />
                      <p className="text-xs font-semibold text-amber-200">
                        Payment QR Not Uploaded Yet
                      </p>
                      <p className="text-[11px] text-neutral-400 max-w-sm">
                        Admin has selected QR mode, but has not uploaded the payment QR image yet.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* OPTION 2: Razorpay Auto-Pay Gateway OR Fallback Payment Page Link */}
              {activePaymentMode === 'gateway' && (
                <div className="p-5 rounded-xl bg-white/[0.03] border border-white/15 space-y-4">
                  {isRazorpayConfigured ? (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-white flex flex-wrap items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-emerald-400" />
                            <span>
                              UPI Only · {gatewayName} Auto-Checkout
                            </span>
                            {razorpayMode === 'test' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-200">
                                TEST MODE
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-neutral-300 mt-1">
                            Pay exact ₹{feeAmount} for{' '}
                            {pendingSubmission.subjects.length +
                              (pendingSubmission.specialSubjects || []).length}{' '}
                            selected item(s). Payment &amp; form verification complete automatically on success.
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={razorpayBusy}
                          onClick={() =>
                            void launchRazorpayAutoPay(
                              pendingSubmission,
                              uniquePayCode
                            )
                          }
                          className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                        >
                          {razorpayBusy ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Processing Razorpay...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-4 w-4" />
                              <span>Pay ₹{feeAmount} via Razorpay</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-[11px] text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Auto-Confirm:{' '}
                          <strong>
                            {event.autoConfirmRazorpay !== false ? 'ON' : 'OFF'}
                          </strong>{' '}
                          · Auto-Verify:{' '}
                          <strong>
                            {event.autoVerifyRazorpay !== false ? 'ON' : 'OFF'}
                          </strong>
                        </span>
                        <span className="font-mono text-white">
                          Code: {uniquePayCode}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          UPI Only
                        </p>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          {gatewayUrl
                            ? 'Click below to open the payment gateway and complete your fee payment.'
                            : 'Razorpay Key ID is not configured yet in Admin Panel → Payment Mode.'}
                        </p>
                      </div>
                      {gatewayUrl && (
                        <a
                          href={gatewayUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0"
                        >
                          <span>Pay on Gateway</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* OPTION 3: Admin UPI ID Redirect + Unique Code + Processing */}
              {activePaymentMode === 'upi_redirect' && (
                <div className="space-y-4">
                  {/* Unique Verification Code Card */}
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-amber-300 shrink-0" />
                        <span className="text-xs font-semibold text-amber-200">
                          Unique Payment Verification Code
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyUniqueCode}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Code Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Code</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="px-4 py-3 rounded-xl bg-neutral-950/80 border border-amber-500/30 flex items-center justify-between gap-3">
                      <span className="font-mono text-xl font-bold tracking-wider text-amber-300 tabular-nums">
                        {uniquePayCode}
                      </span>
                      <span className="text-[11px] font-medium text-amber-200/90">
                        Status after submit: Processing
                      </span>
                    </div>

                    <p className="text-[11px] text-neutral-300 leading-relaxed">
                      This unique code is automatically attached to your UPI payment note. After submitting, your pass enters{' '}
                      <strong className="text-amber-300">Processing</strong> and will show{' '}
                      <strong className="text-emerald-300">Successful</strong> once Admin verifies and confirms your payment.
                    </p>
                  </div>

                  {/* UPI Redirect & QR */}
                  {upiId ? (
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/15 flex flex-col sm:flex-row items-center gap-5">
                      <div className="shrink-0">
                        <QrCodeCanvas
                          value={upiUri}
                          size={140}
                          label={`UPI Pay ₹${feeAmount}`}
                          downloadFilename={`${event.id}-upi-pay.png`}
                        />
                      </div>
                      <div className="space-y-2.5 text-center sm:text-left flex-1">
                        <div>
                          <p className="text-xs font-semibold text-white">
                            Pay {hasFee ? `₹${feeAmount}` : ''} to Admin UPI ID
                          </p>
                          <p className="text-xs font-mono text-emerald-300 break-all mt-0.5">
                            {upiId}
                          </p>
                          <p className="text-[11px] text-neutral-400 mt-0.5">
                            Payee: {payeeName} · Note: {uniquePayCode}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <a
                            href={upiUri}
                            onClick={() => setUpiAppOpened(true)}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Smartphone className="h-3.5 w-3.5" />
                            <span>Pay via UPI App</span>
                          </a>
                          <button
                            type="button"
                            onClick={handleCopyUpi}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedUpi ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span>UPI Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy UPI ID</span>
                              </>
                            )}
                          </button>
                        </div>

                        {upiAppOpened && (
                          <p className="text-[11px] text-emerald-300">
                            UPI app triggered. Complete payment in your UPI app, then click Submit below.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                      Admin UPI ID is not configured yet. Please set Admin UPI ID inside Admin Console → Payment Mode.
                    </div>
                  )}
                </div>
              )}

              {!(activePaymentMode === 'gateway' && isRazorpayConfigured) && (
                <>
                  <label className="block">
                    <span className="text-xs font-medium text-neutral-300">
                      {activePaymentMode === 'gateway'
                        ? 'Gateway Transaction / Payment ID '
                        : `${getUiText(event, 'payment.utrLabel')} `}
                      {event.requireUtr ? (
                        <span className="text-rose-400">*</span>
                      ) : (
                        '(Optional)'
                      )}
                    </span>
                    <input
                      type="text"
                      required={Boolean(event.requireUtr)}
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder={
                        activePaymentMode === 'gateway'
                          ? 'Enter Payment Gateway Transaction ID'
                          : getUiText(event, 'payment.utrPlaceholder')
                      }
                      className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl bg-white/5 border border-white/15 text-sm font-mono text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </label>

                  {/* Mandatory Payment Screenshot / Camera Photo Proof */}
                  <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-white">
                          {getUiText(event, 'payment.proofTitle')}{' '}
                          <span className="text-rose-400">*</span>
                        </span>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          {getUiText(event, 'payment.proofSubtitle')}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          paymentProofUrl
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                        }`}
                      >
                        {paymentProofUrl ? 'Attached ✓' : 'Required'}
                      </span>
                    </div>

                    {/* Hidden inputs for Gallery Screenshot and Direct Camera Capture */}
                    <input
                      ref={screenshotInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleProofFileChange}
                      className="sr-only"
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleProofFileChange}
                      className="sr-only"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={proofLoading}
                        onClick={() => screenshotInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <ImagePlus className="h-4 w-4 text-emerald-400" />
                        <span>
                          {proofLoading
                            ? 'Processing...'
                            : paymentProofUrl
                            ? 'Change Screenshot'
                            : getUiText(event, 'payment.attachScreenshotBtn')}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={proofLoading}
                        onClick={() => cameraInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4 text-amber-400" />
                        <span>{getUiText(event, 'payment.takePhotoBtn')}</span>
                      </button>
                    </div>

                    {paymentProofUrl && (
                      <div className="p-3 rounded-xl bg-neutral-950/75 border border-emerald-500/30 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={paymentProofUrl}
                            alt="Attached payment proof preview"
                            className="h-16 w-16 rounded-lg object-cover border border-white/15 shrink-0 bg-black"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                              <Check className="h-3.5 w-3.5 shrink-0" />
                              <span>Payment Proof Ready</span>
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                              Admin will verify this screenshot/photo.
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPaymentProofUrl('')}
                          aria-label="Remove payment proof"
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-white/15 hover:bg-rose-500/20 text-xs text-neutral-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {error && (
                <p className="text-xs text-rose-400" role="alert">
                  {error}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  disabled={razorpayBusy}
                  onClick={() => setShowPaymentStep(false)}
                  className="min-h-[48px] px-5 py-3 rounded-full bg-white/[0.08] border border-white/15 hover:bg-white/[0.14] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60"
                >
                  <ArrowLeft className="h-4 w-4 text-[#389BFF]" />
                  <span>{getUiText(event, 'payment.backToEditBtn')}</span>
                </button>
                {!(activePaymentMode === 'gateway' && isRazorpayConfigured) && (
                  <button
                    type="submit"
                    disabled={submitBusy}
                    className="flex-1 min-h-[48px] px-6 py-3 rounded-full bg-[#30D158] hover:bg-[#34E05F] active:scale-[0.98] text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 shadow-[0_10px_28px_rgba(48,209,88,0.28)]"
                  >
                    <span>
                      {submitBusy
                        ? 'Submitting...'
                        : getUiText(event, 'payment.submitProofBtn')}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="mt-5">
              <RegistrationForm
                event={event}
                nextSerialNo={nextSerialNo}
                allowCashPayment={false}
                requirePreviewConfirm={true}
                submittedByLabel="Self (Participant)"
                submitLabel={getUiText(event, 'form.submitBtnOnline')}
                externalError={error}
                initialData={pendingSubmission || undefined}
                onSubmit={handleProceedToPayment}
              />
            </div>
          )
        ) : (
          <form onSubmit={(e) => void handleLookupSubmit(e)} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-white/75">
                {getUiText(event, 'entry.lookupLabel')}
              </span>
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) =>
                  setLookupQuery(
                    normalizeRegLookupInput(e.target.value, regPrefix)
                  )
                }
                placeholder={`e.g. ${regPrefix}-7K9M2PX`}
                className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm font-mono uppercase placeholder:text-white/40"
              />
            </label>

            {error && (
              <p className="text-xs text-[#FF453A]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="ios-primary-cta w-full min-h-[50px] px-5 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{getUiText(event, 'entry.lookupBtn')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>

      {/* Event Date, Time & Schedule — iOS Grouped List Row (>) */}
      <div className="mt-5 ios-glass-card rounded-[24px] overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setShowSchedule(true);
            entryTopRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-white/[0.06] active:bg-white/[0.1] transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-10 w-10 rounded-[11px] bg-[#FF9F0A]/18 border border-[#FF9F0A]/35 flex items-center justify-center text-[#FFD60A] shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
              <Calendar className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] sm:text-base font-semibold text-white truncate">
                {getUiText(event, 'entry.scheduleHeading')}
              </h2>
            </div>
          </div>

          <ChevronRight className="h-4 w-4 text-white/40 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all shrink-0" />
        </button>
      </div>
        </>
      )}

      {typeof document !== 'undefined' &&
        confirmedRecord &&
        createPortal(
          <div className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[30px] border-[#30D158]/40 p-6 space-y-5 text-center">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
                  {confirmedRecord.paymentStatus === 'processing'
                    ? 'Submitted for Verification'
                    : 'Payment Confirmed & Auto-Verified'}
                </p>
                <h3 className="font-display text-lg font-bold text-white">
                  {confirmedRecord.nameEnglish || confirmedRecord.fullName}
                </h3>
                <p className="text-xs text-neutral-400 tabular-nums">
                  {confirmedRecord.formStatus || 'Verified'}
                  {confirmedRecord.paidAmount
                    ? ` · Paid ₹${confirmedRecord.paidAmount}`
                    : ''}
                </p>
                <p className="text-[11px] text-amber-300 font-medium">
                  Submitted By: {formatSubmittedByLabel(confirmedRecord, event)}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200 block">
                  Unique Registration No.
                </span>
                <div className="flex items-center justify-center gap-2.5">
                  <span className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-wider tabular-nums">
                    {confirmedRecord.passCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyConfirmedRegNo}
                    aria-label="Copy Unique Registration No."
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-black/35 hover:bg-black/55 border border-white/15 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedPassRegNo ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {confirmedRecord.razorpayPaymentId ? (
                  <p className="text-[11px] font-mono text-emerald-200 tabular-nums pt-0.5">
                    Razorpay Payment ID: {confirmedRecord.razorpayPaymentId}
                    {confirmedRecord.razorpaySignatureVerified ? ' · Verified ✓' : ''}
                  </p>
                ) : confirmedRecord.paymentUniqueCode ? (
                  <p className="text-[11px] font-mono text-amber-200 tabular-nums pt-0.5">
                    Payment Code: {confirmedRecord.paymentUniqueCode}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={confirmedPdfBusy}
                  onClick={() => {
                    setConfirmedPdfBusy(true);
                    void downloadParticipantFormPdf(
                      confirmedRecord,
                      event
                    ).finally(() => setConfirmedPdfBusy(false));
                  }}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {confirmedPdfBusy
                      ? 'Generating Form PDF...'
                      : getUiText(event, 'payment.confirmPopupDownloadBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleOkAfterConfirm}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>{getUiText(event, 'payment.confirmPopupOkBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmedRecord.id;
                    setConfirmedRecord(null);
                    onSelectExisting(id);
                  }}
                  className="w-full min-h-[40px] px-4 py-2 rounded-full border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>
                    {confirmedRecord.paymentStatus === 'confirmed'
                      ? 'Open My Verified Pass'
                      : 'View Pass'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
