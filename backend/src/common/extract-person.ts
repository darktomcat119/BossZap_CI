/**
 * Server-side safety net for reference_person extraction in
 * FINANCE_INCOME / FINANCE_EXPENSE records.
 *
 * The system prompt asks GPT to set extracted_data.reference_person
 * whenever a name appears, but the LLM is inconsistent — Junior's real
 * conversation (Mega Print, May 2026) had multiple records like "vale
 * para o funcionário Bruno" saved with reference_person=NULL, so the
 * later FINANCE_QUERY for "Bruno" returned nothing. This module gives
 * us deterministic fallback extraction from the description text.
 *
 * Used in two places:
 *   - `action-executor.ts` after GPT extraction (real-time fix)
 *   - `1778200000000-BackfillReferencePerson.ts` migration (one-time
 *     historical fix)
 */

// Portuguese function words that should never count as a person's name.
// Lowercased; comparison is case-insensitive.
const STOP_WORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas',
  'de', 'do', 'da', 'dos', 'das',
  'para', 'pra', 'pro', 'pras', 'pros',
  'com', 'sem', 'por', 'em', 'no', 'na', 'nos', 'nas',
  'que', 'qual', 'quem',
  'meu', 'minha', 'seu', 'sua', 'teu', 'tua',
  'cliente', 'funcionário', 'funcionaria', 'funcionario',
  'funcionária', 'empregado', 'empregada',
  'mim', 'mim.', 'tudo', 'hoje', 'ontem', 'amanhã', 'amanha',
  'dia', 'mês', 'mes', 'ano',
  'vale', 'adiantamento', 'pagamento', 'recebimento',
  'compra', 'venda', 'serviço', 'servico', 'produto',
]);

// Words that frequently precede a person name in a finance description.
// Examples in Junior's chat that we want to catch:
//   "vale para o funcionário Bruno"
//   "vale pro Ricardo"
//   "Vale para funcionário Bruno"
//   "Recebi do Jonas Bertolini"
//   "Pagamento da Dona Wanda"
//   "Compra da Maria"
const PREPOSITION_PATTERN =
  // (?:^|\s) — word boundary that works with accented chars
  // (?:para|pra|pro|do|da|de|com) — preposition
  // optional fillers: "o|a|os|as|funcionário|cliente"
  // capture: the first 1-3 word group that looks like a name
  /(?:^|[\s,;])(?:para|pra|pro|pras|pros|do|da|de|com)\s+(?:o\s+|a\s+|os\s+|as\s+|um\s+|uma\s+|funcion[aá]ri[oa]\s+|empregad[oa]\s+|cliente\s+|dona\s+|sr\.?\s+|sra\.?\s+|seu\s+|dr\.?\s+|dra\.?\s+)*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\-]{1,}(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\-]{1,}){0,2})/i;

// Pattern for "Name pegou/recebeu/tirou/levou ..." (leading name).
const LEADING_NAME_PATTERN =
  /^\s*(?:o\s+|a\s+|funcion[aá]ri[oa]\s+|cliente\s+|dona\s+|sr\.?\s+|sra\.?\s+|dr\.?\s+|dra\.?\s+)?([A-ZÀ-ÿ][A-Za-zÀ-ÿ'\-]{1,}(?:\s+[A-ZÀ-ÿ][A-Za-zÀ-ÿ'\-]{1,}){0,2})\s+(?:pegou|recebeu|tirou|levou|me pagou|pagou|cobrou)/;

/**
 * Try to find a person name in the description. Returns null when no
 * confident match is found — callers should leave `reference_person`
 * NULL in that case, not invent.
 */
export function extractReferencePerson(description: string | null | undefined): string | null {
  if (!description) return null;
  const desc = String(description).trim();
  if (!desc) return null;

  // 1. Leading-name "Bruno pegou vale" / "Ricardo recebeu"
  const lead = desc.match(LEADING_NAME_PATTERN);
  if (lead) {
    const cleaned = cleanName(lead[1]);
    if (cleaned) return cleaned;
  }

  // 2. Preposition-led "para o Bruno" / "do Ricardo" / "pra Maria"
  const prep = desc.match(PREPOSITION_PATTERN);
  if (prep) {
    const cleaned = cleanName(prep[1]);
    if (cleaned) return cleaned;
  }

  return null;
}

function cleanName(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;:!?]+$/g, '');
  if (!trimmed) return null;

  // Reject if first word is a stop-word.
  const tokens = trimmed.split(/\s+/);
  if (tokens.length === 0) return null;
  if (STOP_WORDS.has(tokens[0].toLowerCase())) return null;

  // Capitalize each token so casing is consistent in the DB (search
  // is case-insensitive anyway, but display reads better).
  const titleCased = tokens
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase())
    .join(' ');

  // Reject if it collapsed to nothing.
  return titleCased.length >= 2 ? titleCased : null;
}
