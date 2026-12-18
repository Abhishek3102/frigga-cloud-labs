import mongoose from 'mongoose';

const chatFeedbackSchema = new mongoose.Schema(
  {
    user_id: { type: String, required: true, index: true },
    message: { type: String, required: true },
    rating: { type: String, enum: ['up', 'down'], required: true },
    resolved_by_ai: { type: Boolean, default: true },
    escalated: { type: Boolean, default: false },
    sources: { type: Array, default: [] },
    created_at: { type: String, default: () => new Date().toISOString() },
  },
  {
    collection: 'chat_feedback',
    versionKey: false,
  }
);

export const ChatFeedback = mongoose.model('ChatFeedback', chatFeedbackSchema);
