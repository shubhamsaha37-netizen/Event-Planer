import type { EventConfig } from '../types/event';

export type UiTextGroupId =
  | 'header_home'
  | 'participant_entry'
  | 'form_fields'
  | 'payment_checkout'
  | 'pass_portal'
  | 'organizer_auth'
  | 'pdf_labels';

export interface UiTextGroupMeta {
  id: UiTextGroupId;
  label: string;
  description: string;
}

export interface UiTextDefinition {
  key: string;
  group: UiTextGroupId;
  label: string;
  defaultValue: string;
}

export const UI_TEXT_GROUPS: UiTextGroupMeta[] = [
  {
    id: 'header_home',
    label: 'Header & Home',
    description: 'Top navbar brand title, Live dropdown, WhatsApp Community & Home button',
  },
  {
    id: 'participant_entry',
    label: 'Entry, Lookup & Schedule',
    description: 'Participant tabs (New Pass / Find Pass), registration lookup, and schedule headings',
  },
  {
    id: 'form_fields',
    label: 'Registration Form (#1–#10)',
    description: 'Form header, all #1–#10 field labels/placeholders/hints, fee card & preview modal',
  },
  {
    id: 'payment_checkout',
    label: 'Payment & Checkout',
    description: 'Payable summary, Razorpay checkout, QR/UPI instructions, UTR & screenshot upload',
  },
  {
    id: 'pass_portal',
    label: 'Participant Pass Portal',
    description: 'Pass Verified / Processing banner, Download PDF button, card details & footer note',
  },
  {
    id: 'organizer_auth',
    label: 'Organizer Login & Recovery',
    description: 'Organizer / Staff login tabs, Master Key recovery, and role portal labels',
  },
  {
    id: 'pdf_labels',
    label: 'PDF Summary Headings',
    description: 'Generated registration form PDF header, titles & section captions',
  },
];

export const UI_TEXT_CATALOG: UiTextDefinition[] = [
  // Header & Home
  { key: 'brand.headerTitle', group: 'header_home', label: 'Top Bar Brand Title', defaultValue: 'Sammilani Utsav' },
  { key: 'brand.backHomeBtn', group: 'header_home', label: 'Back to Home Button Text', defaultValue: 'Home' },
  { key: 'home.liveMenuHeading', group: 'header_home', label: 'Live Menu Heading', defaultValue: 'Watch Event Live' },
  { key: 'home.liveMenuSubtext', group: 'header_home', label: 'Live Menu Description (Link Set)', defaultValue: 'Opens Facebook Live broadcast for participants.' },
  { key: 'home.liveMenuOpenBtn', group: 'header_home', label: 'Open Facebook Live Button', defaultValue: 'Open Facebook Live' },
  { key: 'home.liveUnavailable', group: 'header_home', label: 'Live Stream Unavailable Notice', defaultValue: 'Facebook Live stream link is not added yet. An Organizer can set it in Event Settings.' },
  { key: 'home.whatsappHeading', group: 'header_home', label: 'WhatsApp Community Dropdown Heading', defaultValue: 'Official WhatsApp Community' },
  { key: 'home.whatsappBtnText', group: 'header_home', label: 'Join WhatsApp Community Button', defaultValue: 'Join WhatsApp Community' },
  { key: 'home.whatsappUnavailable', group: 'header_home', label: 'WhatsApp Community Unavailable Notice', defaultValue: 'WhatsApp Community link has not been added yet. An Organizer can add it in Settings → Live & WhatsApp.' },

  // Participant Entry, Lookup & Schedule
  { key: 'entry.headingRegister', group: 'participant_entry', label: 'Entry Card Heading (Form Step)', defaultValue: 'Participant Registration' },
  { key: 'entry.headingPayment', group: 'participant_entry', label: 'Entry Card Heading (Payment Step)', defaultValue: 'Submit & Pay' },
  { key: 'entry.tabNewPass', group: 'participant_entry', label: 'Tab 1 — New Pass', defaultValue: 'New Pass' },
  { key: 'entry.tabFindPass', group: 'participant_entry', label: 'Tab 2 — Find Pass', defaultValue: 'Find Pass' },
  { key: 'entry.lookupLabel', group: 'participant_entry', label: 'Find Pass Input Label', defaultValue: 'Unique Registration No.' },
  { key: 'entry.lookupBtn', group: 'participant_entry', label: 'Find Pass Submit Button', defaultValue: 'Open My Pass' },
  { key: 'entry.lookupNotFound', group: 'participant_entry', label: 'Find Pass Not Found Error', defaultValue: 'No matching pass found. Please check your exact Unique Registration No.' },
  { key: 'entry.scheduleHeading', group: 'participant_entry', label: 'Schedule Section Heading', defaultValue: 'Event Date, Time & Schedule' },
  { key: 'entry.scheduleEmpty', group: 'participant_entry', label: 'Schedule Empty State Text', defaultValue: 'Program schedule will be announced shortly.' },
  { key: 'entry.backBtn', group: 'participant_entry', label: 'Back Button Label', defaultValue: 'Back' },

  // Form Fields (#1 to #10)
  { key: 'form.headerTitle', group: 'form_fields', label: 'Form Title', defaultValue: 'আবেদন পত্র (Application Form)' },
  { key: 'form.headerSubtitle', group: 'form_fields', label: 'Form Subtitle', defaultValue: 'Receive / Register No সাবমিট করার পর স্বয়ংক্রিয়ভাবে তৈরি হবে' },
  { key: 'form.dateLabel', group: 'form_fields', label: 'Form Date Prefix', defaultValue: 'তারিখ / Date:' },
  { key: 'form.label.1_nameEnglish', group: 'form_fields', label: 'Field #1 Label (Name English)', defaultValue: '1) Name in English (Block Letter) :-' },
  { key: 'form.placeholder.1_nameEnglish', group: 'form_fields', label: 'Field #1 Placeholder', defaultValue: 'ENTER FULL NAME IN BLOCK LETTERS' },
  { key: 'form.label.2_nameBengali', group: 'form_fields', label: 'Field #2 Label (Name Bengali)', defaultValue: '২) আবেদনকারীর নাম (বাংলায়) :-' },
  { key: 'form.hint.2_nameBengaliAuto', group: 'form_fields', label: 'Field #2 Auto-Transliterate Hint', defaultValue: 'Auto-typed in Bengali (editable)' },
  { key: 'form.placeholder.2_nameBengali', group: 'form_fields', label: 'Field #2 Placeholder', defaultValue: 'ইংরেজিতে নাম লিখলে এখানে বাংলায় চলে আসবে (সম্পাদনা করা যাবে)' },
  { key: 'form.label.3_fatherName', group: 'form_fields', label: 'Field #3 Label (Father Name)', defaultValue: '৩) আবেদনকারীর বাবার নাম :-' },
  { key: 'form.placeholder.3_fatherName', group: 'form_fields', label: 'Field #3 Placeholder', defaultValue: "পিতার নাম লিখুন / Father's Name" },
  { key: 'form.label.4_class', group: 'form_fields', label: 'Field #4 Label (Class)', defaultValue: '৪) শ্রেণী নির্বাচন করুন (Class) :-' },
  { key: 'form.hint.4_class', group: 'form_fields', label: 'Field #4 Hint', defaultValue: '(১লা জানুয়ারী, ২০২৭ সালে পাঠরত শ্রেণী অনুযায়ী — বিভাগ স্বয়ংক্রিয়ভাবে সিলেক্ট হবে)' },
  { key: 'form.label.5_school', group: 'form_fields', label: 'Field #5 Label (School)', defaultValue: '৫) আবেদনকারীর পাঠরত বিদ্যালয় :-' },
  { key: 'form.hint.5_schoolOptional', group: 'form_fields', label: 'Field #5 Pre-Nursery Optional Hint', defaultValue: '(নার্সারির আগে হলে ঐচ্ছিক)' },
  { key: 'form.placeholder.5_school', group: 'form_fields', label: 'Field #5 Placeholder', defaultValue: "বিদ্যালয়ের নাম লিখুন / School Name" },
  { key: 'form.label.6_address', group: 'form_fields', label: 'Field #6 Label (Address)', defaultValue: '৬) ঠিকানা :-' },
  { key: 'form.placeholder.6_address', group: 'form_fields', label: 'Field #6 Placeholder', defaultValue: 'সম্পূর্ণ ঠিকানা লিখুন / Full Address' },
  { key: 'form.label.7_mobile', group: 'form_fields', label: 'Field #7 Label (Mobile)', defaultValue: '৭) মোবাইল নম্বর :-' },
  { key: 'form.placeholder.7_mobile', group: 'form_fields', label: 'Field #7 Placeholder', defaultValue: '10-digit mobile number (e.g. 9876543210)' },
  { key: 'form.label.8_division', group: 'form_fields', label: 'Field #8 Label (Division)', defaultValue: '৮) শিশু উৎসবে অংশগ্রহণের বিভাগ (২০২৭) :-' },
  { key: 'form.hint.8_division', group: 'form_fields', label: 'Field #8 Auto Hint', defaultValue: '(Class দিলে অটো সিলেক্ট হবে)' },
  { key: 'form.label.9_subjects', group: 'form_fields', label: 'Field #9 Label (Subjects)', defaultValue: '৯) শিশু উৎসবে অংশগ্রহণের বিষয় :- (✓)' },
  { key: 'form.hint.9_subjectsUnlimited', group: 'form_fields', label: 'Field #9 Unlimited Hint', defaultValue: '[ঐচ্ছিক যদি ১০ নং নির্বাচন করেন · যতগুলো ইচ্ছা নির্বাচন করুন]' },
  { key: 'form.label.10_specialSubjects', group: 'form_fields', label: 'Field #10 Label', defaultValue: '১০) বিশেষ বিষয় :- (✓)' },
  { key: 'form.hint.10_specialSubjects', group: 'form_fields', label: 'Field #10 Helper Hint', defaultValue: '[৯ নং বাদে শুধু বিশেষ বিষয়ও নেওয়া যাবে · ৯ ও ১০ মিলিয়ে অন্তত ১টি আবশ্যিক]' },
  { key: 'form.combinedValidationError', group: 'form_fields', label: 'Error When Neither #9 Nor #10 Selected', defaultValue: '৯) বিষয় অথবা ১০) বিশেষ বিষয় থেকে কমপক্ষে ১টি নির্বাচন করুন (Select at least 1 item from #9 or #10).' },
  { key: 'form.feeCardTitle', group: 'form_fields', label: 'Fee Card Title', defaultValue: 'নির্বাচিত বিষয়ের ফি হিসাব (Fee Calculation)' },
  { key: 'form.feeEmptyHint', group: 'form_fields', label: 'Fee Card Empty Hint', defaultValue: '৯ বা ১০ নং থেকে অংশগ্রহণের বিষয় নির্বাচন করুন' },
  { key: 'form.feeRegularLabel', group: 'form_fields', label: 'Fee Card — #9 Regular Subtotal Label', defaultValue: '৯) সাধারণ বিষয়' },
  { key: 'form.feeSpecialLabel', group: 'form_fields', label: 'Fee Card — #10 Special Subtotal Label', defaultValue: '১০) বিশেষ বিষয়' },
  { key: 'form.feeTotalLabel', group: 'form_fields', label: 'Fee Card — Total Amount Label', defaultValue: 'Total Amount' },
  { key: 'form.paymentModeLabel', group: 'form_fields', label: 'Form Payment Mode Row Label', defaultValue: 'Payment Mode' },
  { key: 'form.submitBtnOnline', group: 'form_fields', label: 'Submit Button Label (Online)', defaultValue: 'Submit & Pay' },
  { key: 'form.submitBtnZeroFee', group: 'form_fields', label: 'Submit Button Label (Direct / Free)', defaultValue: 'Submit Form' },
  { key: 'form.previewTitle', group: 'form_fields', label: 'Preview Modal Heading', defaultValue: 'Preview & Confirm Registration' },
  { key: 'form.previewSubtitle', group: 'form_fields', label: 'Preview Modal Subtitle', defaultValue: 'Sabhi details check karein, phir confirm button par click karein.' },
  { key: 'form.previewBackBtn', group: 'form_fields', label: 'Preview Modal — Back / Edit Button', defaultValue: 'Back / Edit' },
  { key: 'form.previewSubmittedByLabel', group: 'form_fields', label: 'Preview Modal — Submitted By Label', defaultValue: 'Submitted By' },

  // Payment & Checkout
  { key: 'payment.payableAmountLabel', group: 'payment_checkout', label: 'Checkout Summary Payable Label', defaultValue: 'Payable Amount' },
  { key: 'payment.utrLabel', group: 'payment_checkout', label: 'UTR / Ref Input Label', defaultValue: 'Payment Reference / UTR No.' },
  { key: 'payment.utrPlaceholder', group: 'payment_checkout', label: 'UTR Input Placeholder', defaultValue: 'Enter 12-digit UTR / UPI Transaction ID if paid' },
  { key: 'payment.proofTitle', group: 'payment_checkout', label: 'Screenshot Proof Card Title', defaultValue: 'Payment Screenshot / Camera Photo Proof' },
  { key: 'payment.proofSubtitle', group: 'payment_checkout', label: 'Screenshot Proof Instructions', defaultValue: 'Mandatory: Attach payment screenshot from gallery or capture a photo using your camera.' },
  { key: 'payment.attachScreenshotBtn', group: 'payment_checkout', label: 'Attach Screenshot Button', defaultValue: 'Attach Screenshot' },
  { key: 'payment.takePhotoBtn', group: 'payment_checkout', label: 'Take Photo Camera Button', defaultValue: 'Take Photo (Camera)' },
  { key: 'payment.backToEditBtn', group: 'payment_checkout', label: 'Back to Edit Form Button', defaultValue: 'Back to Edit Form' },
  { key: 'payment.submitProofBtn', group: 'payment_checkout', label: 'Submit Proof for Verification Button', defaultValue: 'Submit for Admin Verification' },
  { key: 'payment.confirmPopupDownloadBtn', group: 'payment_checkout', label: 'Success Modal — Download PDF Button', defaultValue: 'Download Form PDF' },
  { key: 'payment.confirmPopupOkBtn', group: 'payment_checkout', label: 'Success Modal — OK Button', defaultValue: 'OK · New Registration' },

  // Participant Pass Portal
  { key: 'pass.regNoLabel', group: 'pass_portal', label: 'Pass Header — Reg. No. Label', defaultValue: 'Receive / Reg. No' },
  { key: 'pass.statusVerified', group: 'pass_portal', label: 'Pass Banner — Verified Badge', defaultValue: 'Verified' },
  { key: 'pass.statusProcessing', group: 'pass_portal', label: 'Pass Banner — Processing Badge', defaultValue: 'Processing' },
  { key: 'pass.verifiedSubtext', group: 'pass_portal', label: 'Pass Banner — Verified Message', defaultValue: 'Updated and verified by Admin.' },
  { key: 'pass.processingSubtext', group: 'pass_portal', label: 'Pass Banner — Processing Message', defaultValue: 'Waiting for Admin verification. Once Admin updates your details & payment, this card turns Green (Verified).' },
  { key: 'pass.downloadPdfBtn', group: 'pass_portal', label: 'Pass Download PDF Button', defaultValue: 'Download PDF' },
  { key: 'pass.rowDivision', group: 'pass_portal', label: 'Pass Card Row — Division', defaultValue: 'বিভাগ / Division' },
  { key: 'pass.rowSubjects', group: 'pass_portal', label: 'Pass Card Row — #9 Subjects', defaultValue: 'বিষয় / Subjects' },
  { key: 'pass.rowSpecialSubjects', group: 'pass_portal', label: 'Pass Card Row — #10 Special Bishay', defaultValue: 'বিশেষ বিষয় / Special Bishay' },
  { key: 'pass.rowFather', group: 'pass_portal', label: 'Pass Card Row — Father', defaultValue: 'বাবার নাম / Father' },
  { key: 'pass.rowSchool', group: 'pass_portal', label: 'Pass Card Row — School', defaultValue: 'বিদ্যালয় / School' },
  { key: 'pass.rowAddress', group: 'pass_portal', label: 'Pass Card Row — Address', defaultValue: 'ঠিকানা / Address' },
  { key: 'pass.rowPhone', group: 'pass_portal', label: 'Pass Card Row — Phone', defaultValue: 'মোবাইল / Phone' },
  { key: 'pass.rowSubmittedBy', group: 'pass_portal', label: 'Pass Card Row — Submitted By', defaultValue: 'Submitted By' },

  // Organizer Login & Recovery
  { key: 'auth.headerTitle', group: 'organizer_auth', label: 'Organizer Login Card Heading', defaultValue: 'Organizer sign in' },
  { key: 'auth.headerSubtitle', group: 'organizer_auth', label: 'Organizer Login Card Subtitle', defaultValue: 'Sign in with your Admin username & passcode or an active Team Role username.' },
  { key: 'auth.usernameLabel', group: 'organizer_auth', label: 'Login Username Field Label', defaultValue: 'Username (Admin or Team Role)' },
  { key: 'auth.passcodeLabel', group: 'organizer_auth', label: 'Login Passcode / PIN Field Label', defaultValue: 'Passcode / Staff PIN' },
  { key: 'auth.signInBtn', group: 'organizer_auth', label: 'Sign In Button Label', defaultValue: 'Sign in' },
  { key: 'auth.forgotPasscodeBtn', group: 'organizer_auth', label: 'Forgot Passcode Link Label', defaultValue: 'Forgot Admin Passcode? Use Master Key Recovery' },
  { key: 'auth.masterRecoveryTitle', group: 'organizer_auth', label: 'Master Recovery Heading', defaultValue: 'Admin Recovery with Master Key' },
  { key: 'auth.masterRecoveryBtn', group: 'organizer_auth', label: 'Master Recovery Submit Button', defaultValue: 'Verify Master Key & Unlock' },

  // PDF Labels
  { key: 'pdf.orgHeading', group: 'pdf_labels', label: 'PDF Page 1 Tagline', defaultValue: 'OFFICIAL REGISTRATION FORM SUMMARY' },
  { key: 'pdf.regNoCaption', group: 'pdf_labels', label: 'PDF Unique Reg No. Box Caption', defaultValue: 'UNIQUE REGISTRATION NO.' },
  { key: 'pdf.submittedByCaption', group: 'pdf_labels', label: 'PDF Submitted By Label', defaultValue: 'SUBMITTED BY / DESK' },
  { key: 'pdf.subjectsCaption', group: 'pdf_labels', label: 'PDF #9 Subjects Caption', defaultValue: '9. SUBJECTS SELECTED' },
  { key: 'pdf.specialSubjectCaption', group: 'pdf_labels', label: 'PDF #10 Special Bishay Caption', defaultValue: '10. SPECIAL BISHAY' },
  { key: 'pdf.footerNote', group: 'pdf_labels', label: 'PDF Page 1 Footer Note', defaultValue: 'Keep your Unique Registration No. safe for verification and event entry.' },
];

export const DEFAULT_UI_TEXTS: Record<string, string> = UI_TEXT_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item.defaultValue;
    return acc;
  },
  {} as Record<string, string>,
);

/**
 * Look up a customizable UI text string from `event.uiTexts`.
 * Falls back cleanly to `overrideFallback` (if provided) or the catalog default.
 */
export function getUiText(
  event: Pick<EventConfig, 'uiTexts'> | null | undefined,
  key: string,
  overrideFallback?: string,
): string {
  const custom = event?.uiTexts?.[key];
  if (typeof custom === 'string' && custom.trim().length > 0) {
    return custom;
  }
  if (overrideFallback !== undefined) {
    return overrideFallback;
  }
  return DEFAULT_UI_TEXTS[key] ?? '';
}
