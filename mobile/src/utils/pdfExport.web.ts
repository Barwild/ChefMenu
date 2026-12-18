import { jsPDF } from 'jspdf';
import { MealSlot, PlannedDay, PlanResponse, ShoppingItem } from '../types/api';
import { formatEur } from '../services/api';

export type PdfExportResult = 'saved' | 'shared' | 'cancelled';

const DAY_NAMES_EN: Record<string, string> = {
  Lunes: 'Monday',
  Martes: 'Tuesday',
  Miércoles: 'Wednesday',
  Miercoles: 'Wednesday',
  Jueves: 'Thursday',
  Viernes: 'Friday',
  Sábado: 'Saturday',
  Sabado: 'Saturday',
  Domingo: 'Sunday',
};

const SLOT_LABELS_EN: Record<MealSlot, string> = {
  desayuno: 'Breakfast',
  comida: 'Lunch',
  cena: 'Dinner',
  snack: 'Snack',
};

const COUNTRY_ES_TO_EN: Record<string, string> = {
  Irlanda: 'Ireland',
  España: 'Spain',
  'Reino Unido': 'United Kingdom',
  Portugal: 'Portugal',
  Francia: 'France',
  Alemania: 'Germany',
  Italia: 'Italy',
};

const AISLE_NAMES_EN: Record<string, string> = {
  frutas_verduras: 'Fruit & Vegetables',
  carnes_pescados: 'Meat & Fish',
  proteina_vegetal: 'Plant Protein',
  lacteos_huevos: 'Dairy & Eggs',
  granos_pasta: 'Rice, Pasta & Pulses',
  panaderia: 'Bakery & Cereals',
  despensa: 'Pantry, Oils & Sauces',
  frutos_semillas: 'Nuts & Seeds',
  congelados: 'Frozen',
};

function localizeMeasure(measure: string, isEn: boolean): string {
  if (!isEn || !measure) return measure;
  return measure
    .replace(/\buds\b/g, 'pcs')
    .replace(/\bud\b/g, 'pc')
    .replace(/\(aprox\./g, '(approx.');
}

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
  lang?: 'es' | 'en';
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
    lang = 'es',
  } = params;
  const isEn = lang === 'en';
  const displayCountry = isEn ? COUNTRY_ES_TO_EN[countryName] ?? countryName : countryName;
  const peopleLabel =
    plan.request.people === 1
      ? isEn
        ? 'person'
        : 'persona'
      : isEn
      ? 'people'
      : 'personas';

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
  doc.text(sanitizePdfText(`ChefMenu · ${displayCountry} — ${scopeLabel}`), margin + 5, y + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const metaLine = sanitizePdfText(
    `${plan.request.people} ${peopleLabel} · ${plan.selected_store_name} · ${dietTypesList.join(' + ')}`
  );
  doc.text(metaLine, margin + 5, y + 15.5);

  const budgetLine = sanitizePdfText(
    `${isEn ? 'Basket' : 'Cesta'}: ${formatEur(plan.estimated_total_eur, currencySymbol)} / ${formatEur(plan.budget_eur, currencySymbol)} · ~${plan.nutrition_summary.avg_kcal_per_person_day} ${isEn ? 'kcal/day' : 'kcal/día'}`
  );
  doc.text(budgetLine, margin + 5, y + 20.5);
  y += 30;

  if (dietOptionsList.length > 0) {
    doc.setTextColor(0, 79, 71);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const optsLines = doc.splitTextToSize(
      sanitizePdfText(
        `${isEn ? 'Applied preferences' : 'Opciones aplicadas'}: ${dietOptionsList.join(' · ')}`
      ),
      maxWidth
    );
    doc.text(optsLines, margin, y);
    y += optsLines.length * 4.5 + 3;
  }

  for (const day of days) {
    const dayName = isEn ? DAY_NAMES_EN[day.day_name] ?? day.day_name : day.day_name;
    ensureSpace(18);
    doc.setFillColor(231, 240, 236);
    doc.roundedRect(margin, y, maxWidth, 8.5, 2, 2, 'F');
    doc.setTextColor(0, 32, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      sanitizePdfText(
        `${dayName} · ${isEn ? 'Day' : 'Día'} ${day.day_number} (${day.kcal_per_person} ${isEn ? 'kcal/person' : 'kcal/pers.'} · ${formatEur(day.total_cost_eur, currencySymbol)})`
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
      const slotLabel = isEn
        ? SLOT_LABELS_EN[meal.slot] ?? meal.slot_label
        : meal.slot_label;
      const mealTitle = isEn && meal.title_en ? meal.title_en : meal.title;
      const mealSteps =
        isEn && meal.steps_en && meal.steps_en.length > 0 ? meal.steps_en : meal.steps;
      const fatCode = isEn ? 'F' : 'G';
      const mealHeader = sanitizePdfText(`${slotLabel}: ${mealTitle}`);
      const headerLines = doc.splitTextToSize(mealHeader, maxWidth);
      doc.text(headerLines, margin, y);
      y += headerLines.length * 4.6;

      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(
        sanitizePdfText(
          `${meal.prep_minutes} min · ${meal.kcal_per_serving} kcal · P ${meal.protein_g}g / C ${meal.carbs_g}g / ${fatCode} ${meal.fat_g}g · ${formatEur(meal.estimated_cost_eur, currencySymbol)}`
        ),
        margin,
        y
      );
      y += 4.5;

      const ingText = sanitizePdfText(
        `${isEn ? 'Ingredients' : 'Ingredientes'}: ${meal.ingredients.map((i) => `${isEn && i.name_en ? i.name_en : i.name} (${localizeMeasure(i.display_measure, isEn)})`).join(', ')}`
      );
      const ingLines = doc.splitTextToSize(ingText, maxWidth - 3);
      ensureSpace(ingLines.length * 4.2 + 4);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);
      doc.text(ingLines, margin + 2, y);
      y += ingLines.length * 4.0 + 1;

      if (mealSteps.length > 0) {
        const stepsText = sanitizePdfText(
          `${isEn ? 'Instructions' : 'Preparación'}: ${mealSteps.join(' ')}`
        );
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
  lang?: 'es' | 'en';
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
    lang = 'es',
  } = params;
  const isEn = lang === 'en';
  const peopleShort = isEn
    ? plan.request.people === 1
      ? 'person'
      : 'people'
    : 'pers.';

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
    sanitizePdfText(
      `${isEn ? 'Shopping List' : 'Lista de la Compra'} — ${plan.shopping_list.store_name}`
    ),
    margin + 5,
    y + 8.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    sanitizePdfText(
      `${plan.period_days} ${isEn ? 'days' : 'días'} · ${plan.request.people} ${peopleShort} · ${isEn ? 'Progress' : 'Progreso'}: ${coveredCount}/${totalItemsCount}`
    ),
    margin + 5,
    y + 14.5
  );
  doc.text(
    sanitizePdfText(
      `${isEn ? 'Remaining total' : 'Total pendiente'}: ${formatEur(remainingTotalEur, currencySymbol)} · ${isEn ? 'Pantry savings' : 'Ahorro despensa'}: ${formatEur(totalPantrySavings, currencySymbol)}`
    ),
    margin + 5,
    y + 19.5
  );
  y += 28;

  for (const aisle of plan.shopping_list.aisles) {
    const itemsToBuy = aisle.items.filter((i) => !isItemInPantry(i));
    if (itemsToBuy.length === 0) continue;
    const aisleTitle = isEn
      ? AISLE_NAMES_EN[aisle.aisle_id] ?? aisle.aisle_name
      : aisle.aisle_name;

    ensureSpace(14);
    doc.setFillColor(231, 240, 236);
    doc.roundedRect(margin, y, maxWidth, 7.5, 1.5, 1.5, 'F');
    doc.setTextColor(0, 32, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(sanitizePdfText(aisleTitle.toUpperCase()), margin + 3, y + 5.2);
    y += 10.5;

    for (const item of itemsToBuy) {
      const checked = checkedSet.has(item.ingredient_id);
      const mark = checked ? '[x]' : '[ ]';
      const itemName = isEn && item.name_en ? item.name_en : item.name;
      const neededMeasure = localizeMeasure(item.needed_display, isEn);
      const lineMain = sanitizePdfText(
        `${mark} ${itemName} — ${isEn ? 'Recipe' : 'Receta'}: ${neededMeasure} | ${isEn ? 'Pack' : 'Envase'}: ${item.packs_to_buy} x ${item.pack_name}`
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
