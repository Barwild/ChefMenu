import { jsPDF } from 'jspdf';
import { PlannedDay, PlanResponse, ShoppingItem } from '../types/api';
import { formatEur } from '../services/api';

export type PdfExportResult = 'saved' | 'shared' | 'cancelled';

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface ExportDietPdfParams {
  plan: PlanResponse;
  days: PlannedDay[];
  scopeLabel: string;
  countryName: string;
  currencySymbol: string;
  dietTypesList: string[];
  dietOptionsList: string[];
  filename: string;
}

export async function exportDietPdf(params: ExportDietPdfParams): Promise<PdfExportResult> {
  const {
    plan,
    days,
    scopeLabel,
    countryName,
    currencySymbol,
    dietTypesList,
    dietOptionsList,
    filename,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const maxWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFillColor(0, 106, 96);
  doc.roundedRect(margin, y, maxWidth, 24, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(`ChefMenu · ${countryName} — ${scopeLabel}`), margin + 5, y + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const metaLine = sanitizePdfText(
    `${plan.request.people} ${plan.request.people === 1 ? 'persona' : 'personas'} · ${plan.selected_store_name} · ${dietTypesList.join(' + ')}`
  );
  doc.text(metaLine, margin + 5, y + 15.5);

  const budgetLine = sanitizePdfText(
    `Cesta: ${formatEur(plan.estimated_total_eur, currencySymbol)} / ${formatEur(plan.budget_eur, currencySymbol)} · ~${plan.nutrition_summary.avg_kcal_per_person_day} kcal/día`
  );
  doc.text(budgetLine, margin + 5, y + 20.5);
  y += 30;

  if (dietOptionsList.length > 0) {
    doc.setTextColor(0, 79, 71);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const optsLines = doc.splitTextToSize(
      sanitizePdfText(`Opciones aplicadas: ${dietOptionsList.join(' · ')}`),
      maxWidth
    );
    doc.text(optsLines, margin, y);
    y += optsLines.length * 4.5 + 3;
  }

  for (const day of days) {
    ensureSpace(18);
    doc.setFillColor(231, 240, 236);
    doc.roundedRect(margin, y, maxWidth, 8.5, 2, 2, 'F');
    doc.setTextColor(0, 32, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      sanitizePdfText(
        `${day.day_name} · Día ${day.day_number} (${day.kcal_per_person} kcal/pers. · ${formatEur(day.total_cost_eur, currencySymbol)})`
      ),
      margin + 3,
      y + 5.8
    );
    y += 12;

    for (const meal of day.meals) {
      ensureSpace(22);
      doc.setTextColor(0, 106, 96);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      const mealHeader = sanitizePdfText(`${meal.slot_label}: ${meal.title}`);
      const headerLines = doc.splitTextToSize(mealHeader, maxWidth);
      doc.text(headerLines, margin, y);
      y += headerLines.length * 4.6;

      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(
        sanitizePdfText(
          `${meal.prep_minutes} min · ${meal.kcal_per_serving} kcal · P ${meal.protein_g}g / C ${meal.carbs_g}g / G ${meal.fat_g}g · ${formatEur(meal.estimated_cost_eur, currencySymbol)}`
        ),
        margin,
        y
      );
      y += 4.5;

      const ingText = sanitizePdfText(
        `Ingredientes: ${meal.ingredients.map((i) => `${i.name} (${i.display_measure})`).join(', ')}`
      );
      const ingLines = doc.splitTextToSize(ingText, maxWidth - 3);
      ensureSpace(ingLines.length * 4.2 + 4);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);
      doc.text(ingLines, margin + 2, y);
      y += ingLines.length * 4.0 + 1;

      if (meal.steps.length > 0) {
        const stepsText = sanitizePdfText(`Preparación: ${meal.steps.join(' ')}`);
        const stepLines = doc.splitTextToSize(stepsText, maxWidth - 3);
        ensureSpace(stepLines.length * 4.0 + 4);
        doc.setTextColor(51, 65, 85);
        doc.text(stepLines, margin + 2, y);
        y += stepLines.length * 4.0 + 3;
      } else {
        y += 2;
      }
    }
    y += 2;
  }

  doc.save(filename);
  return 'saved';
}

export interface ExportShoppingPdfParams {
  plan: PlanResponse;
  checkedSet: Set<string>;
  pantrySet: Set<string>;
  remainingTotalEur: number;
  totalPantrySavings: number;
  coveredCount: number;
  totalItemsCount: number;
  currencySymbol: string;
  filename: string;
}

export async function exportShoppingListPdf(params: ExportShoppingPdfParams): Promise<PdfExportResult> {
  const {
    plan,
    checkedSet,
    pantrySet,
    remainingTotalEur,
    totalPantrySavings,
    coveredCount,
    totalItemsCount,
    currencySymbol,
    filename,
  } = params;

  const isItemInPantry = (item: ShoppingItem) =>
    item.in_pantry || pantrySet.has(item.ingredient_id);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const maxWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFillColor(0, 106, 96);
  doc.roundedRect(margin, y, maxWidth, 22, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(
    sanitizePdfText(`Lista de la Compra — ${plan.shopping_list.store_name}`),
    margin + 5,
    y + 8.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    sanitizePdfText(
      `${plan.period_days} días · ${plan.request.people} pers. · Progreso: ${coveredCount}/${totalItemsCount}`
    ),
    margin + 5,
    y + 14.5
  );
  doc.text(
    sanitizePdfText(
      `Total pendiente: ${formatEur(remainingTotalEur, currencySymbol)} · Ahorro despensa: ${formatEur(totalPantrySavings, currencySymbol)}`
    ),
    margin + 5,
    y + 19.5
  );
  y += 28;

  for (const aisle of plan.shopping_list.aisles) {
    const itemsToBuy = aisle.items.filter((i) => !isItemInPantry(i));
    if (itemsToBuy.length === 0) continue;

    ensureSpace(14);
    doc.setFillColor(231, 240, 236);
    doc.roundedRect(margin, y, maxWidth, 7.5, 1.5, 1.5, 'F');
    doc.setTextColor(0, 32, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(sanitizePdfText(aisle.aisle_name.toUpperCase()), margin + 3, y + 5.2);
    y += 10.5;

    for (const item of itemsToBuy) {
      const checked = checkedSet.has(item.ingredient_id);
      const mark = checked ? '[x]' : '[ ]';
      const lineMain = sanitizePdfText(
        `${mark} ${item.name} — Receta: ${item.needed_display} | Envase: ${item.packs_to_buy} x ${item.pack_name}`
      );
      const wrapped = doc.splitTextToSize(lineMain, maxWidth - 24);
      ensureSpace(wrapped.length * 4.5 + 3);

      doc.setTextColor(checked ? 100 : 15, checked ? 116 : 23, checked ? 139 : 42);
      doc.setFont('helvetica', checked ? 'normal' : 'bold');
      doc.setFontSize(9);
      doc.text(wrapped, margin + 1, y);

      doc.setFont('helvetica', 'bold');
      doc.text(
        sanitizePdfText(formatEur(item.line_total_eur, currencySymbol)),
        margin + maxWidth - 1,
        y,
        { align: 'right' }
      );
      y += wrapped.length * 4.4 + 2;
    }
    y += 2;
  }

  doc.save(filename);
  return 'saved';
}
