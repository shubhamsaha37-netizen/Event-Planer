import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  calculateSubjectFeeBreakdown,
  CLASS_DIVISION_OPTIONS,
  DIVISION_2027_RULES,
  DIVISION_OPTIONS,
  getActiveSpecialSubjectOptions,
  getActiveSubjectOptions,
  getDivisionForClass,
  isValidIndianMobile10,
  normalizeIndianMobile10,
} from '../data/eventDefaults';
import { getUiText } from '../data/uiTextCatalog';
import {
  EventConfig,
  ParticipantRecord,
  PassTier,
  PaymentMethod,
  PaymentStatus,
} from '../types/event';
import { transliterateEnglishNameToBengali } from '../utils/bengaliTransliterate';

export interface RegistrationSubmission {
  fullName: string;
  nameBengali: string;
  nameEnglish: string;
  fatherName: string;
  dob: string;
  studentClass: string;
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  division: string;
  subjects: string[];
  specialSubjects?: string[];
  applicantSignature: string;
  tier: PassTier;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentUniqueCode?: string;
  paymentChannel?: string;
  paymentRef?: string;
  paymentProofUrl?: string;
  paidAmount?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignatureVerified?: boolean;
  formStatus?: string;
  cashAmount?: string;
  submittedByName?: string;
}

export type RegistrationSubmitResult =
  | boolean
  | void
  | { ok: true; record: ParticipantRecord }
  | { ok: false; error: string };

interface RegistrationFormProps {
  event?: EventConfig;
  nextSerialNo: number;
  allowCashPayment?: boolean;
  requirePreviewConfirm?: boolean;
  readOnly?: boolean;
  submittedByLabel?: string;
  submitLabel?: string;
  previewConfirmLabel?: string;
  externalError?: string;
  initialData?: Partial<RegistrationSubmission>;
  onSubmit: (data: RegistrationSubmission) => RegistrationSubmitResult;
}

export function formatSerialNo(serialNo: number): string {
  return `#${String(serialNo).padStart(3, '0')}`;
}

export const RegistrationForm: React.FC<RegistrationFormProps> = ({
  event,
  nextSerialNo,
  allowCashPayment = false,
  requirePreviewConfirm = false,
  readOnly = false,
  submittedByLabel = 'Self (Participant)',
  submitLabel = 'Submit & Pay',
  previewConfirmLabel,
  externalError = '',
  initialData,
  onSubmit,
}) => {
  const [nameEnglish, setNameEnglish] = useState(initialData?.nameEnglish || '');
  const [nameBengali, setNameBengali] = useState(initialData?.nameBengali || '');
  const [isBengaliManuallyEdited, setIsBengaliManuallyEdited] = useState(
    Boolean(initialData?.nameBengali)
  );
  const [fatherName, setFatherName] = useState(initialData?.fatherName || '');
  const [studentClass, setStudentClass] = useState(initialData?.studentClass || '');
  const [schoolName, setSchoolName] = useState(initialData?.schoolName || '');
  const [address, setAddress] = useState(initialData?.address || '');
  const [phone, setPhone] = useState(initialData?.phone || '');
  const [division, setDivision] = useState<string>(
    initialData?.division ||
      getDivisionForClass(initialData?.studentClass || '')
  );
  const [subjects, setSubjects] = useState<string[]>(initialData?.subjects || []);
  const [specialSubjects, setSpecialSubjects] = useState<string[]>(
    initialData?.specialSubjects || []
  );
  const activeSubjectOptions = getActiveSubjectOptions(event);
  const maxAllowedSubjects =
    event?.maxSelectableSubjects && event.maxSelectableSubjects > 0
      ? Math.min(event.maxSelectableSubjects, activeSubjectOptions.length)
      : activeSubjectOptions.length;

  const activeSpecialSubjectOptions = getActiveSpecialSubjectOptions(event);
  const maxAllowedSpecialSubjects =
    event?.maxSelectableSpecialSubjects && event.maxSelectableSpecialSubjects > 0
      ? Math.min(
          event.maxSelectableSpecialSubjects,
          activeSpecialSubjectOptions.length
        )
      : activeSpecialSubjectOptions.length;

  const isOnlineSubmission = !allowCashPayment;
  const feeBreakdown = calculateSubjectFeeBreakdown(
    subjects,
    event,
    specialSubjects,
    { includeOnlineProcessingFee: isOnlineSubmission }
  );
  const calculatedSubjectAmount = feeBreakdown.totalAmount;
  const combinedSelectedCount = subjects.length + specialSubjects.length;

  const adminDefaultCash =
    (event?.defaultCashAmount || event?.registrationFee || '100').trim() ||
    '100';
  const useCalculatedCash = event?.cashUseCalculatedFee !== false;
  const effectiveDefaultCash =
    useCalculatedCash && combinedSelectedCount > 0
      ? String(calculatedSubjectAmount)
      : useCalculatedCash
      ? '0'
      : adminDefaultCash;

  const [cashAmount, setCashAmount] = useState(effectiveDefaultCash);
  const [error, setError] = useState('');
  const [pendingCashPreview, setPendingCashPreview] =
    useState<RegistrationSubmission | null>(null);
  const [confirmedCashRecord, setConfirmedCashRecord] =
    useState<ParticipantRecord | null>(null);
  const [copiedRegNo, setCopiedRegNo] = useState(false);

  useEffect(() => {
    setCashAmount(effectiveDefaultCash);
  }, [effectiveDefaultCash]);

  const formRef = useRef<HTMLFormElement>(null);

  const resetFormFields = () => {
    setNameEnglish('');
    setNameBengali('');
    setIsBengaliManuallyEdited(false);
    setFatherName('');
    setStudentClass('');
    setSchoolName('');
    setAddress('');
    setPhone('');
    setDivision('');
    setSubjects([]);
    setSpecialSubjects([]);
    setCashAmount(adminDefaultCash);
    setError('');
  };

  const todayFormatted = (() => {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  })();

  const handleSelectClass = (classVal: string) => {
    setStudentClass(classVal);
    const mappedDivision = getDivisionForClass(classVal);
    if (mappedDivision) {
      setDivision(mappedDivision);
    }
  };

  const handleToggleSubject = (subject: string) => {
    setSubjects((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((item) => item !== subject);
      }
      if (
        event?.maxSelectableSubjects &&
        event.maxSelectableSubjects > 0 &&
        prev.length >= event.maxSelectableSubjects
      ) {
        return prev;
      }
      return [...prev, subject];
    });
  };

  const handleToggleSpecialSubject = (subject: string) => {
    setSpecialSubjects((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((item) => item !== subject);
      }
      if (
        event?.maxSelectableSpecialSubjects &&
        event.maxSelectableSpecialSubjects > 0 &&
        prev.length >= event.maxSelectableSpecialSubjects
      ) {
        return prev;
      }
      return [...prev, subject];
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError('');

    const cleanEnglish = nameEnglish.trim().toUpperCase();
    const cleanBengali = nameBengali.trim();
    const cleanFather = fatherName.trim();
    const cleanClass = studentClass.trim();
    const cleanSchool = schoolName.trim();
    const cleanAddress = address.trim();
    const cleanPhone = normalizeIndianMobile10(phone);

    if (!cleanEnglish) {
      setError('1) Please enter Name in English (Block Letter).');
      return;
    }
    if (!cleanFather) {
      setError('৩) আবেদনকারীর বাবার নাম লিখুন (Please enter Father’s Name).');
      return;
    }

    if (!cleanClass) {
      setError('৪) শ্রেণী নির্বাচন করুন (Please select Class).');
      return;
    }

    const effectiveDivision = division || getDivisionForClass(cleanClass);
    if (!effectiveDivision) {
      setError('৪) সঠিক শ্রেণী নির্বাচন করুন যাতে বিভাগ স্বয়ংক্রিয়ভাবে নির্বাচিত হয়।');
      return;
    }

    const isPreNursery = effectiveDivision === 'সোনামণি বিভাগ';
    if (!cleanSchool && !isPreNursery) {
      setError('৫) বিদ্যালয়ের নাম লিখুন (Please enter School Name).');
      return;
    }
    if (!cleanAddress) {
      setError('৬) ঠিকানা লিখুন (Please enter Address).');
      return;
    }
    if (!isValidIndianMobile10(cleanPhone)) {
      setError('৭) সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন (6–9 দিয়ে শুরু Valid 10-digit Mobile Number).');
      return;
    }
    if (combinedSelectedCount === 0) {
      setError(getUiText(event, 'form.combinedValidationError'));
      return;
    }
    if (
      event?.maxSelectableSubjects &&
      event.maxSelectableSubjects > 0 &&
      subjects.length > event.maxSelectableSubjects
    ) {
      setError(
        `৯) সর্বোচ্চ ${event.maxSelectableSubjects}টি বিষয় নির্বাচন করা যাবে।`
      );
      return;
    }
    if (
      event?.maxSelectableSpecialSubjects &&
      event.maxSelectableSpecialSubjects > 0 &&
      specialSubjects.length > event.maxSelectableSpecialSubjects
    ) {
      setError(
        `১০) সর্বোচ্চ ${event.maxSelectableSpecialSubjects}টি বিশেষ বিষয় নির্বাচন করা যাবে।`
      );
      return;
    }

    const effectivePaymentMethod: PaymentMethod = allowCashPayment
      ? 'Cash'
      : 'Online';

    const isCashFixedPreset = event?.allowCustomCashAmount === false;
    const effectiveCashAmount = isCashFixedPreset
      ? effectiveDefaultCash
      : cashAmount.trim() || effectiveDefaultCash;

    if (allowCashPayment) {
      const numericAmount = Number(effectiveCashAmount);
      if (
        !effectiveCashAmount ||
        Number.isNaN(numericAmount) ||
        numericAmount < 0
      ) {
        setError('Please enter a valid cash amount.');
        return;
      }
    }

    const onlineCalculatedFeeStr = String(calculatedSubjectAmount);

    const payload: RegistrationSubmission = {
      fullName: cleanEnglish,
      nameBengali: cleanBengali,
      nameEnglish: cleanEnglish,
      fatherName: cleanFather,
      dob: '',
      studentClass: cleanClass,
      schoolName: cleanSchool || (isPreNursery ? 'নার্সারির আগে (Pre-Nursery)' : ''),
      address: cleanAddress,
      phone: cleanPhone,
      email: '',
      division: effectiveDivision,
      subjects,
      specialSubjects,
      applicantSignature: initialData?.applicantSignature || '',
      tier: 'General Entry',
      paymentMethod: effectivePaymentMethod,
      paidAmount: allowCashPayment
        ? effectiveCashAmount
        : onlineCalculatedFeeStr,
      cashAmount: allowCashPayment ? effectiveCashAmount : undefined,
      submittedByName: submittedByLabel,
    };

    if (allowCashPayment || requirePreviewConfirm) {
      setPendingCashPreview(payload);
      return;
    }

    const result = onSubmit(payload);
    const failed =
      result === false ||
      (typeof result === 'object' && result !== null && !result.ok);
    if (!failed) {
      resetFormFields();
    }
  };

  const handleConfirmCashPreview = () => {
    if (!pendingCashPreview) return;
    const result = onSubmit(pendingCashPreview);
    const failed =
      result === false ||
      (typeof result === 'object' && result !== null && !result.ok);
    setPendingCashPreview(null);
    if (failed) return;

    resetFormFields();
    if (
      allowCashPayment &&
      typeof result === 'object' &&
      result !== null &&
      result.ok
    ) {
      setCopiedRegNo(false);
      setConfirmedCashRecord(result.record);
    }
  };

  const handleOkAfterConfirm = () => {
    setConfirmedCashRecord(null);
    setCopiedRegNo(false);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyConfirmedRegNo = () => {
    if (!confirmedCashRecord) return;
    navigator.clipboard?.writeText(confirmedCashRecord.passCode).then(() => {
      setCopiedRegNo(true);
      setTimeout(() => setCopiedRegNo(false), 1800);
    });
  };

  const handleEnglishNameChange = (val: string) => {
    const upper = val.toUpperCase();
    setNameEnglish(upper);
    if (!isBengaliManuallyEdited) {
      setNameBengali(transliterateEnglishNameToBengali(upper));
    }
  };

  const handleBengaliNameChange = (val: string) => {
    setNameBengali(val);
    if (val.trim() === '') {
      setIsBengaliManuallyEdited(false);
    } else {
      setIsBengaliManuallyEdited(true);
    }
  };

  const handleSyncBengaliFromEnglish = () => {
    setIsBengaliManuallyEdited(false);
    setNameBengali(transliterateEnglishNameToBengali(nameEnglish));
  };

  const displayError = error || externalError;

  return (
    <>
    <form ref={formRef} onSubmit={handleFormSubmit} className="space-y-4">
      {readOnly && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-200 flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            View Only Mode — You can inspect this cash registration form, but submitting new entries is disabled.
          </span>
        </div>
      )}
      <fieldset disabled={readOnly} className="space-y-4 disabled:opacity-90">
      {/* Application Form Header */}
      <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2 pb-2.5 border-b border-white/10 text-xs">
          <div className="flex items-center gap-3 text-neutral-300">
            <span>
              {getUiText(event, 'form.dateLabel')}{' '}
              <strong className="font-mono text-white tabular-nums">
                {todayFormatted}
              </strong>
            </span>
          </div>
        </div>

        <div className="text-center space-y-0.5">
          {event && (
            <p className="text-xs font-medium text-emerald-300">
              {event.title} · {event.venue}
            </p>
          )}
          <h2 className="font-display text-base sm:text-lg font-bold text-white">
            {getUiText(event, 'form.headerTitle')}
          </h2>
          <p className="text-[11px] text-neutral-400">
            {getUiText(event, 'form.headerSubtitle')}
          </p>
        </div>
      </div>

      {/* 1) Name in English (Block Letter) */}
      <label className="block">
        <span className="text-xs font-medium text-neutral-200">
          {getUiText(event, 'form.label.1_nameEnglish')}{' '}
          <span className="text-rose-400">*</span>
        </span>
        <input
          type="text"
          required
          value={nameEnglish}
          onChange={(e) => handleEnglishNameChange(e.target.value)}
          placeholder={getUiText(event, 'form.placeholder.1_nameEnglish')}
          className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm uppercase tracking-wide placeholder:text-white/40"
        />
      </label>

      {/* 2) Name in Bengali (Auto-transliterated from #1, editable) */}
      <div className="block">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="applicant-name-bengali" className="text-xs font-medium text-neutral-200">
            {getUiText(event, 'form.label.2_nameBengali')}
          </label>
          <div className="flex items-center gap-2">
            {isBengaliManuallyEdited && nameEnglish.trim() ? (
              <button
                type="button"
                onClick={handleSyncBengaliFromEnglish}
                className="text-[11px] font-medium text-[#FFD60A] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Auto from English</span>
              </button>
            ) : (
              <span className="text-[11px] text-[#30D158]">
                {getUiText(event, 'form.hint.2_nameBengaliAuto')}
              </span>
            )}
          </div>
        </div>
        <input
          id="applicant-name-bengali"
          type="text"
          value={nameBengali}
          onChange={(e) => handleBengaliNameChange(e.target.value)}
          placeholder={getUiText(event, 'form.placeholder.2_nameBengali')}
          className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm placeholder:text-white/40"
        />
      </div>

      {/* 3) Father's Name */}
      <label className="block">
        <span className="text-xs font-medium text-neutral-200">
          {getUiText(event, 'form.label.3_fatherName')}{' '}
          <span className="text-[#FF453A]">*</span>
        </span>
        <input
          type="text"
          required
          value={fatherName}
          onChange={(e) => setFatherName(e.target.value)}
          placeholder={getUiText(event, 'form.placeholder.3_fatherName')}
          className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm placeholder:text-white/40"
        />
      </label>

      {/* 4) Class Selection (Auto-selects Division based on 2027 rules) */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-200">
            {getUiText(event, 'form.label.4_class')}{' '}
            <span className="text-rose-400">*</span>{' '}
            <span className="text-[11px] text-amber-300/90 font-normal">
              {getUiText(event, 'form.hint.4_class')}
            </span>
          </span>
          {studentClass && (
            <span className="text-xs font-semibold text-emerald-300">
              ✓ {studentClass}
            </span>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="শ্রেণী নির্বাচন করুন"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2"
        >
          {CLASS_DIVISION_OPTIONS.map((opt) => {
            const isSelected = studentClass === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleSelectClass(opt.value)}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-2 ${
                  isSelected
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                    : 'bg-white/[0.03] border-white/15 text-neutral-200 hover:bg-white/[0.08]'
                }`}
              >
                <span
                  className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-emerald-400 border-emerald-400 text-neutral-950'
                      : 'border-white/30 bg-transparent'
                  }`}
                >
                  {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span className="min-w-0">
                  <span className="text-xs font-semibold block leading-tight">
                    {opt.label}
                  </span>
                  {opt.sublabel && (
                    <span className="text-[10px] text-amber-300/90 block mt-0.5 leading-tight">
                      {opt.sublabel}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5) School Name (Optional for Pre-Nursery) */}
      <label className="block">
        <span className="text-xs font-medium text-neutral-200">
          {getUiText(event, 'form.label.5_school')}{' '}
          {division === 'সোনামণি বিভাগ' ? (
            <span className="text-[11px] text-neutral-400 font-normal">
              {getUiText(event, 'form.hint.5_schoolOptional')}
            </span>
          ) : (
            <span className="text-rose-400">*</span>
          )}
        </span>
        <input
          type="text"
          required={division !== 'সোনামণি বিভাগ'}
          value={schoolName}
          onChange={(e) => setSchoolName(e.target.value)}
          placeholder={
            division === 'সোনামণি বিভাগ'
              ? 'নার্সারির আগে (থাকলে বিদ্যালয়ের নাম লিখুন)'
              : getUiText(event, 'form.placeholder.5_school')
          }
          className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm placeholder:text-white/40"
        />
      </label>

      {/* 6) Address */}
      <label className="block">
        <span className="text-xs font-medium text-neutral-200">
          {getUiText(event, 'form.label.6_address')}{' '}
          <span className="text-[#FF453A]">*</span>
        </span>
        <textarea
          rows={4}
          required
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={getUiText(event, 'form.placeholder.6_address')}
          className="ios-input mt-1.5 w-full min-h-[112px] px-3.5 py-3 text-sm placeholder:text-white/40 resize-y"
        />
      </label>

      {/* 7) Mobile Number (10 digits) */}
      <label className="block">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-200">
            {getUiText(event, 'form.label.7_mobile')}{' '}
            <span className="text-[#FF453A]">*</span>
          </span>
          <span className="text-[11px] font-mono text-white/55 tabular-nums">
            {phone.length}/10 digits
          </span>
        </div>
        <input
          type="tel"
          inputMode="numeric"
          maxLength={10}
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          placeholder={getUiText(event, 'form.placeholder.7_mobile')}
          className="ios-input mt-1.5 w-full min-h-[46px] px-3.5 text-sm font-mono tracking-widest placeholder:text-white/40 placeholder:tracking-normal"
        />
      </label>

      {/* 8) Auto-Selected Division (2027 Rules) */}
      <div className="space-y-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-200">
            {getUiText(event, 'form.label.8_division')}{' '}
            <span className="text-[11px] text-emerald-300/90 font-normal">
              {getUiText(event, 'form.hint.8_division')}
            </span>
          </span>
          <span
            className={`text-xs font-mono font-semibold tabular-nums ${
              division ? 'text-emerald-300' : 'text-neutral-400'
            }`}
          >
            {division ? `✓ ${division}` : 'Class select karein'}
          </span>
        </div>
        <div
          aria-label="শিশু উৎসবে অংশগ্রহণের বিভাগ"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
        >
          {DIVISION_OPTIONS.map((divOption) => {
            const isSelected = division === divOption;
            return (
              <div
                key={divOption}
                aria-selected={isSelected}
                className={`min-h-[54px] px-3 py-2.5 rounded-xl border transition-colors flex items-start gap-2.5 ${
                  isSelected
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 shadow-sm'
                    : 'bg-white/[0.02] border-white/10 text-neutral-400 opacity-70'
                }`}
              >
                <span
                  className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-emerald-400 border-emerald-400 text-neutral-950'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-xs sm:text-sm font-semibold truncate ${
                        isSelected ? 'text-white' : 'text-neutral-300'
                      }`}
                    >
                      {divOption}
                    </span>
                    {isSelected && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-400/25 text-emerald-200">
                        Auto
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                    {DIVISION_2027_RULES[divOption]}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 9) Subjects Selection (Flexible count + Live Fee Calculation) */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-200">
            {getUiText(event, 'form.label.9_subjects')}{' '}
            <span className="text-[11px] text-amber-300/90 font-normal">
              {event?.maxSelectableSubjects && event.maxSelectableSubjects > 0
                ? `[সর্বোচ্চ ${event.maxSelectableSubjects}টি বিষয়]`
                : getUiText(event, 'form.hint.9_subjectsUnlimited')}
            </span>
          </span>

          <span className="text-xs font-mono font-semibold tabular-nums text-emerald-300">
            {subjects.length}/{maxAllowedSubjects} নির্বাচিত
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {activeSubjectOptions.map((subj) => {
            const isChecked = subjects.includes(subj);
            const hasLimit =
              Boolean(event?.maxSelectableSubjects) &&
              (event?.maxSelectableSubjects || 0) > 0;
            const isLimitReached =
              !isChecked &&
              hasLimit &&
              subjects.length >= (event?.maxSelectableSubjects || 0);

            return (
              <button
                key={subj}
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                disabled={isLimitReached}
                onClick={() => handleToggleSubject(subj)}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors text-left ${
                  isChecked
                    ? 'bg-amber-500/20 border-amber-400 text-amber-100 cursor-pointer'
                    : isLimitReached
                    ? 'bg-white/[0.02] border-white/10 text-neutral-500 cursor-not-allowed opacity-60'
                    : 'bg-white/[0.03] border-white/15 text-neutral-200 hover:bg-white/[0.08] cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                      isChecked
                        ? 'bg-amber-400 border-amber-400 text-neutral-950'
                        : 'border-white/30 bg-transparent'
                    }`}
                  >
                    {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="truncate">{subj}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* 10) Special Bishay Selection (বিশেষ বিষয়) — directly below #9 */}
        {activeSpecialSubjectOptions.length > 0 && (
          <div className="space-y-2.5 pt-3 mt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64B5F6]">
                {getUiText(event, 'form.label.10_specialSubjects')}{' '}
                <span className="text-[11px] text-white/65 font-normal">
                  {event?.maxSelectableSpecialSubjects &&
                  event.maxSelectableSpecialSubjects > 0
                    ? `[সর্বোচ্চ ${event.maxSelectableSpecialSubjects}টি]`
                    : getUiText(event, 'form.hint.10_specialSubjects')}
                </span>
              </span>

              <span className="text-xs font-mono font-semibold tabular-nums text-[#64B5F6]">
                {specialSubjects.length}/{maxAllowedSpecialSubjects} নির্বাচিত
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeSpecialSubjectOptions.map((subj) => {
                const isChecked = specialSubjects.includes(subj);
                const hasLimit =
                  Boolean(event?.maxSelectableSpecialSubjects) &&
                  (event?.maxSelectableSpecialSubjects || 0) > 0;
                const isLimitReached =
                  !isChecked &&
                  hasLimit &&
                  specialSubjects.length >=
                    (event?.maxSelectableSpecialSubjects || 0);

                return (
                  <button
                    key={`special-${subj}`}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    disabled={isLimitReached}
                    onClick={() => handleToggleSpecialSubject(subj)}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors text-left ${
                      isChecked
                        ? 'bg-[#389BFF]/22 border-[#389BFF] text-white cursor-pointer'
                        : isLimitReached
                        ? 'bg-white/[0.02] border-white/10 text-neutral-500 cursor-not-allowed opacity-60'
                        : 'bg-[#389BFF]/[0.06] border-[#389BFF]/25 text-neutral-100 hover:bg-[#389BFF]/14 cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-[#389BFF] border-[#389BFF] text-neutral-950'
                            : 'border-[#389BFF]/50 bg-transparent'
                        }`}
                      >
                        {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span className="truncate">{subj}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Combined Live Fee Calculation Card (#9 + #10) */}
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-400/35 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-emerald-200 block">
                {getUiText(event, 'form.feeCardTitle')}
              </span>
              {combinedSelectedCount === 0 && (
                <span className="text-[11px] text-neutral-300">
                  {getUiText(event, 'form.feeEmptyHint')}
                </span>
              )}
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-emerald-300 block">
                {getUiText(event, 'form.feeTotalLabel')}
              </span>
              <span className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums">
                ₹{calculatedSubjectAmount}
              </span>
            </div>
          </div>

          {combinedSelectedCount > 0 && (
            <div className="pt-2 border-t border-emerald-400/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-300">
              {subjects.length > 0 && (
                <span>
                  {getUiText(event, 'form.feeRegularLabel')}:{' '}
                  <strong className="font-mono text-amber-200 tabular-nums">
                    ₹{feeBreakdown.regularSubtotal}
                  </strong>
                </span>
              )}
              {specialSubjects.length > 0 && (
                <span>
                  {getUiText(event, 'form.feeSpecialLabel')}:{' '}
                  <strong className="font-mono text-[#64B5F6] tabular-nums">
                    ₹{feeBreakdown.specialSubtotal}
                  </strong>
                </span>
              )}
              {feeBreakdown.baseFee > 0 && (
                <span>
                  Base Fee:{' '}
                  <strong className="font-mono text-white tabular-nums">
                    ₹{feeBreakdown.baseFee}
                  </strong>
                </span>
              )}
              {feeBreakdown.processingFee > 0 && (
                <span>
                  {feeBreakdown.processingFeeLabel}:{' '}
                  <strong className="font-mono text-[#FFD60A] tabular-nums">
                    +₹{feeBreakdown.processingFee}
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Cash-Only Payment Mode — Single Payment Mode with Admin Default Amount */}
      {allowCashPayment ? (
        <div className="pt-2 border-t border-white/10 space-y-3">
          <span className="text-xs font-medium text-emerald-300 block">
            {getUiText(event, 'form.paymentModeLabel')}
          </span>

          <div className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <Banknote className="h-4 w-4 text-emerald-300" />
              <span>Cash Payment</span>
            </span>
            <span className="text-[11px] font-medium text-emerald-300">
              Active
            </span>
          </div>

          <div className="block">
            <span className="text-xs font-medium text-emerald-300 block">
              Cash Collection Amount (₹)
              {useCalculatedCash && (
                <span className="text-[11px] text-neutral-400 font-normal ml-1.5">
                  (Auto from {combinedSelectedCount} selected item
                  {combinedSelectedCount === 1 ? '' : 's'})
                </span>
              )}
            </span>
            {readOnly || event?.allowCustomCashAmount === false ? (
              <div className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-sm font-mono font-bold tabular-nums flex items-center gap-2 select-none">
                <Banknote className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>₹{effectiveDefaultCash}</span>
              </div>
            ) : (
              <input
                type="number"
                min="0"
                required
                aria-label="Cash Collection Amount (₹)"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                placeholder={effectiveDefaultCash}
                className="mt-1.5 w-full min-h-[44px] px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-sm font-mono font-bold text-emerald-200 placeholder:text-emerald-300/50 focus:border-emerald-300 focus:outline-none"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-neutral-300">
          <span>{getUiText(event, 'form.paymentModeLabel')}</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              {event?.upiEnabled === false
                ? 'Direct Registration (No Online Fee)'
                : `UPI Only · ₹${calculatedSubjectAmount}`}
            </span>
          </span>
        </div>
      )}

      {displayError && (
        <p className="text-xs text-rose-400" role="alert">
          {displayError}
        </p>
      )}

      <button
        type="submit"
        disabled={readOnly}
        className={`w-full min-h-[50px] px-5 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all ${
          readOnly
            ? 'bg-white/10 text-white/45 border border-white/15 cursor-not-allowed'
            : 'ios-primary-cta cursor-pointer'
        }`}
      >
        <span>
          {readOnly
            ? 'View Only Mode (Submit Disabled)'
            : !allowCashPayment && event?.upiEnabled === false
            ? getUiText(event, 'form.submitBtnZeroFee')
            : !allowCashPayment
            ? getUiText(event, 'form.submitBtnOnline', submitLabel)
            : submitLabel}
        </span>
        {!readOnly && <ArrowRight className="h-4 w-4" />}
      </button>
      </fieldset>
    </form>

    {typeof document !== 'undefined' &&
      createPortal(
        <>
          {/* Step 1: Cash Registration Preview & Confirm Modal */}
          {pendingCashPreview && (
            <div
              className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setPendingCashPreview(null)}
            >
              <div
                className="ios-modal-sheet ios-sheet-pop w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-[28px] p-5 sm:p-6 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 font-mono text-xs font-bold text-emerald-200 tabular-nums">
                        {allowCashPayment
                          ? `Cash ₹${pendingCashPreview.cashAmount || effectiveDefaultCash}`
                          : event?.upiEnabled === false
                          ? 'Direct Form'
                          : `UPI Only · ₹${pendingCashPreview.paidAmount || calculatedSubjectAmount}`}
                      </span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-white mt-1">
                      {getUiText(event, 'form.previewTitle')}
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {getUiText(event, 'form.previewSubtitle')}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={() => setPendingCashPreview(null)}
                    className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      1) Name (English)
                    </span>
                    <span className="text-sm font-semibold text-white mt-0.5 block">
                      {pendingCashPreview.nameEnglish}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      ২) নাম (বাংলায়)
                    </span>
                    <span className="text-sm font-medium text-white mt-0.5 block">
                      {pendingCashPreview.nameBengali || '—'}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      ৩) বাবার নাম (Father)
                    </span>
                    <span className="text-sm text-white mt-0.5 block">
                      {pendingCashPreview.fatherName}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      ৪) শ্রেণী (Class)
                    </span>
                    <span className="text-sm text-white mt-0.5 block">
                      {pendingCashPreview.studentClass}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      ৫) বিদ্যালয় (School)
                    </span>
                    <span className="text-sm text-white mt-0.5 block">
                      {pendingCashPreview.schoolName || '—'}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <span className="text-neutral-400 block">
                      ৭) মোবাইল নম্বর
                    </span>
                    <span className="font-mono text-sm font-semibold text-white tabular-nums mt-0.5 block">
                      {pendingCashPreview.phone}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 sm:col-span-2">
                    <span className="text-neutral-400 block">
                      ৬) ঠিকানা (Address)
                    </span>
                    <span className="text-sm text-neutral-200 mt-0.5 block">
                      {pendingCashPreview.address}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 sm:col-span-2">
                    <span className="text-neutral-400 block">
                      ৮) বিভাগ (Division)
                    </span>
                    <span className="text-sm font-semibold text-amber-300 mt-0.5 block">
                      {pendingCashPreview.division}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 sm:col-span-2">
                    <span className="text-neutral-400 block">
                      ৯) বিষয় (Subjects)
                    </span>
                    <span className="text-sm font-medium text-white mt-0.5 block">
                      {pendingCashPreview.subjects.length > 0
                        ? pendingCashPreview.subjects.join(' · ')
                        : '—'}
                    </span>
                  </div>
                  {pendingCashPreview.specialSubjects &&
                    pendingCashPreview.specialSubjects.length > 0 && (
                      <div className="px-3 py-2 rounded-xl bg-[#389BFF]/10 border border-[#389BFF]/30 sm:col-span-2">
                        <span className="text-[#64B5F6] block">
                          ১০) বিশেষ বিষয়
                        </span>
                        <span className="text-sm font-medium text-white mt-0.5 block">
                          {pendingCashPreview.specialSubjects.join(' · ')}
                        </span>
                      </div>
                    )}
                  <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-neutral-400">
                      {getUiText(event, 'form.previewSubmittedByLabel')}
                    </span>
                    <span className="text-xs font-semibold text-amber-300">
                      {pendingCashPreview.submittedByName || submittedByLabel}
                    </span>
                  </div>
                </div>

                {allowCashPayment ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-200 font-medium inline-flex items-center gap-2">
                      <Banknote className="h-4 w-4 text-emerald-300 shrink-0" />
                      <span>Cash Payment Collection</span>
                    </span>
                    <span className="font-mono text-base font-bold text-emerald-200 tabular-nums">
                      ₹{pendingCashPreview.cashAmount || effectiveDefaultCash}
                    </span>
                  </div>
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-200 font-medium inline-flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-emerald-300 shrink-0" />
                        <span>
                          {event?.upiEnabled === false
                            ? 'Direct Registration (No Online Fee)'
                            : 'UPI Only'}
                        </span>
                      </span>
                      {event?.upiEnabled !== false && (
                        <span className="font-mono text-base font-bold text-emerald-200 tabular-nums">
                          ₹{pendingCashPreview.paidAmount || calculatedSubjectAmount}
                        </span>
                      )}
                    </div>
                    {event?.upiEnabled !== false && feeBreakdown.processingFee > 0 && (
                      <p className="text-[11px] text-amber-200/90 font-mono">
                        Includes ₹{feeBreakdown.baseFee + feeBreakdown.subjectsSubtotal} Fee + ₹
                        {feeBreakdown.processingFee} {feeBreakdown.processingFeeLabel}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setPendingCashPreview(null)}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-semibold text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{getUiText(event, 'form.previewBackBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCashPreview}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {previewConfirmLabel ||
                        (allowCashPayment
                          ? 'Confirm & Collect Cash'
                          : event?.upiEnabled === false
                          ? 'Confirm & Submit'
                          : `Confirm & Pay ₹${pendingCashPreview.paidAmount || calculatedSubjectAmount}`)}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Unique Registration No. Confirmation Popup */}
          {confirmedCashRecord && (
            <div className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
              <div className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[30px] border-[#30D158]/40 p-6 space-y-5 text-center">
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="h-6 w-6" />
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
                    Registration Confirmed
                  </p>
                  <h3 className="font-display text-lg font-bold text-white">
                    {confirmedCashRecord.nameEnglish || confirmedCashRecord.fullName}
                  </h3>
                  <p className="text-xs text-neutral-400 tabular-nums">
                    Cash ₹{confirmedCashRecord.cashAmount || adminDefaultCash} Collected
                  </p>
                  <p className="text-[11px] text-amber-300 font-medium">
                    Submitted By: {confirmedCashRecord.submittedByName || submittedByLabel}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200 block">
                    Unique Registration No.
                  </span>
                  <div className="flex items-center justify-center gap-2.5">
                    <span className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-wider tabular-nums">
                      {confirmedCashRecord.passCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyConfirmedRegNo}
                      aria-label="Copy Unique Registration No."
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-black/35 hover:bg-black/55 border border-white/15 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedRegNo ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOkAfterConfirm}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>OK · New Registration</span>
                </button>
              </div>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
};
