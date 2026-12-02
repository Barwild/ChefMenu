import { Platform } from 'react-native';
import { jsPDF } from 'jspdf';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { PlannedDay, PlanResponse, ShoppingItem } from '../types/api';
import { formatEur } from '../services/api';

function sanitizePdfText(raw: string): string {
  // Remove emojis/surrogate pairs unsupported by standard PDF Type1 fonts while keeping Spanish accents, €, £
  return raw
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function shareNativePdf(html: string, dialogTitle: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const available = await Sharing.isAvailableAsync();
  if (available) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle,
      UTI: 'com.adobe.pdf',
    });
  } else {
    await Print.printAsync({ html });
  }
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

export async function exportDietPdf(params: ExportDietPdfParams): Promise<void> {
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

  if (Platform.OS === 'web') {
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

    // Header Banner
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
        const mealHeader = sanitizePdfText(
          `${meal.slot_label}: ${meal.title}`
        );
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
    return;
  }

  // Native Android / iOS HTML -> PDF via expo-print + expo-sharing
  const daysHtml = days
    .map(
      (day) => `
      <div class="day-block">
        <div class="day-header">
          <span>${escapeHtml(day.day_name)} · Día ${day.day_number}</span>
          <span>${day.kcal_per_person} kcal/pers. · ${escapeHtml(formatEur(day.total_cost_eur, currencySymbol))}</span>
        </div>
        ${day.meals
          .map(
            (meal) => `
          <div class="meal-card">
            <div class="meal-title">${escapeHtml(meal.slot_label)}: ${escapeHtml(meal.title)}</div>
            <div class="meal-meta">${meal.prep_minutes} min · ${meal.kcal_per_serving} kcal · P ${meal.protein_g}g / C ${meal.carbs_g}g / G ${meal.fat_g}g · ${escapeHtml(formatEur(meal.estimated_cost_eur, currencySymbol))}</div>
            <div class="meal-ing"><strong>Ingredientes:</strong> ${meal.ingredients.map((i) => `${escapeHtml(i.name)} (${escapeHtml(i.display_measure)})`).join(', ')}</div>
            <div class="meal-steps"><strong>Preparación:</strong> ${meal.steps.map((s) => escapeHtml(s)).join(' ')}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `
    )
    .join('');

  const html = `<!DOCTYPE html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <style>
        @page { margin: 14mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0F172A; font-size: 12px; line-height: 1.45; }
        .hero { background: #006A60; color: #FFFFFF; padding: 14px 16px; border-radius: 10px; margin-bottom: 14px; }
        .hero h1 { margin: 0 0 4px 0; font-size: 18px; }
        .hero p { margin: 2px 0; font-size: 11px; opacity: 0.94; }
        .day-block { margin-bottom: 14px; }
        .day-header { display: flex; justify-content: space-between; background: #E7F0EC; color: #00201C; font-weight: 700; padding: 7px 10px; border-radius: 6px; margin-bottom: 8px; }
        .meal-card { border: 1px solid #DCE5E1; border-radius: 8px; padding: 8px 10px; margin-bottom: 7px; page-break-inside: avoid; }
        .meal-title { font-weight: 700; color: #006A60; font-size: 13px; }
        .meal-meta { color: #475569; font-size: 11px; margin: 2px 0 4px 0; }
        .meal-ing, .meal-steps { font-size: 11.5px; margin-top: 3px; }
      </style>
    </head>
    <body>
      <div class="hero">
        <h1>ChefMenu · ${escapeHtml(countryName)} — ${escapeHtml(scopeLabel)}</h1>
        <p>${plan.request.people} ${plan.request.people === 1 ? 'persona' : 'personas'} · ${escapeHtml(plan.selected_store_name)} · ${escapeHtml(dietTypesList.join(' + '))}</p>
        <p>Cesta estimada: ${escapeHtml(formatEur(plan.estimated_total_eur, currencySymbol))} / ${escapeHtml(formatEur(plan.budget_eur, currencySymbol))} · ~${plan.nutrition_summary.avg_kcal_per_person_day} kcal/día</p>
      </div>
      ${daysHtml}
    </body>
  </html>`;

  await shareNativePdf(html, filename);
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

export async function exportShoppingListPdf(params: ExportShoppingPdfParams): Promise<void> {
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

  if (Platform.OS === 'web') {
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
    return;
  }

  const aislesHtml = plan.shopping_list.aisles
    .map((aisle) => {
      const itemsToBuy = aisle.items.filter((i) => !isItemInPantry(i));
      if (itemsToBuy.length === 0) return '';
      return `
        <div class="aisle">
          <div class="aisle-title">${escapeHtml(aisle.aisle_name)}</div>
          ${itemsToBuy
            .map((item) => {
              const checked = checkedSet.has(item.ingredient_id);
              return `
                <div class="item ${checked ? 'done' : ''}">
                  <span class="box">${checked ? '✓' : ''}</span>
                  <div class="info">
                    <div class="name">${escapeHtml(item.name)}</div>
                    <div class="meta">Receta: ${escapeHtml(item.needed_display)} · Envase: ${item.packs_to_buy} × ${escapeHtml(item.pack_name)}</div>
                  </div>
                  <div class="price">${escapeHtml(formatEur(item.line_total_eur, currencySymbol))}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <style>
        @page { margin: 14mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0F172A; font-size: 12px; }
        .hero { background: #006A60; color: #FFFFFF; padding: 14px 16px; border-radius: 10px; margin-bottom: 14px; }
        .hero h1 { margin: 0 0 4px 0; font-size: 18px; }
        .hero p { margin: 2px 0; font-size: 11px; }
        .aisle { margin-bottom: 12px; }
        .aisle-title { background: #E7F0EC; color: #00201C; font-weight: 700; padding: 6px 10px; border-radius: 6px; margin-bottom: 6px; text-transform: uppercase; font-size: 11px; }
        .item { display: flex; align-items: flex-start; gap: 8px; padding: 6px 4px; border-bottom: 1px solid #E5E7EB; page-break-inside: avoid; }
        .item.done .name { text-decoration: line-through; color: #64748B; }
        .box { width: 16px; height: 16px; border: 1.5px solid #006A60; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #006A60; flex-shrink: 0; margin-top: 2px; }
        .info { flex: 1; }
        .name { font-weight: 700; font-size: 12.5px; }
        .meta { color: #475569; font-size: 11px; }
        .price { font-weight: 700; white-space: nowrap; }
      </style>
    </head>
    <body>
      <div class="hero">
        <h1>Lista de la Compra — ${escapeHtml(plan.shopping_list.store_name)}</h1>
        <p>${plan.period_days} días · ${plan.request.people} pers. · Progreso: ${coveredCount}/${totalItemsCount}</p>
        <p>Total pendiente: ${escapeHtml(formatEur(remainingTotalEur, currencySymbol))} · Ahorro despensa: ${escapeHtml(formatEur(totalPantrySavings, currencySymbol))}</p>
      </div>
      ${aislesHtml}
    </body>
  </html>`;

  await shareNativePdf(html, filename);
}
