import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BriefAnalysis } from '../types/brief';
import { formatQuestionPriority, getPrioritizedQuestions, getVerifiedQuote } from '../utils/briefUtils';

type RGB = [number, number, number];

// Dusty-Rose Fabric Palette translated to RGB for crisp print layout
const ROSE_LIGHT: RGB = [243, 220, 230];   // #F3DCE6
const ROSE_MID: RGB = [232, 196, 212];     // #E8C4D4
const ROSE_SHADOW: RGB = [207, 166, 184];  // #CFA6B8
const WINE_ACCENT: RGB = [124, 58, 88];    // #7C3A58
const INK_DARK: RGB = [42, 28, 35];        // #2A1C23
const INK_MUTED: RGB = [94, 72, 83];       // #5E4853

function formatQuestionStatus(status: string): string {
  return status
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function generateRequirementsPdf(analysis: BriefAnalysis, liveScore: number): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;

  // Header Band using #F3DCE6 highlight & #CFA6B8 crease rule
  doc.setFillColor(...ROSE_LIGHT);
  doc.rect(0, 0, pageWidth, 102, 'F');
  doc.setDrawColor(...ROSE_SHADOW);
  doc.setLineWidth(1);
  doc.line(0, 102, pageWidth, 102);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WINE_ACCENT);
  doc.text('BRIEFREADY  ·  VERIFIED REQUIREMENTS SPECIFICATION', marginX, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...INK_DARK);
  const titleLines = doc.splitTextToSize(analysis.title || 'Project Requirements Brief', contentWidth - 110);
  doc.text(titleLines[0], marginX, 62);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_MUTED);
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  doc.text(`Generated ${dateStr}  ·  ${analysis.points.length} Requirements  ·  ${analysis.checklist.length} Deliverables`, marginX, 82);

  // Readiness Score box on right
  const scoreBoxW = 92;
  const scoreBoxH = 44;
  const scoreBoxX = pageWidth - marginX - scoreBoxW;
  const scoreBoxY = 30;
  doc.setFillColor(...WINE_ACCENT);
  doc.roundedRect(scoreBoxX, scoreBoxY, scoreBoxW, scoreBoxH, 6, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...ROSE_LIGHT);
  doc.text('READINESS', scoreBoxX + scoreBoxW / 2, scoreBoxY + 15, { align: 'center' });
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(`${liveScore}/100`, scoreBoxX + scoreBoxW / 2, scoreBoxY + 34, { align: 'center' });

  let cursorY = 124;

  // Original Client Message Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_DARK);
  doc.text('1. Original Client Message', marginX, cursorY);
  cursorY += 10;

  const wrappedSource = doc.splitTextToSize(analysis.request_text.trim(), contentWidth - 24);
  const sourceBoxHeight = Math.max(42, wrappedSource.length * 14 + 20);
  doc.setFillColor(251, 246, 248);
  doc.setDrawColor(...ROSE_MID);
  doc.roundedRect(marginX, cursorY, contentWidth, sourceBoxHeight, 6, 6, 'FD');

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_MUTED);
  doc.text(wrappedSource, marginX + 12, cursorY + 18);
  cursorY += sourceBoxHeight + 24;

  // Requirements Table with Verified Quotes
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_DARK);
  doc.text('2. Verified Requirements & Source Quotes', marginX, cursorY);
  cursorY += 8;

  const reqRows = analysis.points.map((pt) => {
    const verified = getVerifiedQuote(analysis.request_text, pt);
    const sourceDisplay = verified
      ? `"${verified}"`
      : pt.userAdded
        ? 'Added by reviewer'
        : 'Confirmed during review';

    return [
      pt.category,
      pt.text,
      pt.label.charAt(0).toUpperCase() + pt.label.slice(1),
      sourceDisplay,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Category', 'Requirement', 'Status', 'Verified Quote / Source']],
    body: reqRows.length ? reqRows : [['—', 'No requirements listed', '—', '—']],
    headStyles: {
      fillColor: WINE_ACCENT,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 8.8,
      textColor: INK_DARK,
      cellPadding: 7,
      lineColor: ROSE_MID,
      lineWidth: 0.4,
    },
    alternateRowStyles: {
      fillColor: [253, 248, 250],
    },
    columnStyles: {
      0: { cellWidth: 82, fontStyle: 'bold' },
      1: { cellWidth: 190 },
      2: { cellWidth: 68 },
      3: { cellWidth: contentWidth - 340, fontStyle: 'italic', textColor: INK_MUTED },
    },
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY) + 24;

  // Deliverables Table
  if (cursorY > 700) {
    doc.addPage();
    cursorY = 50;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_DARK);
  doc.text('3. Confirmed Deliverables Checklist', marginX, cursorY);
  cursorY += 8;

  const delivRows = analysis.checklist.map((item, idx) => [
    String(idx + 1),
    item.text,
    item.done ? 'Completed' : 'Confirmed Deliverable',
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['#', 'Deliverable', 'State']],
    body: delivRows.length ? delivRows : [['—', 'No deliverables added', '—']],
    headStyles: {
      fillColor: ROSE_SHADOW,
      textColor: INK_DARK,
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 8.8,
      textColor: INK_DARK,
      cellPadding: 7,
      lineColor: ROSE_MID,
      lineWidth: 0.4,
    },
    alternateRowStyles: {
      fillColor: [253, 248, 250],
    },
    columnStyles: {
      0: { cellWidth: 30, halign: 'center' },
      1: { cellWidth: contentWidth - 150 },
      2: { cellWidth: 120 },
    },
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY) + 24;

  // Client Clarification Questions Table
  if (cursorY > 700) {
    doc.addPage();
    cursorY = 50;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_DARK);
  doc.text('4. Client Clarification Log', marginX, cursorY);
  cursorY += 8;

  const qRows = getPrioritizedQuestions(analysis.questions).map(({ question }, idx) => [
    String(idx + 1),
    question.priority.toUpperCase(),
    question.clientAnswer
      ? `${question.text}\nClient Answer: ${question.clientAnswer}`
      : question.text,
    formatQuestionPriority(question.priority),
    question.options?.length ? `${question.text}\nOptions: ${question.options.join(' / ')}` : question.text,
    formatQuestionStatus(question.status),
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['#', 'Priority', 'Clarification Question', 'Resolution']],
    body: qRows.length ? qRows : [['—', '—', 'No clarification questions recorded', '—']],
    headStyles: {
      fillColor: ROSE_MID,
      textColor: INK_DARK,
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 8.8,
      textColor: INK_DARK,
      cellPadding: 7,
      lineColor: ROSE_MID,
      lineWidth: 0.4,
    },
    alternateRowStyles: {
      fillColor: [253, 248, 250],
    },
    columnStyles: {
      0: { cellWidth: 28, halign: 'center' },
      1: { cellWidth: 58, fontStyle: 'bold' },
      2: { cellWidth: contentWidth - 186 },
      3: { cellWidth: 100 },
    },
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY) + 24;

  // Client Confirmation, Rating & Communication Log (if portal activity exists)
  if (analysis.clientRating || analysis.clientConfirmedAt || (analysis.messages && analysis.messages.length > 0)) {
    if (cursorY > 680) {
      doc.addPage();
      cursorY = 50;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...INK_DARK);
    doc.text('5. Client Confirmation, Rating & Communication Log', marginX, cursorY);
    cursorY += 12;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...INK_MUTED);
    const ratingLine = analysis.clientRating
      ? `Client Clarity Rating: ${analysis.clientRating.score}/5${
          analysis.clientRating.feedback ? ` — "${analysis.clientRating.feedback}"` : ''
        }`
      : 'Client Clarity Rating: Not recorded';
    doc.text(ratingLine, marginX, cursorY);
    cursorY += 14;

    if (analysis.messages && analysis.messages.length > 0) {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        head: [['Sender', 'Message', 'Timestamp']],
        body: analysis.messages.map((m) => [
          m.senderName,
          m.text,
          new Date(m.createdAt).toLocaleString(),
        ]),
        headStyles: {
          fillColor: ROSE_MID,
          textColor: INK_DARK,
          fontStyle: 'bold',
          fontSize: 9,
        },
        bodyStyles: {
          fontSize: 8.5,
          textColor: INK_DARK,
          cellPadding: 6,
          lineColor: ROSE_MID,
          lineWidth: 0.4,
        },
        columnStyles: {
          0: { cellWidth: 90, fontStyle: 'bold' },
          1: { cellWidth: contentWidth - 200 },
          2: { cellWidth: 110 },
        },
      });
    }
  }

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...ROSE_MID);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageH - 36, pageWidth - marginX, pageH - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...INK_MUTED);
    doc.text('BriefReady Verified Requirements Brief', marginX, pageH - 22);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageH - 22, { align: 'right' });
  }

  const slug = (analysis.title || 'BriefReady-Requirements')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  doc.save(`${slug || 'briefready'}-requirements.pdf`);
}
