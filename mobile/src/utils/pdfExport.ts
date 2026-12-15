import { Alert, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { PlannedDay, PlanResponse, ShoppingItem } from '../types/api';
import { formatEur } from '../services/api';

export type PdfExportResult = 'saved' | 'shared' | 'cancelled';

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeFilename(raw: string): string {
  const cleaned = String(raw ?? 'chefmenu.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-');
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

async function saveOrShareNativePdf(html: string, filename: string): Promise<PdfExportResult> {
  const safeName = sanitizeFilename(filename);
  const { uri } = await Print.printToFileAsync({ html });

  let namedUri = uri;
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (baseDir) {
    const targetUri = `${baseDir}${safeName}`;
    try {
      await FileSystem.deleteAsync(targetUri, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: targetUri });
      namedUri = targetUri;
    } catch {
      namedUri = uri;
    }
  }

  if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
    const choice = await new Promise<'share' | 'save' | 'cancel'>((resolve) => {
      let settled = false;
      const done = (val: 'share' | 'save' | 'cancel') => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      Alert.alert(
        'PDF listo',
        `Archivo: ${safeName}`,
        [
          { text: 'Cancelar', style: 'cancel', onPress: () => done('cancel') },
          { text: 'Guardar en carpeta', onPress: () => done('save') },
          { text: 'Compartir (WhatsApp…)', onPress: () => done('share') },
        ],
        { cancelable: true, onDismiss: () => done('cancel') }
      );
    });

    if (choice === 'cancel') {
      return 'cancelled';
    }

    if (choice === 'save') {
      try {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          return 'cancelled';
        }
        const base64 = await FileSystem.readAsStringAsync(namedUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permissions.directoryUri,
          safeName,
          'application/pdf'
        );
        await FileSystem.writeAsStringAsync(destUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return 'saved';
      } catch {
        // Fall back to native share sheet if SAF fails on this device
      }
    }
  }

  const available = await Sharing.isAvailableAsync();
  if (available) {
    await Sharing.shareAsync(namedUri, {
      mimeType: 'application/pdf',
      dialogTitle: safeName,
      UTI: 'com.adobe.pdf',
    });
    return 'shared';
  }

  await Print.printAsync({ html });
  return 'shared';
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

  const optsHtml =
    dietOptionsList.length > 0
      ? `<div class="opts">Opciones aplicadas: ${escapeHtml(dietOptionsList.join(' · '))}</div>`
      : '';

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
        .opts { color: #004F47; font-weight: 700; font-size: 11px; margin-bottom: 10px; }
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
      ${optsHtml}
      ${daysHtml}
    </body>
  </html>`;

  return saveOrShareNativePdf(html, filename);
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

  return saveOrShareNativePdf(html, filename);
}
