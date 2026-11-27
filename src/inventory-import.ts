import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import Fuse from 'fuse.js';
import * as XLSX from 'xlsx';

import { inventoryApi } from '@/api';
import drugCardWorkbook from '../assets/data/DrugCard.xlsx';

type DrugCardEntry = {
  a_name?: string;
  e_name?: string;
  active?: string;
  units?: number;
  dosage_form?: string;
  normalizedAName: string;
  normalizedEName: string;
  normalizedAFirstSector: string;
  normalizedEFirstSector: string;
};

type InventoryRow = Record<string, unknown>;
type InventorySpreadsheetResult = {
  rows: InventoryRow[];
};

type InventorySpreadsheetOptions = {
  inventoryExists?: boolean;
  onCompletionProgress?: (completed: number, total: number) => void;
};

const moveQuantityToEnd = (text: string) => {
  const quantities: string[] = [];
  const cleaned = text.replace(/(\d+(?:[.,]\d+)?)(?:\s*)(مللي|مللى|جم|جرام)/g, (_, number: string, unit: string) => {
    quantities.push(`${number}${unit}`);
    return '';
  });
  const normalized = cleaned.replace(/\s+/g, ' ').trim();
  return quantities.length ? `${normalized} ${quantities.join(' ')}`.trim() : normalized;
};

const normalizeName = (text: string) => moveQuantityToEnd(text)
  .replace(/أ|إ|آ/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/مللي|مللى/g, 'مل')
  .replace(/جرام/g, 'جم')
  .replace(/مل جرام|ملجرام/g, 'مجم')
  .replace(/معلق/g, 'شراب')
  .replace(/(?:كبسولات|كبسولة|كبسوله)/g, 'كبسول')
  .replace(/(?:أقراص|اقراص)/g, 'قرص')
  .replace(/أكياس|اكياس/g, 'كيس')
  .replace(/(?:قطرة|قطره)/g, 'نقط')
  .replace(/امبولات|أمبولات/g, 'امبول')
  .replace(/[-/]/g, '')
  .trim()
  .toLowerCase();

const firstSector = (text: string) => text.split(/\s+|[-,/()]+/)[0]?.trim() || text;

let referencePromise: Promise<DrugCardEntry[]> | undefined;

async function loadDrugCard(): Promise<DrugCardEntry[]> {
  if (!referencePromise) {
    referencePromise = (async () => {
      const [asset] = await Asset.loadAsync(drugCardWorkbook);
      const uri = asset.localUri ?? asset.uri;
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const workbook = XLSX.read(base64, { type: 'base64' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const referenceRows = XLSX.utils.sheet_to_json<Omit<DrugCardEntry,
        'normalizedAName' | 'normalizedEName' | 'normalizedAFirstSector' | 'normalizedEFirstSector'>>(sheet);
      return referenceRows.map((drug) => ({
        ...drug,
        normalizedAName: normalizeName(drug.a_name ?? ''),
        normalizedEName: normalizeName(drug.e_name ?? ''),
        normalizedAFirstSector: normalizeName(firstSector(drug.a_name ?? '')),
        normalizedEFirstSector: normalizeName(firstSector(drug.e_name ?? '')),
      }));
    })().catch((error: unknown) => {
      referencePromise = undefined;
      throw error;
    });
  }
  return referencePromise;
}

const parseNumber = (value: unknown, field: string, rowNumber: number) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number'
    ? value
    : Number.parseFloat(String(value).trim().replace(',', '.'));
  if (!Number.isFinite(parsed)) throw new Error(`${field} in row ${rowNumber} must be a valid number.`);
  return parsed;
};

export async function parseInventorySpreadsheet(
  sheetRows: unknown[][],
  options: InventorySpreadsheetOptions = {},
): Promise<InventorySpreadsheetResult> {
  if (sheetRows.length < 2) throw new Error('The spreadsheet must contain a header and at least one data row.');
  const headers = sheetRows[0].map((header) => String(header ?? '').trim().toLowerCase());
  const hasNames = ['a_name', 'e_name', 'ar_name', 'en_name'].some((header) => headers.includes(header));
  const hasCode = headers.includes('code') || headers.includes('drug_code');
  if (!headers.includes('price') || !headers.includes('quantity')
    || (!hasNames && !(options.inventoryExists && hasCode))) {
    throw new Error('The file must include price, quantity, and a_name/e_name columns (or a code column for an existing inventory).');
  }

  const drugs = options.inventoryExists ? [] : await loadDrugCard();
  const exactEnglish = new Map<string, DrugCardEntry>();
  const exactArabic = new Map<string, DrugCardEntry>();
  for (const drug of drugs) {
    if (drug.e_name) exactEnglish.set(normalizeName(drug.e_name), drug);
    if (drug.a_name) exactArabic.set(normalizeName(drug.a_name), drug);
  }
  const firstSectorFuse = {
    arabic: new Fuse(drugs, {
      keys: ['normalizedAFirstSector'],
      threshold: 0.2,
      includeScore: true,
    }),
    english: new Fuse(drugs, {
      keys: ['normalizedEFirstSector'],
      threshold: 0.2,
      includeScore: true,
    }),
  };
  const lowConfidenceIndexes = new Set<number>();
  const parsedRows = sheetRows.slice(1)
    .filter((row) => row.some((value) => (
      value !== null
      && value !== undefined
      && String(value).trim() !== ''
    )))
    .map((row, index) => {
      const source: Record<string, unknown> = {};
      headers.forEach((header, index) => { source[header] = row[index]; });
      let arName = String(source.ar_name ?? source.a_name ?? '').trim();
      let enName = String(source.en_name ?? source.e_name ?? '').trim();
      const searchName = arName || enName;
      const searchLanguage = arName ? 'arabic' : 'english';
      const normalizedSearchName = normalizeName(searchName);

      if (!arName && enName) arName = exactEnglish.get(normalizeName(enName))?.a_name ?? '';
      if (!enName && arName) enName = exactArabic.get(normalizeName(arName))?.e_name ?? '';

      const sectorResults = searchName
        ? firstSectorFuse[searchLanguage].search(normalizeName(firstSector(searchName)))
        : [];
      const fullNameResults = sectorResults.length
        ? new Fuse(sectorResults.map((result) => result.item), {
          keys: [searchLanguage === 'arabic' ? 'normalizedAName' : 'normalizedEName'],
          threshold: 0.2,
          includeScore: true,
        }).search(normalizedSearchName)
        : [];
      const bestResult = fullNameResults[0];
      const matchedName = bestResult
        ? searchLanguage === 'arabic'
          ? bestResult.item.normalizedAName
          : bestResult.item.normalizedEName
        : '';
      const confidence = bestResult
        ? matchedName === normalizedSearchName
          ? 1
          : 1 - (bestResult.score ?? 1)
        : 0;
      const match = confidence >= 0.85 ? bestResult?.item : undefined;
      if (searchName && confidence < 0.85) lowConfidenceIndexes.add(index);
      if (!arName && match?.a_name) arName = match.a_name;
      if (!enName && match?.e_name) enName = match.e_name;

      return {
        drug_code: source.drug_code || source.code || null,
        ar_name: arName || null,
        en_name: enName || null,
        price: parseNumber(source.price, 'Price', index + 2),
        quantity: parseNumber(source.quantity, 'Quantity', index + 2),
        units_count: match?.units ?? parseNumber(source.units_count, 'Units', index + 2),
        dosage_form: match?.dosage_form ?? source.dosage_form ?? null,
        active: match?.active ?? source.active ?? source.active_material ?? null,
      };
    });

  if (!options.inventoryExists) {
    const completionItems = parsedRows.flatMap((row, index) => {
      const arName = typeof row.ar_name === 'string' ? row.ar_name.trim() : '';
      const enName = typeof row.en_name === 'string' ? row.en_name.trim() : '';
      const dosageForm = typeof row.dosage_form === 'string' ? row.dosage_form.trim() : '';
      const activeMaterial = typeof row.active === 'string' ? row.active.trim() : '';
      const unitsCount = row.units_count;
      const incomplete = !arName || !enName || !dosageForm
        || unitsCount === null || unitsCount === undefined || !activeMaterial;
      if ((!incomplete && !lowConfidenceIndexes.has(index)) || (!arName && !enName)) return [];
      return [{
        index,
        drug_code: typeof row.drug_code === 'string' || typeof row.drug_code === 'number'
          ? String(row.drug_code)
          : null,
        ar_name: arName || null,
        en_name: enName || null,
        dosage_form: dosageForm || null,
        units_count: typeof unitsCount === 'number' || typeof unitsCount === 'string'
          ? unitsCount
          : null,
        active_material: activeMaterial || null,
      }];
    });

    const batchSize = 50;
    const maxConcurrentBatches = 4;
    let completedBatchCount = 0;
    const totalBatchCount = Math.ceil(completionItems.length / batchSize);
    for (let start = 0; start < completionItems.length; start += batchSize * maxConcurrentBatches) {
      const batches = Array.from({ length: maxConcurrentBatches }, (_, index) =>
        completionItems.slice(start + index * batchSize, start + (index + 1) * batchSize),
      ).filter(batch => batch.length > 0);
      const completedBatches = await Promise.all(
        batches.map(batch => inventoryApi.completeMissingItemsWithAI(batch)),
      );
      completedBatchCount += completedBatches.length;
      options.onCompletionProgress?.(completedBatchCount, totalBatchCount);
      for (const result of completedBatches.flat()) {
        const row = parsedRows[result.index];
        if (!row) throw new Error(`AI completion returned an unexpected row index: ${result.index}`);
        if (!(typeof row.ar_name === 'string' && row.ar_name.trim()) && result.ar_name) row.ar_name = result.ar_name;
        if (!(typeof row.en_name === 'string' && row.en_name.trim()) && result.en_name) row.en_name = result.en_name;
        if (!(typeof row.dosage_form === 'string' && row.dosage_form.trim()) && result.dosage_form) {
          row.dosage_form = result.dosage_form;
        }
        if ((row.units_count === null || row.units_count === undefined) && result.units_count !== null) {
          row.units_count = result.units_count;
        }
        if (!(typeof row.active === 'string' && row.active.trim()) && result.active_material) {
          row.active = result.active_material;
        }
      }
    }
  }

  return { rows: parsedRows };
}
