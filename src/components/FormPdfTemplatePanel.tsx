import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { sanitizeRegPrefix } from '../data/eventDefaults';
import {
  EventConfig,
  FormBgBlendStyle,
  FormBgImageMeta,
  FormPdfTemplateMeta,
  ParticipantRecord,
  PdfStampPosition,
} from '../types/event';
import {
  downloadParticipantFormPdf,
  fetchFormBgImageMeta,
  fetchFormPdfTemplateMeta,
} from '../utils/generateRegistrationPdf';

interface FormPdfTemplatePanelProps {
  event: EventConfig;
  sampleParticipant?: ParticipantRecord;
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  readOnly?: boolean;
}

const STAMP_POSITION_OPTIONS: {
  id: PdfStampPosition;
  label: string;
  hint: string;
}[] = [
  { id: 'top-right', label: 'Top Right (Recommended)', hint: 'Pages 2–N upper-right' },
  { id: 'top-left', label: 'Top Left', hint: 'Pages 2–N upper-left' },
  { id: 'top-center', label: 'Top Center', hint: 'Pages 2–N top center' },
  { id: 'bottom-right', label: 'Bottom Right', hint: 'Pages 2–N bottom-right' },
];

function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

const BLEND_STYLE_OPTIONS: {
  id: FormBgBlendStyle;
  label: string;
  hint: string;
}[] = [
  { id: 'watermark', label: 'Soft Watermark', hint: 'Feathered pastel wash (Best readability)' },
  { id: 'tint', label: 'Balanced Tint', hint: 'Even full-page subtle backdrop' },
  { id: 'multiply', label: 'Print Blend', hint: 'Classic paper multiply blend' },
];

export const FormPdfTemplatePanel: React.FC<FormPdfTemplatePanelProps> = ({
  event,
  sampleParticipant,
  adminToken,
  onAdminTokenChange,
  readOnly = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const [meta, setMeta] = useState<FormPdfTemplateMeta>({
    exists: false,
    fileName: null,
    pageCount: 0,
    sizeBytes: 0,
    updatedAt: null,
    stampPosition: 'top-right',
  });
  const [bgMeta, setBgMeta] = useState<FormBgImageMeta>({
    exists: false,
    fileName: null,
    mimeType: null,
    sizeBytes: 0,
    opacity: 0.25,
    blendStyle: 'watermark',
    updatedAt: null,
  });
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [envPasscodeActive, setEnvPasscodeActive] = useState(false);
  const [passcodeClaimed, setPasscodeClaimed] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [bgUploadBusy, setBgUploadBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadState = async () => {
    setLoadingMeta(true);
    try {
      const [tplMeta, formBgMeta, pubRes] = await Promise.all([
        fetchFormPdfTemplateMeta(),
        fetchFormBgImageMeta(),
        fetch('/api/razorpay/public-config').catch(() => null),
      ]);
      setMeta(tplMeta);
      setBgMeta(formBgMeta);
      if (pubRes && pubRes.ok) {
        const pubData = (await pubRes.json()) as {
          envPasscodeActive?: boolean;
          adminPasscodeClaimed?: boolean;
        };
        setEnvPasscodeActive(Boolean(pubData.envPasscodeActive));
        setPasscodeClaimed(Boolean(pubData.adminPasscodeClaimed));
      }
    } finally {
      setLoadingMeta(false);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleUnlockOrClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!passcodeInput.trim()) {
      setErrorMsg('Enter Server Admin Passcode to unlock PDF upload.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint =
        !passcodeClaimed && !envPasscodeActive
          ? '/api/admin/claim-passcode'
          : '/api/admin/unlock';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setErrorMsg(data.error || 'Passcode verification failed.');
        return;
      }
      onAdminTokenChange(data.token);
      setPasscodeInput('');
      setPasscodeClaimed(true);
      setStatusMsg('Admin session unlocked. You can now upload or manage Form PDF.');
    } catch {
      setErrorMsg('Could not reach backend server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePdfFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || readOnly || !adminToken) return;

    setErrorMsg('');
    setStatusMsg('');

    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setErrorMsg('Please select a valid .pdf file.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('PDF size must be 15 MB or smaller.');
      return;
    }

    setUploadBusy(true);
    try {
      const arrBuf = await file.arrayBuffer();
      const pdfBase64 = arrayBufferToBase64(arrBuf);

      const res = await fetch('/api/form-template', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          pdfBase64,
          stampPosition: meta.stampPosition || 'top-right',
        }),
      });

      const data = (await res.json()) as FormPdfTemplateMeta & {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg(data.error || 'Could not upload PDF template.');
        return;
      }

      setMeta({
        exists: Boolean(data.exists),
        fileName: data.fileName || file.name,
        pageCount: data.pageCount || 1,
        sizeBytes: data.sizeBytes || file.size,
        updatedAt: data.updatedAt || Date.now(),
        stampPosition: data.stampPosition || 'top-right',
      });
      setStatusMsg(
        `Uploaded "${data.fileName || file.name}" (${data.pageCount} page${
          data.pageCount === 1 ? '' : 's'
        }). Page 1 will auto-fill form details${
          (data.pageCount || 0) > 1
            ? ` and Pages 2–${data.pageCount} will auto-stamp Unique Reg. No.`
            : '.'
        }`
      );
    } catch {
      setErrorMsg('Upload failed. Please check the PDF file and try again.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleChangeStampPosition = async (nextPos: PdfStampPosition) => {
    if (readOnly) return;
    setErrorMsg('');
    setStatusMsg('');
    setMeta((prev) => ({ ...prev, stampPosition: nextPos }));

    if (!meta.exists || !adminToken) return;

    setUploadBusy(true);
    try {
      const res = await fetch('/api/form-template', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ stampPosition: nextPos }),
      });
      const data = (await res.json()) as FormPdfTemplateMeta & { error?: string };
      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg(data.error || 'Could not save stamp position.');
        return;
      }
      setMeta({
        exists: Boolean(data.exists),
        fileName: data.fileName,
        pageCount: data.pageCount,
        sizeBytes: data.sizeBytes,
        updatedAt: data.updatedAt,
        stampPosition: data.stampPosition || nextPos,
      });
      setStatusMsg('Updated Reg. No. stamp position for Pages 2–N.');
    } catch {
      setErrorMsg('Could not update stamp position.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (readOnly || !adminToken) return;
    setErrorMsg('');
    setStatusMsg('');
    setUploadBusy(true);
    try {
      const res = await fetch('/api/form-template', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg('Could not remove PDF template.');
        return;
      }
      setMeta({
        exists: false,
        fileName: null,
        pageCount: 0,
        sizeBytes: 0,
        updatedAt: null,
        stampPosition: 'top-right',
      });
      setStatusMsg(
        'PDF template removed. Downloads will use clean standard A4 form PDF until a new template is uploaded.'
      );
    } catch {
      setErrorMsg('Could not remove PDF template.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleBgImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || readOnly || !adminToken) return;

    setErrorMsg('');
    setStatusMsg('');

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const lowerName = file.name.toLowerCase();
    if (
      !validTypes.includes(file.type) &&
      !lowerName.endsWith('.png') &&
      !lowerName.endsWith('.jpg') &&
      !lowerName.endsWith('.jpeg') &&
      !lowerName.endsWith('.webp')
    ) {
      setErrorMsg('Please select a PNG, JPG/JPEG, or WebP photo.');
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Background photo must be 8 MB or smaller.');
      return;
    }

    setBgUploadBusy(true);
    try {
      const arrBuf = await file.arrayBuffer();
      const imageBase64 = arrayBufferToBase64(arrBuf);
      const res = await fetch('/api/form-bg', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          imageBase64,
          opacity: bgMeta.opacity,
          blendStyle: bgMeta.blendStyle,
        }),
      });
      const data = (await res.json()) as FormBgImageMeta & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg(data.error || 'Could not upload background photo.');
        return;
      }
      setBgMeta({
        exists: Boolean(data.exists),
        fileName: data.fileName || file.name,
        mimeType: data.mimeType || file.type,
        sizeBytes: data.sizeBytes || file.size,
        opacity: typeof data.opacity === 'number' ? data.opacity : bgMeta.opacity,
        blendStyle: data.blendStyle || bgMeta.blendStyle,
        updatedAt: data.updatedAt || Date.now(),
      });
      setStatusMsg(
        `Form background photo "${data.fileName || file.name}" uploaded. It will automatically blend into Page 1 of every downloaded form.`
      );
    } catch {
      setErrorMsg('Failed to upload background photo. Please try again.');
    } finally {
      setBgUploadBusy(false);
    }
  };

  const handleUpdateBgSettings = async (
    updates: Partial<Pick<FormBgImageMeta, 'opacity' | 'blendStyle'>>
  ) => {
    if (readOnly) return;
    setErrorMsg('');
    setStatusMsg('');
    setBgMeta((prev) => ({ ...prev, ...updates }));

    if (!bgMeta.exists || !adminToken) return;
    setBgUploadBusy(true);
    try {
      const res = await fetch('/api/form-bg', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(updates),
      });
      const data = (await res.json()) as FormBgImageMeta & { error?: string };
      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg(data.error || 'Could not save background blend settings.');
        return;
      }
      setBgMeta({
        exists: Boolean(data.exists),
        fileName: data.fileName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        opacity: data.opacity,
        blendStyle: data.blendStyle,
        updatedAt: data.updatedAt,
      });
      setStatusMsg('Form background blend settings updated.');
    } catch {
      setErrorMsg('Could not update background blend settings.');
    } finally {
      setBgUploadBusy(false);
    }
  };

  const handleDeleteBgImage = async () => {
    if (readOnly || !adminToken) return;
    setErrorMsg('');
    setStatusMsg('');
    setBgUploadBusy(true);
    try {
      const res = await fetch('/api/form-bg', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setErrorMsg('Could not remove background photo.');
        return;
      }
      setBgMeta({
        exists: false,
        fileName: null,
        mimeType: null,
        sizeBytes: 0,
        opacity: 0.25,
        blendStyle: 'watermark',
        updatedAt: null,
      });
      setStatusMsg('Form background photo removed.');
    } catch {
      setErrorMsg('Could not remove background photo.');
    } finally {
      setBgUploadBusy(false);
    }
  };

  const handleTestDownload = async () => {
    setErrorMsg('');
    setPreviewBusy(true);
    try {
      const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
      const demoRecord: ParticipantRecord = sampleParticipant || {
        id: 'sample-preview',
        serialNo: 1,
        passCode: `${regPrefix}-7K9M2PX`,
        fullName: 'AARAV CHATTERJEE',
        nameEnglish: 'AARAV CHATTERJEE',
        nameBengali: 'আরভ চ্যাটার্জী',
        fatherName: 'Subhash Chatterjee',
        studentClass: '4',
        division: 'খ বিভাগ (৩য় - ৪র্থ শ্রেণী)',
        schoolName: 'Barasat Govt. High School',
        address: 'Station Road, Barasat, North 24 Parganas, PIN 700124',
        phone: '+91 98300 11223',
        email: '',
        subjects: ['অঙ্কন', 'আবৃত্তি', 'হাতের লেখা'],
        tier: 'General Entry',
        paymentMethod: 'Online',
        paymentStatus: 'confirmed',
        paymentChannel: 'Razorpay',
        paidAmount: '200',
        razorpayPaymentId: 'pay_TestSample2027',
        formStatus: event.defaultConfirmedFormStatus || 'Verified',
        registeredAt: Date.now(),
      };
      await downloadParticipantFormPdf(demoRecord, event);
    } catch {
      setErrorMsg('Could not generate sample PDF download.');
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      {/* Workflow Info Banner */}
      <div className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 border border-[#30D158]/30 bg-[#30D158]/[0.08] space-y-2">
        <p className="text-xs sm:text-sm font-semibold text-[#30D158] flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0" />
          <span>Multi-Page Form PDF Auto-Fill &amp; Auto-Stamp System</span>
        </p>
        <ul className="text-xs text-white/75 space-y-1 list-disc list-inside leading-relaxed">
          <li>
            <strong>Page 1 (Blank Page):</strong> Automatically prints full submitted registration details, subjects &amp; payment info onto Page 1.
          </li>
          <li>
            <strong>Pages 2 to N (Rules / Slip / Pages):</strong> Automatically stamps each participant&apos;s{' '}
            <span className="font-mono text-[#FFD60A]">
              Reg. No: {sanitizeRegPrefix(event.uniqueRegPrefix)}-XXXXXXX
            </span>{' '}
            on every remaining page.
          </li>
          <li>
            <strong>Download Button:</strong> Shown beside <strong>Verified</strong> on the participant portal pass, post-submit popup, and Admin Scrutiny card.
          </li>
        </ul>
      </div>

      {/* Current Active Template Status Card */}
      <div className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`h-11 w-11 rounded-[13px] border flex items-center justify-center shrink-0 ${
              meta.exists
                ? 'bg-[#30D158]/15 border-[#30D158]/40 text-[#30D158]'
                : 'bg-white/[0.06] border-white/15 text-white/55'
            }`}
          >
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-white truncate">
                {loadingMeta
                  ? 'Checking PDF template...'
                  : meta.exists
                  ? meta.fileName
                  : 'No PDF Template Uploaded Yet'}
              </p>
              {meta.exists && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/20 border border-[#30D158]/40 text-[10px] font-bold text-[#30D158]">
                  {meta.pageCount} Page{meta.pageCount === 1 ? '' : 's'} Active
                </span>
              )}
            </div>
            <p className="text-xs text-white/60 mt-1">
              {meta.exists
                ? `Size: ${formatFileSize(meta.sizeBytes)} · Stamp: ${
                    STAMP_POSITION_OPTIONS.find((o) => o.id === meta.stampPosition)
                      ?.label || 'Top Right'
                  }${
                    meta.updatedAt
                      ? ` · Updated ${new Date(meta.updatedAt).toLocaleString()}`
                      : ''
                  }`
                : 'Upload your PDF where Page 1 is blank for form details and remaining pages are printed/rules sheets.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={previewBusy}
          onClick={() => void handleTestDownload()}
          className="min-h-[40px] px-4 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-[#30D158]" />
          <span>{previewBusy ? 'Generating...' : 'Test Sample PDF'}</span>
        </button>
      </div>

      {/* Server Admin Unlock Gate (shared session token with Admin Security) */}
      {!readOnly && !adminToken ? (
        <form
          onSubmit={(e) => void handleUnlockOrClaim(e)}
          className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 border border-[#FF9F0A]/35 space-y-3"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#FFD60A]" />
            <span className="text-xs font-semibold text-white">
              Unlock Server Admin Session to Upload / Replace PDF Template
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder={
                !passcodeClaimed && !envPasscodeActive
                  ? 'Create one-time Server Admin Passcode (min 4 chars)'
                  : 'Enter Server Admin Passcode'
              }
              className="ios-input flex-1 min-h-[42px] px-3.5 text-xs"
            />
            <button
              type="submit"
              disabled={authBusy}
              className="min-h-[42px] px-5 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>
                {!passcodeClaimed && !envPasscodeActive
                  ? 'Set Passcode & Unlock'
                  : 'Unlock PDF Upload'}
              </span>
            </button>
          </div>
        </form>
      ) : null}

      {/* Upload & Stamp Controls */}
      <fieldset
        disabled={readOnly || !adminToken || uploadBusy}
        className="space-y-5 disabled:opacity-75"
      >
        <div className="ios-glass-subcard rounded-[20px] p-5 border border-dashed border-white/25 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => void handlePdfFileSelect(e)}
            className="sr-only"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs sm:text-sm font-semibold text-white">
                {meta.exists
                  ? 'Replace Form PDF Template'
                  : 'Upload Multi-Page Form PDF Template'}
              </p>
              <p className="text-[11px] text-white/60 mt-0.5">
                Standard unencrypted PDF up to 15 MB · Page 1 should be blank; Pages 2..N get auto Reg. No stamp.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-5 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {uploadBusy
                    ? 'Uploading...'
                    : meta.exists
                    ? 'Upload New PDF'
                    : 'Choose & Upload PDF'}
                </span>
              </button>

              {meta.exists && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate()}
                  className="min-h-[42px] px-4 py-2 rounded-full border border-[#FF453A]/40 hover:bg-[#FF453A]/20 text-xs font-semibold text-[#FF6961] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Reg. No Stamp Position Selector for Pages 2..N */}
        <div className="ios-glass-subcard rounded-[20px] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Unique Registration No. Stamp Position (on Pages 2 to N)
            </span>
            {readOnly && (
              <span className="text-[11px] text-[#FFD60A] inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                <span>View Only</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {STAMP_POSITION_OPTIONS.map((opt) => {
              const active = meta.stampPosition === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleChangeStampPosition(opt.id)}
                  className={`p-3.5 rounded-[16px] border text-left transition-all cursor-pointer disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[#30D158]/16 border-[#30D158] ring-1 ring-[#30D158]/40'
                      : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-white">
                      {opt.label}
                    </span>
                    {active && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-white/60 mt-1">{opt.hint}</p>
                </button>
              );
            })}
          </div>
        </div>
      </fieldset>

      {/* Form Page 1 Auto-Blend Background Photo Add-On */}
      <fieldset
        disabled={readOnly || !adminToken || bgUploadBusy}
        className="ios-glass-subcard rounded-[20px] p-5 space-y-4 disabled:opacity-75"
      >
        <input
          ref={bgFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          onChange={(e) => void handleBgImageSelect(e)}
          className="sr-only"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`h-11 w-11 rounded-[13px] border flex items-center justify-center shrink-0 ${
                bgMeta.exists
                  ? 'bg-[#FF9F0A]/15 border-[#FF9F0A]/40 text-[#FFD60A]'
                  : 'bg-white/[0.06] border-white/15 text-white/55'
              }`}
            >
              <ImageIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs sm:text-sm font-bold text-white">
                  Form Background Photo (Auto-Blend on Page 1)
                </p>
                {bgMeta.exists && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FF9F0A]/20 border border-[#FF9F0A]/40 text-[10px] font-bold text-[#FFD60A] inline-flex items-center gap-1">
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Active</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/60 mt-0.5 truncate">
                {bgMeta.exists
                  ? `${bgMeta.fileName} (${formatFileSize(bgMeta.sizeBytes)}) · Auto-blended at ${Math.round(
                      bgMeta.opacity * 100
                    )}%`
                  : 'Optional: Upload an event logo, crest, or photo (PNG/JPG/WebP, max 8 MB) to auto-blend behind the downloaded form.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => bgFileInputRef.current?.click()}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {bgUploadBusy
                  ? 'Saving...'
                  : bgMeta.exists
                  ? 'Change Photo'
                  : 'Upload Background Photo'}
              </span>
            </button>
            {bgMeta.exists && (
              <button
                type="button"
                onClick={() => void handleDeleteBgImage()}
                className="min-h-[40px] px-3.5 py-2 rounded-full border border-[#FF453A]/40 hover:bg-[#FF453A]/20 text-xs font-semibold text-[#FF6961] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        {bgMeta.exists && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-white/10">
            <div className="lg:col-span-2 space-y-4">
              {/* Opacity / Blend Strength Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    Auto-Blend Strength (Opacity)
                  </span>
                  <span className="font-mono font-bold text-[#FFD60A] tabular-nums">
                    {Math.round(bgMeta.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={70}
                  step={5}
                  value={Math.round(bgMeta.opacity * 100)}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) / 100;
                    void handleUpdateBgSettings({ opacity: nextVal });
                  }}
                  className="w-full accent-[#FF9F0A] cursor-pointer"
                />
                <p className="text-[11px] text-white/55">
                  20%–35% keeps the photo nicely visible while keeping all Bengali/English text razor-sharp when printed.
                </p>
              </div>

              {/* Blend Style Picker */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-white block">
                  Blend Style
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {BLEND_STYLE_OPTIONS.map((opt) => {
                    const active = bgMeta.blendStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void handleUpdateBgSettings({ blendStyle: opt.id })
                        }
                        className={`p-3 rounded-[14px] border text-left transition-all cursor-pointer disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#FF9F0A]/16 border-[#FF9F0A] ring-1 ring-[#FF9F0A]/40'
                            : 'bg-white/[0.04] border-white/12 hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-white">
                            {opt.label}
                          </span>
                          {active && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#FFD60A] shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-white/55 mt-0.5">
                          {opt.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Miniature Sheet Preview */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-white/75 block">
                Page 1 Live Blend Preview
              </span>
              <div className="relative h-44 rounded-[14px] bg-white border border-white/25 overflow-hidden p-3 flex flex-col justify-between shadow-inner">
                <img
                  src={`/api/form-bg/image?v=${bgMeta.updatedAt || 1}`}
                  alt="Form Page 1 background preview"
                  className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                    bgMeta.blendStyle === 'multiply'
                      ? 'mix-blend-multiply'
                      : 'mix-blend-normal'
                  } ${
                    bgMeta.opacity <= 0.15
                      ? 'opacity-15'
                      : bgMeta.opacity <= 0.25
                      ? 'opacity-25'
                      : bgMeta.opacity <= 0.35
                      ? 'opacity-35'
                      : bgMeta.opacity <= 0.45
                      ? 'opacity-45'
                      : bgMeta.opacity <= 0.55
                      ? 'opacity-55'
                      : 'opacity-70'
                  }`}
                />
                {bgMeta.blendStyle === 'watermark' && (
                  <div className="absolute inset-0 pointer-events-none bg-gradient-to-br from-white/35 via-white/10 to-white/40" />
                )}
                <div className="relative z-10 flex items-center justify-between gap-2 pb-1.5 border-b border-slate-300/80">
                  <div className="h-2.5 w-24 rounded bg-slate-800/85" />
                  <div className="px-1.5 py-0.5 rounded bg-emerald-100/90 border border-emerald-500/60 text-[8px] font-mono font-bold text-emerald-900">
                    {sanitizeRegPrefix(event.uniqueRegPrefix)}-XXXXXXX
                  </div>
                </div>
                <div className="relative z-10 grid grid-cols-2 gap-1.5">
                  <div className="h-6 rounded bg-slate-50/75 border border-slate-300/75" />
                  <div className="h-6 rounded bg-slate-50/75 border border-slate-300/75" />
                  <div className="h-6 col-span-2 rounded bg-emerald-50/75 border border-emerald-300/80" />
                </div>
                <div className="relative z-10 h-2 w-32 rounded bg-slate-400/70" />
              </div>
            </div>
          </div>
        )}
      </fieldset>

      {statusMsg && (
        <p className="text-xs text-[#30D158]" role="status">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="text-xs text-[#FF453A]" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
};
