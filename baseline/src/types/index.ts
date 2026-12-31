export type DomainCategory =
  | 'Tâm lý & Hành vi'
  | 'Tư duy hệ thống & Trí tuệ'
  | 'Kinh tế & Ra quyết định'
  | 'Công nghệ & AI'
  | 'Sức khỏe & Khoa học'
  | 'Giao tiếp & Đạo đức'
  | 'Quản trị & Năng suất';

export type ReadingPurpose =
  | 'Ứng dụng thực tế'
  | 'Nghiên cứu sâu'
  | 'Đổi mới tư duy'
  | 'Tham khảo nhanh';

export type ComplexityLevel = 'Cơ bản' | 'Trung bình' | 'Chuyên sâu';

export type UnderstandingStatus =
  | 'Chưa xem'
  | 'Đã đọc tóm tắt'
  | 'Đã hiểu sơ bộ'
  | 'Đã tự giải thích được'
  | 'Đã ôn lại'
  | 'Đã áp dụng thực tế'
  | 'Cần kiểm chứng thêm';

export type PracticeStatus =
  | 'Chưa thử'
  | 'Đã lên kế hoạch'
  | 'Đã thử một lần'
  | 'Đang hình thành thói quen'
  | 'Đã duy trì tương đối ổn định'
  | 'Cần điều chỉnh';

export type RelationshipType =
  | 'Tương đồng'
  | 'Bổ sung'
  | 'Mâu thuẫn/Phản biện'
  | 'Nhân quả'
  | 'Nguyên lý chung - Ca cụ thể'
  | 'Mô hình tư duy chung'
  | 'Điều kiện biên';

export interface ProvenanceQuote {
  text: string;
  location?: string;
  context?: string;
}

export interface ReadingLevel1 {
  mainThesis: string;
  whyItMatters: string;
  shouldReadDeepOrSkip: 'Đáng đọc sâu' | 'Nên lướt qua' | 'Chỉ đọc khi cần áp dụng' | 'Có thể bỏ qua';
  recommendationReason: string;
  singleTakeaway: string;
}

export interface KeyPoint {
  title: string;
  explanation: string;
  reasoning: string;
}

export interface ConceptItem {
  term: string;
  definition: string;
  example: string;
}

export interface ReadingLevel2 {
  coreSummary: string;
  keyPoints: KeyPoint[];
  conceptsAndPrinciples: ConceptItem[];
  boundaryConditions: string[]; // Điều kiện đúng & khi nào không còn đúng
  commonMisconceptions: string[]; // Những hiểu lầm dễ mắc
  whatCanBeSkipped: string[]; // Chi tiết phụ có thể bỏ qua ở lần đọc đầu
}

export interface FeynmanExplanation {
  concept: string;
  plainLanguage: string;
  analogy: string;
}

export interface EpistemicDistinctions {
  facts: string[];
  opinions: string[];
  hypotheses: string[];
  inferences: string[];
}

export interface ReadingLevel3 {
  argumentAnalysis: string;
  simpleExplanations: FeynmanExplanation[];
  epistemicDistinctions: EpistemicDistinctions;
  noveltyVsPriorKnowledge: string;
  verificationQuestions: string[];
}

export interface PracticeLog {
  id: string;
  date: string;
  note: string;
  successLevel: 'Tốt' | 'Cần cải thiện' | 'Khó khăn';
}

export interface ActionPlan {
  corePerspective: string;
  practicalSignificance: string;
  triggerSituation: string; // Tình huống kích hoạt cụ thể
  concreteAction: string; // Hành động quan sát được
  microVersion: string; // Phiên bản 1-5 phút
  verificationSign: string; // Dấu hiệu thực hiện
  practiceStatus: PracticeStatus;
  practiceLogs: PracticeLog[];
  reflectionPrompt: string;
}

export interface RecallCard {
  id: string;
  itemId: string;
  itemTitle: string;
  type: 'main_idea' | 'principle' | 'scenario' | 'critical' | 'comparison';
  question: string;
  guidanceHint: string;
  expectedAnswer: string;
  lastReviewed?: string;
  nextReviewDue: string; // YYYY-MM-DD
  repetitionStage: number; // 0..5
  easeFactor: number;
  consecutiveSuccess: number;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  author: string;
  sourceUrl?: string;
  sourceType: 'url' | 'text' | 'file' | 'note' | 'video';
  dateAdded: string; // YYYY-MM-DD
  domain: DomainCategory;
  purpose: ReadingPurpose;
  complexity: ComplexityLevel;
  estimatedReadingTimeMinutes: number;
  rawContent?: string;
  provenanceQuotes: ProvenanceQuote[];
  level1: ReadingLevel1;
  level2: ReadingLevel2;
  level3: ReadingLevel3;
  actionPlan: ActionPlan;
  recallCards: RecallCard[];
  understandingStatus: UnderstandingStatus;
  tags: string[];
  isReferenceOnly?: boolean;
}

export interface KnowledgeLink {
  id: string;
  sourceId: string;
  targetId: string;
  sourceTitle: string;
  targetTitle: string;
  relationshipType: RelationshipType;
  conceptA: string;
  conceptB: string;
  commonality: string;
  whyUseful: string;
  limitation: string;
  newInsightOrQuestion: string;
  isHypothesis: boolean;
}

export interface DailyReflectionPrompt {
  id: string;
  date: string;
  completedActionId?: string;
  note?: string;
}
