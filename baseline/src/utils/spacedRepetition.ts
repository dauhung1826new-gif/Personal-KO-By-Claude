import { RecallCard } from '../types/index.ts';

export type RecallRating = 'forgot' | 'hard' | 'good' | 'mastered';

export function calculateNextReview(card: RecallCard, rating: RecallRating): {
  nextReviewDue: string;
  repetitionStage: number;
  easeFactor: number;
  consecutiveSuccess: number;
} {
  let { repetitionStage = 0, easeFactor = 2.5, consecutiveSuccess = 0 } = card;
  const now = new Date();

  let daysToAdd = 1;

  switch (rating) {
    case 'forgot':
      repetitionStage = 0;
      consecutiveSuccess = 0;
      easeFactor = Math.max(1.3, easeFactor - 0.2);
      daysToAdd = 1; // review tomorrow
      break;

    case 'hard':
      repetitionStage = Math.max(0, repetitionStage);
      consecutiveSuccess += 1;
      easeFactor = Math.max(1.3, easeFactor - 0.15);
      daysToAdd = Math.max(2, Math.round(repetitionStage * 1.5) + 1);
      break;

    case 'good':
      repetitionStage += 1;
      consecutiveSuccess += 1;
      daysToAdd = repetitionStage === 1 ? 3 : repetitionStage === 2 ? 7 : Math.round(repetitionStage * easeFactor * 3);
      break;

    case 'mastered':
      repetitionStage += 2;
      consecutiveSuccess += 2;
      easeFactor = Math.min(3.0, easeFactor + 0.15);
      daysToAdd = repetitionStage <= 2 ? 10 : Math.round(repetitionStage * easeFactor * 4);
      break;
  }

  const dueDate = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
  const nextReviewDue = dueDate.toISOString().split('T')[0];

  return {
    nextReviewDue,
    repetitionStage,
    easeFactor: Number(easeFactor.toFixed(2)),
    consecutiveSuccess,
  };
}

export function isCardDueToday(card: RecallCard): boolean {
  if (!card.nextReviewDue) return true;
  const today = new Date().toISOString().split('T')[0];
  return card.nextReviewDue <= today;
}
