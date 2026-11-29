import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import {
  formatSubmittedByLabel,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import { getUiText } from '../data/uiTextCatalog';
import {
  EventConfig,
  FormBgBlendStyle,
  FormBgImageMeta,
  FormPdfTemplateMeta,
  ParticipantRecord,
  PdfStampPosition,
} from '../types/event';

export async function fetchFormPdfTemplateMeta(): Promise<FormPdfTemplateMeta> {
  try {
    const res = await fetch('/api/form-template/meta', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Could not fetch form PDF status');
    }
    return (await res.json()) as FormPdfTemplateMeta;
  } catch {
    return {
      exists: false,
      fileName: null,
      pageCount: 0,
      sizeBytes: 0,
      updatedAt: null,
      stampPosition: 'top-right',
    };
  }
}

export async function fetchFormBgImageMeta(): Promise<FormBgImageMeta> {
  try {
    const res = await fetch('/api/form-bg/meta', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Could not fetch form background image status');
    }
    return (await res.json()) as FormBgImageMeta;
  } catch {
    return {
      exists: false,
      fileName: null,
      mimeType: null,
      sizeBytes: 0,
      opacity: 0.25,
      blendStyle: 'watermark',
      updatedAt: null,
    };
  }
}

async function loadFormBgImageElement(
  bgMeta: FormBgImageMeta
): Promise<HTMLImageElement | null> {
  if (!bgMeta.exists || typeof document === 'undefined') return null;
  try {
    const res = await fetch(
      `/api/form-bg/image?v=${bgMeta.updatedAt || Date.now()}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  } catch {
    return null;
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const cleaned = (text || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return ['—'];

  const paragraphs = cleaned.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : ['—'];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function resolveParticipantStatus(
  participant: ParticipantRecord,
  event: EventConfig
): { statusText: string; isVerified: boolean; isHoldOrReject: boolean } {
  const statusText = (
    participant.formStatus ||
    (participant.paymentStatus === 'processing'
      ? event.defaultSubmittedFormStatus || 'Processing'
      : event.defaultConfirmedFormStatus || 'Verified')
  ).trim();
  const lower = statusText.toLowerCase();
  const isHoldOrReject =
    lower.includes('reject') ||
    lower.includes('cancel') ||
    lower.includes('hold') ||
    lower.includes('correct');
  const isVerified =
    participant.paymentStatus !== 'processing' &&
    !lower.includes('pending') &&
    !lower.includes('process') &&
    !isHoldOrReject;
  return { statusText, isVerified, isHoldOrReject };
}

async function renderPageOneFormOverlayPng(
  participant: ParticipantRecord,
  event: EventConfig,
  pageWidthPt: number,
  pageHeightPt: number,
  transparentOuterCanvas: boolean,
  bgConfig?: {
    img: HTMLImageElement;
    opacity: number;
    blendStyle: FormBgBlendStyle;
  } | null
): Promise<Uint8Array> {
  if (typeof document === 'undefined') {
    throw new Error('PDF rendering requires browser environment.');
  }

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  // Fit standard design width ~595pt inside target PDF page smoothly
  const SCALE = 2.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(600, Math.round(pageWidthPt * SCALE));
  canvas.height = Math.max(800, Math.round(pageHeightPt * SCALE));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context for PDF.');
  }

  ctx.scale(SCALE, SCALE);
  const W = pageWidthPt;
  const H = pageHeightPt;

  if (transparentOuterCanvas) {
    ctx.clearRect(0, 0, W, H);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
  }

  const FONT_SANS =
    '"Noto Sans Bengali", "Hind Siliguri", "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif';
  const FONT_MONO =
    '"JetBrains Mono", "Consolas", "Courier New", monospace';

  const padX = Math.max(26, Math.min(40, W * 0.06));
  const topY = Math.max(24, Math.min(38, H * 0.04));
  const contentW = W - padX * 2;
  const { statusText, isVerified, isHoldOrReject } = resolveParticipantStatus(
    participant,
    event
  );

  let y = topY;

  const sheetX = padX - 8;
  const sheetY = topY - 6;
  const sheetW = contentW + 16;
  const sheetH = H - topY * 2 + 12;

  // Inner soft card sheet if overlaid onto user's blank page (keeps edge borders intact)
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 10);
  ctx.fillStyle = bgConfig
    ? 'rgba(255, 255, 255, 0.96)'
    : 'rgba(255, 255, 255, 0.92)';
  ctx.fill();

  // Auto-blend uploaded background photo seamlessly inside the Page 1 form sheet
  if (bgConfig && bgConfig.img.naturalWidth > 0 && bgConfig.img.naturalHeight > 0) {
    ctx.save();
    drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 10);
    ctx.clip();

    const imgW = bgConfig.img.naturalWidth;
    const imgH = bgConfig.img.naturalHeight;
    const coverScale = Math.max(sheetW / imgW, sheetH / imgH);
    const drawW = imgW * coverScale;
    const drawH = imgH * coverScale;
    const drawX = sheetX + (sheetW - drawW) / 2;
    const drawY = sheetY + (sheetH - drawH) / 2;

    const clampedOpacity = Math.max(0.05, Math.min(0.85, bgConfig.opacity));
    if (bgConfig.blendStyle === 'multiply') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = clampedOpacity;
      ctx.drawImage(bgConfig.img, drawX, drawY, drawW, drawH);
    } else if (bgConfig.blendStyle === 'tint') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clampedOpacity;
      ctx.drawImage(bgConfig.img, drawX, drawY, drawW, drawH);
    } else {
      // Soft watermark: gentle photo wash + soft radial white feather so text stays crisp
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clampedOpacity;
      ctx.drawImage(bgConfig.img, drawX, drawY, drawW, drawH);

      const radial = ctx.createRadialGradient(
        sheetX + sheetW / 2,
        sheetY + sheetH / 2,
        sheetW * 0.12,
        sheetX + sheetW / 2,
        sheetY + sheetH / 2,
        Math.max(sheetW, sheetH) * 0.68
      );
      radial.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      radial.addColorStop(1, 'rgba(255, 255, 255, 0.42)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = radial;
      ctx.fillRect(sheetX, sheetY, sheetW, sheetH);
    }
    ctx.restore();
  }

  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 10);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  y += 10;

  // --- Header Band: Event Info Left + Unique Reg No Badge Right ---
  const badgeW = Math.min(182, contentW * 0.36);
  const headerLeftW = contentW - badgeW - 14;

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 15px ${FONT_SANS}`;
  const titleLines = wrapTextLines(ctx, event.title || 'Event Registration Form', headerLeftW);
  let headerLeftY = y + 14;
  for (const line of titleLines.slice(0, 2)) {
    ctx.fillText(line, padX + 4, headerLeftY);
    headerLeftY += 18;
  }

  if (event.subtitle) {
    ctx.fillStyle = '#334155';
    ctx.font = `500 9.5px ${FONT_SANS}`;
    const subLines = wrapTextLines(ctx, event.subtitle, headerLeftW);
    for (const line of subLines.slice(0, 2)) {
      ctx.fillText(line, padX + 4, headerLeftY);
      headerLeftY += 12.5;
    }
  }

  const venueLine = [event.dateLabel, event.timeLabel, event.venue, event.city]
    .filter(Boolean)
    .join(' · ');
  if (venueLine) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 8.5px ${FONT_SANS}`;
    const vLines = wrapTextLines(ctx, venueLine, headerLeftW);
    for (const line of vLines.slice(0, 2)) {
      ctx.fillText(line, padX + 4, headerLeftY);
      headerLeftY += 11.5;
    }
  }

  // Unique Registration No Box (Right)
  const regBoxX = padX + contentW - badgeW;
  const regBoxH = Math.max(66, headerLeftY - y + 2);
  drawRoundedRect(ctx, regBoxX, y, badgeW, regBoxH, 8);
  ctx.fillStyle = isVerified ? '#ECFDF5' : isHoldOrReject ? '#FFFBEB' : '#FFF1F2';
  ctx.fill();
  ctx.strokeStyle = isVerified ? '#10B981' : isHoldOrReject ? '#F59E0B' : '#F43F5E';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = isVerified ? '#047857' : isHoldOrReject ? '#B45309' : '#BE123C';
  ctx.font = `700 8px ${FONT_SANS}`;
  ctx.fillText(getUiText(event, 'pdf.regNoCaption'), regBoxX + 10, y + 15);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 15px ${FONT_MONO}`;
  ctx.fillText(
    participant.passCode || `${sanitizeRegPrefix(event.uniqueRegPrefix)}-0000`,
    regBoxX + 10,
    y + 34
  );

  ctx.fillStyle = '#475569';
  ctx.font = `600 8.5px ${FONT_SANS}`;
  ctx.fillText(
    `Status: ${statusText.toUpperCase()}`,
    regBoxX + 10,
    y + 52
  );

  y = Math.max(headerLeftY, y + regBoxH) + 10;

  // Divider
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX + 4, y);
  ctx.lineTo(padX + contentW - 4, y);
  ctx.stroke();
  y += 12;

  // --- Section Title: Official Application Details ---
  drawRoundedRect(ctx, padX + 4, y, contentW - 8, 22, 5);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 10px ${FONT_SANS}`;
  ctx.fillText(
    getUiText(event, 'pdf.orgHeading'),
    padX + 14,
    y + 14.5
  );
  y += 30;

  const boxGap = 8;
  const halfW = (contentW - 8 - boxGap) / 2;

  const drawFieldCard = (
    x: number,
    top: number,
    w: number,
    label: string,
    value: string,
    options?: { mono?: boolean; highlightColor?: string; minHeight?: number }
  ): number => {
    const innerPadX = 10;
    const textMaxW = w - innerPadX * 2;
    ctx.font = options?.mono ? `700 11px ${FONT_MONO}` : `600 10.5px ${FONT_SANS}`;
    const lines = wrapTextLines(ctx, value || '—', textMaxW);
    const bodyH = lines.length * 14.5;
    const h = Math.max(options?.minHeight || 38, 22 + bodyH + 6);

    drawRoundedRect(ctx, x, top, w, h, 6);
    ctx.fillStyle = bgConfig ? 'rgba(248, 250, 252, 0.72)' : '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = bgConfig ? 'rgba(148, 163, 184, 0.7)' : '#CBD5E1';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `600 8.5px ${FONT_SANS}`;
    ctx.fillText(label, x + innerPadX, top + 13);

    ctx.fillStyle = options?.highlightColor || '#0F172A';
    ctx.font = options?.mono ? `700 11px ${FONT_MONO}` : `600 10.5px ${FONT_SANS}`;
    let lineY = top + 27.5;
    for (const ln of lines) {
      ctx.fillText(ln, x + innerPadX, lineY);
      lineY += 14.5;
    }
    return h;
  };

  // Row 1: Full-width Name in English + Bengali Name side by side
  const hRow1Left = drawFieldCard(
    padX + 4,
    y,
    halfW,
    '১) Name in English (Block Letter)',
    (participant.nameEnglish || participant.fullName || '—').toUpperCase()
  );
  const hRow1Right = drawFieldCard(
    padX + 4 + halfW + boxGap,
    y,
    halfW,
    '২) আবেদনকারীর নাম (বাংলায়)',
    participant.nameBengali || '—'
  );
  y += Math.max(hRow1Left, hRow1Right) + boxGap;

  // Row 2: Father Name + Mobile Number
  const hRow2Left = drawFieldCard(
    padX + 4,
    y,
    halfW,
    '৩) বাবার নাম / Father’s Name',
    participant.fatherName || '—'
  );
  const hRow2Right = drawFieldCard(
    padX + 4 + halfW + boxGap,
    y,
    halfW,
    '৭) মোবাইল নম্বর / Mobile No.',
    participant.phone || '—',
    { mono: true }
  );
  y += Math.max(hRow2Left, hRow2Right) + boxGap;

  // Row 3: Class (with legacy DOB if any) + Division
  const classDisplay = [participant.studentClass, participant.dob]
    .filter(Boolean)
    .join(' · ');
  const hRow3Left = drawFieldCard(
    padX + 4,
    y,
    halfW,
    '৪) শ্রেণী / Class',
    classDisplay || '—'
  );
  const hRow3Right = drawFieldCard(
    padX + 4 + halfW + boxGap,
    y,
    halfW,
    '৮) অংশগ্রহণের বিভাগ / Division',
    participant.division || participant.tier || '—',
    { highlightColor: '#B45309' }
  );
  y += Math.max(hRow3Left, hRow3Right) + boxGap;

  // Row 4: School Name (Full Width)
  const hRow4 = drawFieldCard(
    padX + 4,
    y,
    contentW - 8,
    '৫) পাঠরত বিদ্যালয় / School Name',
    participant.schoolName || '—'
  );
  y += hRow4 + boxGap;

  // Row 5: Full Address (Full Width)
  const hRow5 = drawFieldCard(
    padX + 4,
    y,
    contentW - 8,
    '৬) ঠিকানা / Full Address',
    participant.address || '—'
  );
  y += hRow5 + boxGap + 2;

  // --- Section: Selected Subjects (#9) & Special Bishay (#10) ---
  const subjects = Array.isArray(participant.subjects)
    ? participant.subjects
    : [];
  const specialSubjects = Array.isArray(participant.specialSubjects)
    ? participant.specialSubjects
    : [];
  const subjBoxX = padX + 4;
  const subjBoxW = contentW - 8;
  const subjText =
    subjects.length > 0
      ? subjects.map((s, idx) => `${idx + 1}. ${s}`).join('   |   ')
      : '—';

  ctx.font = `600 9.5px ${FONT_SANS}`;
  const subjLines = wrapTextLines(ctx, subjText, subjBoxW - 22);
  const subjBoxH = Math.max(44, 24 + subjLines.length * 14 + 6);

  drawRoundedRect(ctx, subjBoxX, y, subjBoxW, subjBoxH, 7);
  ctx.fillStyle = bgConfig ? 'rgba(240, 253, 244, 0.74)' : '#F0FDF4';
  ctx.fill();
  ctx.strokeStyle = '#86EFAC';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#065F46';
  ctx.font = `700 8.5px ${FONT_SANS}`;
  ctx.fillText(
    `${getUiText(event, 'pdf.subjectsCaption')} (${subjects.length} Selected)`,
    subjBoxX + 10,
    y + 14
  );

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 9.5px ${FONT_SANS}`;
  let subjY = y + 29;
  for (const ln of subjLines) {
    ctx.fillText(ln, subjBoxX + 10, subjY);
    subjY += 14;
  }
  y += subjBoxH + boxGap;

  if (specialSubjects.length > 0) {
    const spText = specialSubjects
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join('   |   ');
    ctx.font = `600 9.5px ${FONT_SANS}`;
    const spLines = wrapTextLines(ctx, spText, subjBoxW - 22);
    const spBoxH = Math.max(42, 24 + spLines.length * 14 + 6);

    drawRoundedRect(ctx, subjBoxX, y, subjBoxW, spBoxH, 7);
    ctx.fillStyle = bgConfig ? 'rgba(255, 251, 235, 0.74)' : '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#B45309';
    ctx.font = `700 8.5px ${FONT_SANS}`;
    ctx.fillText(
      `${getUiText(event, 'pdf.specialSubjectCaption')} (${specialSubjects.length} Selected)`,
      subjBoxX + 10,
      y + 14
    );

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 9.5px ${FONT_SANS}`;
    let spY = y + 29;
    for (const ln of spLines) {
      ctx.fillText(ln, subjBoxX + 10, spY);
      spY += 14;
    }
    y += spBoxH + boxGap;
  }

  // --- Section: Payment & Verification Summary ---
  const amountVal =
    participant.paymentMethod === 'Cash'
      ? participant.cashAmount || participant.paidAmount || '0'
      : participant.paidAmount || '0';
  const channelLabel =
    participant.paymentMethod === 'Cash'
      ? 'Cash Desk'
      : participant.paymentChannel || 'Online Payment';
  const payRefLabel =
    participant.razorpayPaymentId ||
    participant.paymentRef ||
    participant.paymentUniqueCode ||
    'N/A';

  const payLeft = drawFieldCard(
    padX + 4,
    y,
    halfW,
    'Payment Mode & Amount',
    `${channelLabel} · ₹${amountVal} (${
      participant.paymentStatus === 'confirmed' ? 'Paid & Confirmed' : 'Processing'
    })`,
    {
      highlightColor:
        participant.paymentStatus === 'confirmed' ? '#047857' : '#BE123C',
    }
  );
  const payRight = drawFieldCard(
    padX + 4 + halfW + boxGap,
    y,
    halfW,
    'Payment ID / Reference / Date',
    `${payRefLabel} · ${new Date(participant.registeredAt).toLocaleDateString()}`,
    { mono: true }
  );
  y += Math.max(payLeft, payRight) + boxGap;

  const submittedByH = drawFieldCard(
    padX + 4,
    y,
    contentW - 8,
    getUiText(event, 'pdf.submittedByCaption'),
    formatSubmittedByLabel(participant, event),
    { highlightColor: '#0F172A', minHeight: 34 }
  );
  y += submittedByH + boxGap;

  if (participant.scrutinyNote) {
    const noteH = drawFieldCard(
      padX + 4,
      y,
      contentW - 8,
      'Admin Scrutiny Note',
      participant.scrutinyNote,
      { highlightColor: '#B45309', minHeight: 34 }
    );
    y += noteH + boxGap;
  }

  // Footer Stamp Line inside safe bottom
  const footerY = H - topY - 18;
  const pdfNote = getUiText(event, 'pdf.footerNote');
  if (pdfNote && y + 18 < footerY - 14) {
    ctx.fillStyle = '#64748B';
    ctx.font = `500 8px ${FONT_SANS}`;
    ctx.fillText(pdfNote, padX + 4, footerY - 14);
  }
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(padX + 4, footerY - 8);
  ctx.lineTo(padX + contentW - 4, footerY - 8);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `500 8.5px ${FONT_SANS}`;
  ctx.fillText(
    `Reg. No: ${
      participant.passCode || sanitizeRegPrefix(event.uniqueRegPrefix)
    }  ·  Submitted: ${new Date(
      participant.registeredAt
    ).toLocaleString()}`,
    padX + 4,
    footerY + 5
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isVerified ? '#047857' : isHoldOrReject ? '#B45309' : '#BE123C';
  ctx.font = `700 9px ${FONT_SANS}`;
  ctx.fillText(
    `STATUS: ${statusText.toUpperCase()}`,
    padX + contentW - 4,
    footerY + 5
  );
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const res = await fetch(dataUrl);
  const arrBuf = await res.arrayBuffer();
  return new Uint8Array(arrBuf);
}

function computeStampCoords(
  position: PdfStampPosition,
  pageW: number,
  pageH: number,
  boxW: number,
  boxH: number
): { x: number; y: number } {
  const marginX = 22;
  const marginY = 18;
  let x = pageW - boxW - marginX;
  let y = pageH - boxH - marginY;

  if (position === 'top-left') {
    x = marginX;
    y = pageH - boxH - marginY;
  } else if (position === 'top-center') {
    x = (pageW - boxW) / 2;
    y = pageH - boxH - marginY;
  } else if (position === 'bottom-right') {
    x = pageW - boxW - marginX;
    y = marginY;
  }

  return {
    x: Math.max(8, Math.min(pageW - boxW - 8, x)),
    y: Math.max(8, Math.min(pageH - boxH - 8, y)),
  };
}

export async function downloadParticipantFormPdf(
  participant: ParticipantRecord,
  event: EventConfig
): Promise<{ usedTemplate: boolean; pageCount: number }> {
  const [meta, bgMeta] = await Promise.all([
    fetchFormPdfTemplateMeta(),
    fetchFormBgImageMeta(),
  ]);
  const loadedBgImg = await loadFormBgImageElement(bgMeta);
  const bgConfig = loadedBgImg
    ? {
        img: loadedBgImg,
        opacity: bgMeta.opacity,
        blendStyle: bgMeta.blendStyle,
      }
    : null;

  let pdfDoc: PDFDocument;
  let usedTemplate = false;

  if (meta.exists) {
    const pdfRes = await fetch('/api/form-template/pdf', { cache: 'no-store' });
    if (pdfRes.ok) {
      const templateBytes = await pdfRes.arrayBuffer();
      pdfDoc = await PDFDocument.load(templateBytes);
      usedTemplate = true;
    } else {
      pdfDoc = await PDFDocument.create();
      pdfDoc.addPage([595.28, 841.89]);
    }
  } else {
    pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595.28, 841.89]);
  }

  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    pdfDoc.addPage([595.28, 841.89]);
  }

  const allPages = pdfDoc.getPages();
  const firstPage = allPages[0];
  const { width: p1W, height: p1H } = firstPage.getSize();

  // Page 1: Render complete registration form overlay onto blank Page 1 (with optional blended background photo)
  const overlayPngBytes = await renderPageOneFormOverlayPng(
    participant,
    event,
    p1W,
    p1H,
    usedTemplate,
    bgConfig
  );
  const embeddedOverlay = await pdfDoc.embedPng(overlayPngBytes);
  firstPage.drawImage(embeddedOverlay, {
    x: 0,
    y: 0,
    width: p1W,
    height: p1H,
  });

  // Pages 2..N: Auto-stamp Unique Registration No. on every remaining page
  if (allPages.length > 1) {
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const regNoText = `Reg. No: ${
      participant.passCode || sanitizeRegPrefix(event.uniqueRegPrefix)
    }`;
    const fontSize = 11;
    const textWidth = boldFont.widthOfTextAtSize(regNoText, fontSize);
    const padX = 10;
    const boxW = textWidth + padX * 2;
    const boxH = 24;
    const stampPos: PdfStampPosition = meta.stampPosition || 'top-right';

    for (let i = 1; i < allPages.length; i++) {
      const page = allPages[i];
      const { width, height } = page.getSize();
      const { x, y } = computeStampCoords(stampPos, width, height, boxW, boxH);

      page.drawRectangle({
        x,
        y,
        width: boxW,
        height: boxH,
        color: rgb(1, 1, 1),
        borderColor: rgb(0.06, 0.46, 0.32),
        borderWidth: 1.2,
      });

      page.drawText(regNoText, {
        x: x + padX,
        y: y + 7,
        size: fontSize,
        font: boldFont,
        color: rgb(0.06, 0.09, 0.16),
      });
    }
  }

  const finalBytes = await pdfDoc.save();
  const blob = new Blob([new Uint8Array(finalBytes)], {
    type: 'application/pdf',
  });
  const blobUrl = URL.createObjectURL(blob);

  const safeCode = (
    participant.passCode ||
    `${sanitizeRegPrefix(event.uniqueRegPrefix)}-registration`
  )
    .replace(/[^\w\-]+/g, '_')
    .slice(0, 40);

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${safeCode}-registration-form.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 4000);

  return {
    usedTemplate,
    pageCount: allPages.length,
  };
}
