import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Home,
  MapPin,
} from 'lucide-react';
import { formatSubmittedByLabel } from '../data/eventDefaults';
import { getUiText } from '../data/uiTextCatalog';
import { EventConfig, ParticipantRecord } from '../types/event';
import { downloadParticipantFormPdf } from '../utils/generateRegistrationPdf';

interface ParticipantPortalProps {
  event: EventConfig;
  participant: ParticipantRecord;
  onBackHome: () => void;
}

export const ParticipantPortal: React.FC<ParticipantPortalProps> = ({
  event,
  participant,
  onBackHome,
}) => {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const handleDownloadPdf = async () => {
    setPdfError('');
    setDownloadingPdf(true);
    try {
      await downloadParticipantFormPdf(participant, event);
    } catch {
      setPdfError('Could not generate PDF. Please try again.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const statusText = (
    participant.formStatus ||
    (participant.paymentStatus === 'processing'
      ? event.defaultSubmittedFormStatus || 'Pending Verification'
      : event.defaultConfirmedFormStatus || 'Approved')
  ).trim();
  const lowerStatus = statusText.toLowerCase();
  const isVerified =
    participant.paymentStatus !== 'processing' &&
    !lowerStatus.includes('pending') &&
    !lowerStatus.includes('process') &&
    !lowerStatus.includes('reject') &&
    !lowerStatus.includes('correction') &&
    !lowerStatus.includes('hold');

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pb-12 pt-4 ios-sheet-pop">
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Apple Wallet-style Registration Pass Card (Red = Processing, Green = Verified) */}
        <section
          className={`lg:col-span-5 rounded-[28px] backdrop-blur-[36px] backdrop-saturate-180 border p-6 flex flex-col justify-between transition-colors duration-300 shadow-[0_24px_56px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.24)] ${
            isVerified
              ? 'bg-gradient-to-b from-emerald-900/75 to-emerald-950/85 border-[#30D158]/50'
              : 'bg-gradient-to-b from-rose-900/75 to-rose-950/85 border-[#FF453A]/50'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/15">
              <div>
                {participant.nameBengali && (
                  <p className="text-sm font-semibold text-white/90">
                    {participant.nameBengali}
                  </p>
                )}
                <h2 className="font-display text-xl font-bold text-white mt-0.5">
                  {participant.nameEnglish || participant.fullName}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] text-neutral-300 block">
                  {getUiText(event, 'pass.regNoLabel')}
                </span>
                <span className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                  {participant.passCode}
                </span>
              </div>
            </div>

            {/* 2-State Status Banner: Red Processing vs Green Verified + Download Button beside Verified */}
            <div
              className={`my-4 p-4 rounded-xl border ${
                isVerified
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                  : 'bg-rose-500/25 border-rose-400/60 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold tracking-wide uppercase">
                  {isVerified ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-emerald-300 shrink-0" />
                      <span className="text-emerald-200">
                        {getUiText(event, 'pass.statusVerified')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-5 w-5 text-rose-300 shrink-0" />
                      <span className="text-rose-200">
                        {getUiText(event, 'pass.statusProcessing')}
                      </span>
                    </>
                  )}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {participant.paymentUniqueCode && (
                    <span className="font-mono text-xs font-bold text-white bg-black/40 px-2.5 py-1 rounded-lg border border-white/20 tabular-nums">
                      {participant.paymentUniqueCode}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                      isVerified
                        ? 'bg-emerald-400 hover:bg-emerald-300 text-neutral-950'
                        : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {downloadingPdf
                        ? 'Generating...'
                        : getUiText(event, 'pass.downloadPdfBtn')}
                    </span>
                  </button>
                </div>
              </div>
              {pdfError && (
                <p className="text-xs text-rose-200 mt-1.5" role="alert">
                  {pdfError}
                </p>
              )}
              <p className="text-xs mt-1.5 leading-relaxed opacity-90">
                {isVerified
                  ? getUiText(event, 'pass.verifiedSubtext')
                  : getUiText(event, 'pass.processingSubtext')}
              </p>
              {participant.scrutinyNote && (
                <p className="mt-2 pt-2 border-t border-white/15 text-xs font-medium text-amber-200">
                  Note: {participant.scrutinyNote}
                </p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-white/15 space-y-2.5 text-xs sm:text-sm">
            {participant.division && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {getUiText(event, 'pass.rowDivision')}
                </span>
                <span className="font-semibold text-amber-300 text-right">
                  {participant.division}
                </span>
              </div>
            )}
            {participant.subjects && participant.subjects.length > 0 && (
              <div className="flex flex-col gap-1 py-1">
                <span className="text-neutral-300">
                  {getUiText(event, 'pass.rowSubjects')}
                </span>
                <span className="font-medium text-white text-xs leading-relaxed">
                  {participant.subjects.join(' · ')}
                </span>
              </div>
            )}
            {participant.specialSubjects && participant.specialSubjects.length > 0 && (
              <div className="flex flex-col gap-1 py-1">
                <span className="text-[#64B5F6]">
                  {getUiText(event, 'pass.rowSpecialSubjects')}
                </span>
                <span className="font-medium text-white text-xs leading-relaxed">
                  {participant.specialSubjects.join(' · ')}
                </span>
              </div>
            )}
            {participant.fatherName && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {getUiText(event, 'pass.rowFather')}
                </span>
                <span className="text-white text-right">
                  {participant.fatherName}
                </span>
              </div>
            )}
            {(participant.dob || participant.studentClass) && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {participant.dob ? 'জন্ম ও শ্রেণী' : 'শ্রেণী / Class'}
                </span>
                <span className="text-white text-right tabular-nums">
                  {[participant.dob, participant.studentClass]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            )}
            {participant.schoolName && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {getUiText(event, 'pass.rowSchool')}
                </span>
                <span className="text-white text-right">
                  {participant.schoolName}
                </span>
              </div>
            )}
            {participant.address && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {getUiText(event, 'pass.rowAddress')}
                </span>
                <span className="text-white text-right max-w-[60%]">
                  {participant.address}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/10">
              <span className="text-neutral-300">Payment</span>
              <span
                className={`font-semibold text-right ${
                  participant.paymentStatus === 'processing'
                    ? 'text-rose-200'
                    : 'text-emerald-200'
                }`}
              >
                {participant.paymentStatus === 'processing'
                  ? `Processing${
                      participant.paidAmount ? ` (₹${participant.paidAmount})` : ''
                    }${
                      participant.paymentUniqueCode
                        ? ` · ${participant.paymentUniqueCode}`
                        : ''
                    }`
                  : participant.paymentMethod === 'Cash'
                  ? `Cash${participant.cashAmount ? ` (₹${participant.cashAmount})` : ''} · Verified`
                  : `Verified (${participant.paymentChannel || 'Online'})${
                      participant.paidAmount ? ` · ₹${participant.paidAmount}` : ''
                    }${
                      participant.paymentUniqueCode
                        ? ` · ${participant.paymentUniqueCode}`
                        : ''
                    }`}
              </span>
            </div>
            {(participant.razorpayPaymentId || participant.paymentRef) && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-neutral-300">
                  {participant.razorpayPaymentId ? 'Payment ID' : 'Ref / UTR'}
                </span>
                <span className="font-mono text-xs text-white tabular-nums">
                  {participant.razorpayPaymentId || participant.paymentRef}
                </span>
              </div>
            )}
            {participant.paymentProofUrl && (
              <div className="flex items-center justify-between gap-4 pt-1">
                <span className="text-neutral-300">Payment Proof</span>
                <img
                  src={participant.paymentProofUrl}
                  alt="Attached payment proof"
                  className="h-12 w-12 rounded-lg object-cover border border-white/25 bg-black"
                />
              </div>
            )}
            <div className="flex items-center justify-between gap-4">
              <span className="text-neutral-300">
                {event.formStatusLabel || 'Form Status'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold text-right ${
                  isVerified ? 'text-emerald-200' : 'text-rose-200'
                }`}
              >
                {isVerified ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <Clock className="h-4 w-4 shrink-0" />
                )}
                <span>{statusText}</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-neutral-300">
                {getUiText(event, 'pass.rowPhone')}
              </span>
              <span className="font-mono text-xs text-white tabular-nums">
                {participant.phone}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/10">
              <span className="text-neutral-300">
                {getUiText(event, 'pass.rowSubmittedBy')}
              </span>
              <span className="text-xs font-semibold text-amber-300 text-right">
                {formatSubmittedByLabel(participant, event)}
              </span>
            </div>
          </div>
        </section>

        {/* Right: Event Details & Live Schedule */}
        <section className="lg:col-span-7 ios-glass-card rounded-[28px] p-6 flex flex-col justify-between">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              {event.title}
            </h1>
            <p className="text-sm text-neutral-300 mt-2 leading-relaxed">
              {event.subtitle}
            </p>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 pb-5 border-b border-white/10 text-sm">
              <div className="flex items-start gap-2.5 text-neutral-200">
                <Calendar className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-white">{event.dateLabel}</p>
                  <p className="text-xs text-neutral-400">{event.timeLabel}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-neutral-200">
                <MapPin className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-white">{event.venue}</p>
                  <p className="text-xs text-neutral-400">{event.city}</p>
                </div>
              </div>
            </div>

            <div className="mt-5">
              <h3 className="font-display text-base font-semibold text-white mb-3">
                {getUiText(event, 'entry.scheduleHeading')}
              </h3>
              {event.schedule.length === 0 ? (
                <p className="text-xs text-neutral-400 py-3">
                  {getUiText(event, 'entry.scheduleEmpty')}
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {event.schedule.map((slot) => (
                    <div
                      key={slot.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {slot.title}
                        </p>
                        <p className="text-xs text-neutral-400">
                          {slot.stage} · {slot.speaker}
                        </p>
                      </div>
                      <div className="sm:text-right shrink-0">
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
          </div>

          <p className="mt-6 pt-4 border-t border-white/10 text-xs text-neutral-400">
            Need help with entry, venue updates, or announcements? Tap the top-right{' '}
            {event.whatsappButtonLabel?.trim() || 'WhatsApp Community'} button to join{' '}
            {event.whatsappTeamName || 'our WhatsApp Community'}.
          </p>
        </section>
      </div>
    </div>
  );
};
