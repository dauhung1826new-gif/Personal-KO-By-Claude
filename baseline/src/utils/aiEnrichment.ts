import {
  ActionPlan,
  ComplexityLevel,
  ConceptItem,
  DomainCategory,
  EpistemicDistinctions,
  FeynmanExplanation,
  KeyPoint,
  KnowledgeItem,
  KnowledgeLink,
  ProvenanceQuote,
  ReadingLevel1,
  ReadingLevel2,
  ReadingLevel3,
  ReadingPurpose,
  RecallCard,
  RelationshipType,
} from '../types/index.ts';
import {
  validateKnowledgeItem,
  validateKnowledgeLink,
} from '../storage/validation.ts';

export type EnrichmentUiStatus =
  | 'idle'
  | 'analyzing'
  | 'ready_for_confirmation'
  | 'error';

export type EnrichmentSectionMode = 'keep' | 'fill_missing' | 'replace';
export type EnrichmentAppendMode = 'keep' | 'append';

export interface SectionCoverage {
  hasAnyContent: boolean;
  isComplete: boolean;
  isEmpty: boolean;
  isPartial: boolean;
}

export interface MissingAnalysisReport {
  hasRawContent: boolean;
  hasMissingAnalysis: boolean;
  level1: SectionCoverage;
  level2: SectionCoverage;
  level3: SectionCoverage;
  actionPlan: SectionCoverage;
  recallCards: SectionCoverage;
  quotesAndTags: SectionCoverage;
}

export interface NormalizedEnrichmentResult {
  level1: ReadingLevel1;
  level2: ReadingLevel2;
  level3: ReadingLevel3;
  actionPlan: Omit<ActionPlan, 'practiceStatus' | 'practiceLogs'>;
  recallCards: RecallCard[];
  filteredDuplicateCardCount: number;
  filteredDuplicateQuestions: string[];
  provenanceQuotes: ProvenanceQuote[];
  tags: string[];
}

export interface EnrichmentMergeChoices {
  level1: EnrichmentSectionMode;
  level2: EnrichmentSectionMode;
  level3: EnrichmentSectionMode;
  actionPlan: EnrichmentSectionMode;
  recallCards: EnrichmentAppendMode;
  quotesAndTags: EnrichmentAppendMode;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeRecommendation(
  value: unknown,
  fallback: ReadingLevel1['shouldReadDeepOrSkip']
): ReadingLevel1['shouldReadDeepOrSkip'] {
  if (
    value === 'Đáng đọc sâu' ||
    value === 'Nên lướt qua' ||
    value === 'Chỉ đọc khi cần áp dụng' ||
    value === 'Có thể bỏ qua'
  ) {
    return value;
  }
  return fallback;
}

function normalizeRecallCardType(
  value: unknown
): RecallCard['type'] {
  if (
    value === 'main_idea' ||
    value === 'principle' ||
    value === 'scenario' ||
    value === 'critical' ||
    value === 'comparison'
  ) {
    return value;
  }
  return 'main_idea';
}

export function normalizeComparisonText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeForSimilarity(input: string): Set<string> {
  const normalized = normalizeComparisonText(input);
  if (!normalized) return new Set();
  return new Set(
    normalized
      .split(' ')
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
  );
}

export function areQuestionsNearDuplicate(a: string, b: string): boolean {
  const normA = normalizeComparisonText(a);
  const normB = normalizeComparisonText(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const shorter = normA.length <= normB.length ? normA : normB;
  const longer = normA.length > normB.length ? normA : normB;
  if (shorter.length >= 16 && longer.includes(shorter) && shorter.length / longer.length >= 0.78) {
    return true;
  }

  const tokensA = tokenizeForSimilarity(normA);
  const tokensB = tokenizeForSimilarity(normB);
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  return jaccard >= 0.85;
}

function buildCoverage(filledChecks: boolean[]): SectionCoverage {
  const filledCount = filledChecks.filter(Boolean).length;
  const isEmpty = filledCount === 0;
  const isComplete = filledCount === filledChecks.length;
  return {
    hasAnyContent: filledCount > 0,
    isComplete,
    isEmpty,
    isPartial: filledCount > 0 && !isComplete,
  };
}

export function detectMissingAiSections(item: KnowledgeItem): MissingAnalysisReport {
  const hasRawContent = Boolean(item.rawContent && item.rawContent.trim().length > 0);

  const l1 = item.level1;
  const level1 = buildCoverage([
    Boolean(l1?.mainThesis?.trim()),
    Boolean(l1?.singleTakeaway?.trim()),
    Boolean(l1?.whyItMatters?.trim()),
  ]);

  const l2 = item.level2;
  const level2 = buildCoverage([
    Boolean(l2?.coreSummary?.trim()),
    Array.isArray(l2?.keyPoints) && l2.keyPoints.length > 0,
  ]);

  const l3 = item.level3;
  const ed = l3?.epistemicDistinctions;
  const hasAnyEpistemic = Boolean(
    (ed?.facts?.length || 0) +
      (ed?.opinions?.length || 0) +
      (ed?.hypotheses?.length || 0) +
      (ed?.inferences?.length || 0) >
      0
  );
  const level3 = buildCoverage([
    Boolean(l3?.argumentAnalysis?.trim()),
    hasAnyEpistemic ||
      (Array.isArray(l3?.simpleExplanations) && l3.simpleExplanations.length > 0) ||
      (Array.isArray(l3?.verificationQuestions) && l3.verificationQuestions.length > 0),
  ]);

  const ap = item.actionPlan;
  const actionPlan = buildCoverage([
    Boolean(ap?.corePerspective?.trim()),
    Boolean(ap?.concreteAction?.trim()),
    Boolean(ap?.microVersion?.trim()),
  ]);

  const recallCards = buildCoverage([
    Array.isArray(item.recallCards) && item.recallCards.length > 0,
  ]);

  const quotesAndTags = buildCoverage([
    Array.isArray(item.provenanceQuotes) && item.provenanceQuotes.length > 0,
    Array.isArray(item.tags) && item.tags.length > 0,
  ]);

  const hasMissingAnalysis =
    !level1.isComplete ||
    !level2.isComplete ||
    !level3.isComplete ||
    !actionPlan.isComplete ||
    !recallCards.isComplete;

  return {
    hasRawContent,
    hasMissingAnalysis,
    level1,
    level2,
    level3,
    actionPlan,
    recallCards,
    quotesAndTags,
  };
}

export function normalizeAiEnrichmentPayload(
  rawData: any,
  item: KnowledgeItem
): NormalizedEnrichmentResult {
  const data = rawData && typeof rawData === 'object' ? rawData : {};
  const rawL1 = data.level1 && typeof data.level1 === 'object' ? data.level1 : {};
  const rawL2 = data.level2 && typeof data.level2 === 'object' ? data.level2 : {};
  const rawL3 = data.level3 && typeof data.level3 === 'object' ? data.level3 : {};
  const rawEd =
    rawL3.epistemicDistinctions && typeof rawL3.epistemicDistinctions === 'object'
      ? rawL3.epistemicDistinctions
      : {};
  const rawAp = data.actionPlan && typeof data.actionPlan === 'object' ? data.actionPlan : {};

  const level1: ReadingLevel1 = {
    mainThesis: asString(rawL1.mainThesis),
    whyItMatters: asString(rawL1.whyItMatters),
    shouldReadDeepOrSkip: normalizeRecommendation(
      rawL1.shouldReadDeepOrSkip,
      item.level1?.shouldReadDeepOrSkip || 'Chỉ đọc khi cần áp dụng'
    ),
    recommendationReason: asString(rawL1.recommendationReason),
    singleTakeaway: asString(rawL1.singleTakeaway),
  };

  const keyPoints: KeyPoint[] = Array.isArray(rawL2.keyPoints)
    ? rawL2.keyPoints
        .filter((kp: any) => kp && typeof kp === 'object' && asString(kp.title))
        .map((kp: any) => ({
          title: asString(kp.title),
          explanation: asString(kp.explanation),
          reasoning: asString(kp.reasoning),
        }))
    : [];

  const conceptsAndPrinciples: ConceptItem[] = Array.isArray(rawL2.conceptsAndPrinciples)
    ? rawL2.conceptsAndPrinciples
        .filter((cp: any) => cp && typeof cp === 'object' && asString(cp.term))
        .map((cp: any) => ({
          term: asString(cp.term),
          definition: asString(cp.definition),
          example: asString(cp.example),
        }))
    : [];

  const level2: ReadingLevel2 = {
    coreSummary: asString(rawL2.coreSummary),
    keyPoints,
    conceptsAndPrinciples,
    boundaryConditions: asStringArray(rawL2.boundaryConditions),
    commonMisconceptions: asStringArray(rawL2.commonMisconceptions),
    whatCanBeSkipped: asStringArray(rawL2.whatCanBeSkipped),
  };

  const simpleExplanations: FeynmanExplanation[] = Array.isArray(rawL3.simpleExplanations)
    ? rawL3.simpleExplanations
        .filter((se: any) => se && typeof se === 'object' && asString(se.concept))
        .map((se: any) => ({
          concept: asString(se.concept),
          plainLanguage: asString(se.plainLanguage),
          analogy: asString(se.analogy),
        }))
    : [];

  const epistemicDistinctions: EpistemicDistinctions = {
    facts: asStringArray(rawEd.facts),
    opinions: asStringArray(rawEd.opinions),
    hypotheses: asStringArray(rawEd.hypotheses),
    inferences: asStringArray(rawEd.inferences),
  };

  const level3: ReadingLevel3 = {
    argumentAnalysis: asString(rawL3.argumentAnalysis),
    simpleExplanations,
    epistemicDistinctions,
    noveltyVsPriorKnowledge: asString(rawL3.noveltyVsPriorKnowledge),
    verificationQuestions: asStringArray(rawL3.verificationQuestions),
  };

  const actionPlan: Omit<ActionPlan, 'practiceStatus' | 'practiceLogs'> = {
    corePerspective: asString(rawAp.corePerspective),
    practicalSignificance: asString(rawAp.practicalSignificance),
    triggerSituation: asString(rawAp.triggerSituation),
    concreteAction: asString(rawAp.concreteAction),
    microVersion: asString(rawAp.microVersion),
    verificationSign: asString(rawAp.verificationSign),
    reflectionPrompt: asString(rawAp.reflectionPrompt),
  };

  const provenanceQuotes: ProvenanceQuote[] = Array.isArray(data.provenanceQuotes)
    ? data.provenanceQuotes
        .filter((pq: any) => pq && typeof pq === 'object' && asString(pq.text))
        .map((pq: any) => ({
          text: asString(pq.text),
          location: asString(pq.location) || undefined,
          context: asString(pq.context) || undefined,
        }))
    : [];

  const tags = Array.from(new Set(asStringArray(data.tags)));

  // Deduplicate RecallCards against existing cards and intra-batch
  const existingCards = Array.isArray(item.recallCards) ? item.recallCards : [];
  const existingIds = new Set(existingCards.map((c) => c.id));
  const acceptedQuestions = existingCards.map((c) => c.question);
  const acceptedAnswerKeys = existingCards.map((c) =>
    `${c.type}::${normalizeComparisonText(c.expectedAnswer)}`
  );

  const today = new Date().toISOString().split('T')[0];
  const baseStamp = Date.now();
  const uniqueNewCards: RecallCard[] = [];
  const filteredDuplicateQuestions: string[] = [];

  const rawCards = Array.isArray(data.recallCards) ? data.recallCards : [];
  for (let i = 0; i < rawCards.length; i++) {
    const rc = rawCards[i];
    if (!rc || typeof rc !== 'object') continue;
    const question = asString(rc.question);
    const expectedAnswer = asString(rc.expectedAnswer);
    if (!question || !expectedAnswer) continue;

    const type = normalizeRecallCardType(rc.type);
    const answerKey = `${type}::${normalizeComparisonText(expectedAnswer)}`;

    const isQuestionDup = acceptedQuestions.some((q) =>
      areQuestionsNearDuplicate(q, question)
    );
    const isExactAnswerDup =
      normalizeComparisonText(expectedAnswer).length >= 12 &&
      acceptedAnswerKeys.includes(answerKey);

    if (isQuestionDup || isExactAnswerDup) {
      filteredDuplicateQuestions.push(question);
      continue;
    }

    let cardId = `rc-${item.id}-${baseStamp}-${uniqueNewCards.length + 1}`;
    while (existingIds.has(cardId)) {
      cardId = `${cardId}-${Math.floor(Math.random() * 1000)}`;
    }
    existingIds.add(cardId);
    acceptedQuestions.push(question);
    acceptedAnswerKeys.push(answerKey);

    uniqueNewCards.push({
      id: cardId,
      itemId: item.id,
      itemTitle: item.title,
      type,
      question,
      guidanceHint: asString(rc.guidanceHint),
      expectedAnswer,
      nextReviewDue: today,
      repetitionStage: 0,
      easeFactor: 2.5,
      consecutiveSuccess: 0,
    });
  }

  return {
    level1,
    level2,
    level3,
    actionPlan,
    recallCards: uniqueNewCards,
    filteredDuplicateCardCount: filteredDuplicateQuestions.length,
    filteredDuplicateQuestions,
    provenanceQuotes,
    tags,
  };
}

export function buildDefaultEnrichmentChoices(
  item: KnowledgeItem,
  proposal: NormalizedEnrichmentResult
): EnrichmentMergeChoices {
  const report = detectMissingAiSections(item);

  return {
    level1: report.level1.isComplete ? 'keep' : 'fill_missing',
    level2: report.level2.isComplete ? 'keep' : 'fill_missing',
    level3: report.level3.isComplete ? 'keep' : 'fill_missing',
    actionPlan: report.actionPlan.isComplete ? 'keep' : 'fill_missing',
    recallCards: proposal.recallCards.length > 0 ? 'append' : 'keep',
    quotesAndTags:
      report.quotesAndTags.isComplete ||
      (proposal.provenanceQuotes.length === 0 && proposal.tags.length === 0)
        ? 'keep'
        : 'append',
  };
}

function pickStringField(
  existing: string | undefined,
  proposed: string,
  mode: EnrichmentSectionMode
): string {
  const curr = typeof existing === 'string' ? existing : '';
  if (mode === 'keep') return curr;
  if (mode === 'replace') return proposed || curr;
  // fill_missing: protect any non-empty user content
  return curr.trim() ? curr : proposed;
}

function pickArrayField<T>(
  existing: T[] | undefined,
  proposed: T[],
  mode: EnrichmentSectionMode
): T[] {
  const curr = Array.isArray(existing) ? existing : [];
  if (mode === 'keep') return curr;
  if (mode === 'replace') return proposed.length > 0 ? proposed : curr;
  return curr.length > 0 ? curr : proposed;
}

function mergeLevel1(
  current: ReadingLevel1,
  proposed: ReadingLevel1,
  mode: EnrichmentSectionMode
): ReadingLevel1 {
  if (mode === 'keep') return current;

  const currentHasText = Boolean(
    current.mainThesis?.trim() ||
      current.singleTakeaway?.trim() ||
      current.whyItMatters?.trim() ||
      current.recommendationReason?.trim()
  );

  return {
    mainThesis: pickStringField(current.mainThesis, proposed.mainThesis, mode),
    whyItMatters: pickStringField(current.whyItMatters, proposed.whyItMatters, mode),
    shouldReadDeepOrSkip:
      mode === 'replace' || !currentHasText
        ? proposed.shouldReadDeepOrSkip
        : current.shouldReadDeepOrSkip,
    recommendationReason: pickStringField(
      current.recommendationReason,
      proposed.recommendationReason,
      mode
    ),
    singleTakeaway: pickStringField(
      current.singleTakeaway,
      proposed.singleTakeaway,
      mode
    ),
  };
}

function mergeLevel2(
  current: ReadingLevel2,
  proposed: ReadingLevel2,
  mode: EnrichmentSectionMode
): ReadingLevel2 {
  if (mode === 'keep') return current;
  return {
    coreSummary: pickStringField(current.coreSummary, proposed.coreSummary, mode),
    keyPoints: pickArrayField(current.keyPoints, proposed.keyPoints, mode),
    conceptsAndPrinciples: pickArrayField(
      current.conceptsAndPrinciples,
      proposed.conceptsAndPrinciples,
      mode
    ),
    boundaryConditions: pickArrayField(
      current.boundaryConditions,
      proposed.boundaryConditions,
      mode
    ),
    commonMisconceptions: pickArrayField(
      current.commonMisconceptions,
      proposed.commonMisconceptions,
      mode
    ),
    whatCanBeSkipped: pickArrayField(
      current.whatCanBeSkipped,
      proposed.whatCanBeSkipped,
      mode
    ),
  };
}

function mergeLevel3(
  current: ReadingLevel3,
  proposed: ReadingLevel3,
  mode: EnrichmentSectionMode
): ReadingLevel3 {
  if (mode === 'keep') return current;
  const currEd = current.epistemicDistinctions || {
    facts: [],
    opinions: [],
    hypotheses: [],
    inferences: [],
  };
  const propEd = proposed.epistemicDistinctions;

  return {
    argumentAnalysis: pickStringField(
      current.argumentAnalysis,
      proposed.argumentAnalysis,
      mode
    ),
    simpleExplanations: pickArrayField(
      current.simpleExplanations,
      proposed.simpleExplanations,
      mode
    ),
    epistemicDistinctions: {
      facts: pickArrayField(currEd.facts, propEd.facts, mode),
      opinions: pickArrayField(currEd.opinions, propEd.opinions, mode),
      hypotheses: pickArrayField(currEd.hypotheses, propEd.hypotheses, mode),
      inferences: pickArrayField(currEd.inferences, propEd.inferences, mode),
    },
    noveltyVsPriorKnowledge: pickStringField(
      current.noveltyVsPriorKnowledge,
      proposed.noveltyVsPriorKnowledge,
      mode
    ),
    verificationQuestions: pickArrayField(
      current.verificationQuestions,
      proposed.verificationQuestions,
      mode
    ),
  };
}

function mergeActionPlan(
  current: ActionPlan,
  proposed: Omit<ActionPlan, 'practiceStatus' | 'practiceLogs'>,
  mode: EnrichmentSectionMode
): ActionPlan {
  if (mode === 'keep') return current;
  return {
    corePerspective: pickStringField(
      current.corePerspective,
      proposed.corePerspective,
      mode
    ),
    practicalSignificance: pickStringField(
      current.practicalSignificance,
      proposed.practicalSignificance,
      mode
    ),
    triggerSituation: pickStringField(
      current.triggerSituation,
      proposed.triggerSituation,
      mode
    ),
    concreteAction: pickStringField(
      current.concreteAction,
      proposed.concreteAction,
      mode
    ),
    microVersion: pickStringField(current.microVersion, proposed.microVersion, mode),
    verificationSign: pickStringField(
      current.verificationSign,
      proposed.verificationSign,
      mode
    ),
    reflectionPrompt: pickStringField(
      current.reflectionPrompt,
      proposed.reflectionPrompt,
      mode
    ),
    // STRICTLY PROTECTED: never mutate practiceStatus or practiceLogs
    practiceStatus: current.practiceStatus,
    practiceLogs: current.practiceLogs,
  };
}

function mergeQuotes(
  existing: ProvenanceQuote[],
  proposed: ProvenanceQuote[]
): ProvenanceQuote[] {
  const seen = new Set(existing.map((q) => normalizeComparisonText(q.text)));
  const additions = proposed.filter((q) => {
    const key = normalizeComparisonText(q.text);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...existing, ...additions];
}

function mergeTags(existing: string[], proposed: string[]): string[] {
  const seen = new Set(existing.map((t) => normalizeComparisonText(t)));
  const additions = proposed.filter((t) => {
    const key = normalizeComparisonText(t);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...existing, ...additions];
}

export function applyEnrichmentMerge(
  item: KnowledgeItem,
  proposal: NormalizedEnrichmentResult,
  choices: EnrichmentMergeChoices,
  options: { updateUnderstandingStatus?: boolean } = {}
): KnowledgeItem {
  const nextLevel1 = mergeLevel1(item.level1, proposal.level1, choices.level1);
  const nextLevel2 = mergeLevel2(item.level2, proposal.level2, choices.level2);
  const nextLevel3 = mergeLevel3(item.level3, proposal.level3, choices.level3);
  const nextActionPlan = mergeActionPlan(
    item.actionPlan,
    proposal.actionPlan,
    choices.actionPlan
  );

  // RecallCards: existing cards and their SRS state are NEVER removed or overwritten
  const existingCards = Array.isArray(item.recallCards) ? item.recallCards : [];
  const nextRecallCards =
    choices.recallCards === 'append'
      ? [...existingCards, ...proposal.recallCards]
      : existingCards;

  const existingQuotes = Array.isArray(item.provenanceQuotes)
    ? item.provenanceQuotes
    : [];
  const existingTags = Array.isArray(item.tags) ? item.tags : [];

  const nextQuotes =
    choices.quotesAndTags === 'append'
      ? mergeQuotes(existingQuotes, proposal.provenanceQuotes)
      : existingQuotes;
  const nextTags =
    choices.quotesAndTags === 'append'
      ? mergeTags(existingTags, proposal.tags)
      : existingTags;

  const readingSectionsUpdated =
    choices.level1 !== 'keep' ||
    choices.level2 !== 'keep' ||
    choices.level3 !== 'keep';

  const nextUnderstandingStatus =
    options.updateUnderstandingStatus !== false &&
    item.understandingStatus === 'Chưa xem' &&
    readingSectionsUpdated
      ? 'Đã đọc tóm tắt'
      : item.understandingStatus;

  return {
    ...item,
    // STRICTLY PROTECTED IDENTITY & USER METADATA
    id: item.id,
    dateAdded: item.dateAdded,
    sourceType: item.sourceType,
    sourceUrl: item.sourceUrl,
    title: item.title,
    author: item.author,
    domain: item.domain,
    rawContent: item.rawContent,
    level1: nextLevel1,
    level2: nextLevel2,
    level3: nextLevel3,
    actionPlan: nextActionPlan,
    recallCards: nextRecallCards,
    provenanceQuotes: nextQuotes,
    tags: nextTags,
    understandingStatus: nextUnderstandingStatus,
  };
}

const VALID_DOMAINS: readonly DomainCategory[] = [
  'Tâm lý & Hành vi',
  'Tư duy hệ thống & Trí tuệ',
  'Kinh tế & Ra quyết định',
  'Công nghệ & AI',
  'Sức khỏe & Khoa học',
  'Giao tiếp & Đạo đức',
  'Quản trị & Năng suất',
];

const VALID_PURPOSES: readonly ReadingPurpose[] = [
  'Ứng dụng thực tế',
  'Nghiên cứu sâu',
  'Đổi mới tư duy',
  'Tham khảo nhanh',
];

const VALID_COMPLEXITIES: readonly ComplexityLevel[] = [
  'Cơ bản',
  'Trung bình',
  'Chuyên sâu',
];

const VALID_RELATIONSHIP_TYPES: readonly RelationshipType[] = [
  'Tương đồng',
  'Bổ sung',
  'Mâu thuẫn/Phản biện',
  'Nhân quả',
  'Nguyên lý chung - Ca cụ thể',
  'Mô hình tư duy chung',
  'Điều kiện biên',
];

function isPlainObject(val: unknown): val is Record<string, any> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export interface IngestedAiAssemblyInput {
  titleInput: string;
  authorInput: string;
  urlInput: string;
  sourceType: KnowledgeItem['sourceType'];
  contentInput: string;
  domainInput: DomainCategory;
  purpose: ReadingPurpose;
  complexity: ComplexityLevel;
}

export type IngestedAiAssemblyResult =
  | {
      ok: true;
      item: KnowledgeItem;
      links: KnowledgeLink[];
      skippedInvalidLinksCount: number;
    }
  | {
      ok: false;
      error: string;
    };

export function buildSafePotentialLinks(
  rawPotentialLinks: unknown,
  newItem: Pick<KnowledgeItem, 'id' | 'title'>,
  existingItems: KnowledgeItem[]
): { links: KnowledgeLink[]; skippedCount: number } {
  if (!Array.isArray(rawPotentialLinks) || rawPotentialLinks.length === 0) {
    return { links: [], skippedCount: 0 };
  }

  const existingById = new Map<string, KnowledgeItem>();
  for (const existing of existingItems) {
    if (existing && typeof existing.id === 'string' && existing.id.trim()) {
      existingById.set(existing.id, existing);
    }
  }

  const validLinks: KnowledgeLink[] = [];
  const seenSemanticKeys = new Set<string>();
  let skippedCount = 0;
  const baseStamp = Date.now();

  for (let idx = 0; idx < rawPotentialLinks.length; idx++) {
    const pl = rawPotentialLinks[idx];
    if (!isPlainObject(pl)) {
      skippedCount += 1;
      continue;
    }

    const targetExistingId = asString(pl.targetExistingId);
    const targetItem = targetExistingId
      ? existingById.get(targetExistingId)
      : undefined;

    if (!targetItem || targetItem.id === newItem.id) {
      skippedCount += 1;
      continue;
    }

    const rawRel = asString(pl.relationshipType);
    const relationshipType = VALID_RELATIONSHIP_TYPES.includes(
      rawRel as RelationshipType
    )
      ? (rawRel as RelationshipType)
      : null;

    const conceptA = asString(pl.conceptA);
    const conceptB = asString(pl.conceptB);
    const commonality = asString(pl.commonality);

    if (!relationshipType || !conceptA || !conceptB || !commonality) {
      skippedCount += 1;
      continue;
    }

    const semanticKey = `${newItem.id}::${targetItem.id}::${relationshipType}`;
    if (seenSemanticKeys.has(semanticKey)) {
      skippedCount += 1;
      continue;
    }

    const candidate: KnowledgeLink = {
      id: `link-${baseStamp}-${validLinks.length}-${idx}`,
      sourceId: newItem.id,
      targetId: targetItem.id,
      sourceTitle: newItem.title,
      targetTitle: targetItem.title,
      relationshipType,
      conceptA,
      conceptB,
      commonality,
      whyUseful: asString(pl.whyUseful),
      limitation: asString(pl.limitation),
      newInsightOrQuestion: asString(pl.newInsightOrQuestion),
      isHypothesis: pl.isHypothesis !== false,
    };

    const check = validateKnowledgeLink(candidate, `Liên kết đề xuất ${idx + 1}`);
    if (check.valid === false) {
      skippedCount += 1;
      continue;
    }

    seenSemanticKeys.add(semanticKey);
    validLinks.push(check.link);
  }

  return { links: validLinks, skippedCount };
}

export function normalizeAndValidateIngestedAiResponse(
  rawData: unknown,
  input: IngestedAiAssemblyInput,
  existingItems: KnowledgeItem[]
): IngestedAiAssemblyResult {
  if (!isPlainObject(rawData)) {
    return {
      ok: false,
      error:
        'Phản hồi từ AI không đúng định dạng JSON hợp lệ. Nội dung gốc của bạn vẫn được giữ nguyên; bạn có thể thử lại hoặc chọn "Lưu thủ công, không cần AI".',
    };
  }

  const rawLevel1 = rawData.level1;
  if (
    !isPlainObject(rawLevel1) ||
    !asString(rawLevel1.mainThesis) ||
    !asString(rawLevel1.singleTakeaway)
  ) {
    return {
      ok: false,
      error:
        'Phản hồi AI thiếu dữ liệu phân tích Cấp 1 (mainThesis / singleTakeaway). Nội dung gốc vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.',
    };
  }

  const rawLevel2 = rawData.level2;
  if (
    !isPlainObject(rawLevel2) ||
    !asString(rawLevel2.coreSummary) ||
    !Array.isArray(rawLevel2.keyPoints)
  ) {
    return {
      ok: false,
      error:
        'Phản hồi AI thiếu dữ liệu phân tích Cấp 2 (coreSummary / keyPoints). Nội dung gốc vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.',
    };
  }

  const rawLevel3 = rawData.level3;
  if (!isPlainObject(rawLevel3) || !asString(rawLevel3.argumentAnalysis)) {
    return {
      ok: false,
      error:
        'Phản hồi AI thiếu dữ liệu phân tích Cấp 3 (argumentAnalysis). Nội dung gốc vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.',
    };
  }

  const rawActionPlan = rawData.actionPlan;
  if (
    !isPlainObject(rawActionPlan) ||
    !asString(rawActionPlan.concreteAction) ||
    !asString(rawActionPlan.microVersion)
  ) {
    return {
      ok: false,
      error:
        'Phản hồi AI thiếu kế hoạch hành động (actionPlan). Nội dung gốc vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.',
    };
  }

  const today = new Date().toISOString().split('T')[0];
  const newItemId = `k-${Date.now()}`;
  const resolvedTitle =
    asString(rawData.title) || asString(input.titleInput) || 'Tài liệu mới';
  const resolvedAuthor =
    asString(rawData.author) || asString(input.authorInput) || 'Chưa xác định';

  const resolvedDomain = VALID_DOMAINS.includes(rawData.domain as DomainCategory)
    ? (rawData.domain as DomainCategory)
    : input.domainInput;
  const resolvedPurpose = VALID_PURPOSES.includes(rawData.purpose as ReadingPurpose)
    ? (rawData.purpose as ReadingPurpose)
    : input.purpose;
  const resolvedComplexity = VALID_COMPLEXITIES.includes(
    rawData.complexity as ComplexityLevel
  )
    ? (rawData.complexity as ComplexityLevel)
    : input.complexity;
  const rawReadingTime = rawData.estimatedReadingTimeMinutes;
  const estimatedReadingTimeMinutes =
    typeof rawReadingTime === 'number' &&
    Number.isFinite(rawReadingTime) &&
    rawReadingTime > 0
      ? Math.round(rawReadingTime)
      : 5;

  const baseStub: KnowledgeItem = {
    id: newItemId,
    title: resolvedTitle,
    author: resolvedAuthor,
    sourceUrl: input.urlInput.trim() || undefined,
    sourceType: input.sourceType,
    dateAdded: today,
    domain: resolvedDomain,
    purpose: resolvedPurpose,
    complexity: resolvedComplexity,
    estimatedReadingTimeMinutes,
    rawContent: input.contentInput,
    provenanceQuotes: [],
    level1: {
      mainThesis: '',
      whyItMatters: '',
      shouldReadDeepOrSkip: 'Chỉ đọc khi cần áp dụng',
      recommendationReason: '',
      singleTakeaway: '',
    },
    level2: {
      coreSummary: '',
      keyPoints: [],
      conceptsAndPrinciples: [],
      boundaryConditions: [],
      commonMisconceptions: [],
      whatCanBeSkipped: [],
    },
    level3: {
      argumentAnalysis: '',
      simpleExplanations: [],
      epistemicDistinctions: {
        facts: [],
        opinions: [],
        hypotheses: [],
        inferences: [],
      },
      noveltyVsPriorKnowledge: '',
      verificationQuestions: [],
    },
    actionPlan: {
      corePerspective: '',
      practicalSignificance: '',
      triggerSituation: '',
      concreteAction: '',
      microVersion: '',
      verificationSign: '',
      practiceStatus: 'Chưa thử',
      practiceLogs: [],
      reflectionPrompt: '',
    },
    recallCards: [],
    understandingStatus: 'Đã đọc tóm tắt',
    tags: [],
  };

  const normalized = normalizeAiEnrichmentPayload(rawData, baseStub);

  const readyItem: KnowledgeItem = {
    ...baseStub,
    provenanceQuotes: normalized.provenanceQuotes,
    level1: normalized.level1,
    level2: normalized.level2,
    level3: normalized.level3,
    actionPlan: {
      ...normalized.actionPlan,
      practiceStatus: 'Chưa thử',
      practiceLogs: [],
    },
    recallCards: normalized.recallCards.map((rc) => ({
      ...rc,
      itemId: baseStub.id,
      itemTitle: baseStub.title,
    })),
    tags: normalized.tags,
  };

  const validation = validateKnowledgeItem(readyItem, 'Kết quả phân tích AI');
  if (validation.valid === false) {
    return {
      ok: false,
      error: `${validation.error} Nội dung gốc của bạn vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.`,
    };
  }

  const { links, skippedCount } = buildSafePotentialLinks(
    rawData.potentialLinks,
    validation.item,
    existingItems
  );

  return {
    ok: true,
    item: validation.item,
    links,
    skippedInvalidLinksCount: skippedCount,
  };
}

export const AI_ANALYSIS_CHAR_LIMIT = 30000;

export interface MinimalExistingItemContext {
  id: string;
  title: string;
  domain: DomainCategory;
}

/**
 * Builds the strictly minimal cross-link context sent to /api/analyze-document.
 * Omits rawContent, singleTakeaway/keyConcept, actionPlan, practiceLogs, recallCards, and notes.
 * Prioritizes items in the same domain first and caps at maxItems (15).
 */
export function buildMinimalExistingItemsContext(
  items: KnowledgeItem[],
  preferredDomain?: DomainCategory,
  maxItems = 15
): MinimalExistingItemContext[] {
  if (!Array.isArray(items) || items.length === 0 || maxItems <= 0) {
    return [];
  }

  const ordered = preferredDomain
    ? [
        ...items.filter((i) => i.domain === preferredDomain),
        ...items.filter((i) => i.domain !== preferredDomain),
      ]
    : items;

  const result: MinimalExistingItemContext[] = [];
  const seenIds = new Set<string>();
  for (const item of ordered) {
    if (!item?.id || !item?.title || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    result.push({
      id: item.id,
      title: item.title.slice(0, 200),
      domain: item.domain,
    });
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * Strips credentials, query parameters, and hash fragments from sourceUrl before sending as AI hint.
 */
export function sanitizeSourceUrlForAi(rawUrl?: string): string | undefined {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return undefined;
  }
}
