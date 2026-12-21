import mongoose from 'mongoose';

const chatQuotaSchema = new mongoose.Schema({
  _id: { type: String },
  user_id: { type: String, required: true },
  day_key: { type: String, required: true },
  count: { type: Number, default: 0, min: 0, max: 4 },
  last_query_at: { type: Date },
}, {
  collection: 'chat_quotas',
  versionKey: false,
});

chatQuotaSchema.index({ user_id: 1, day_key: 1 }, { unique: true });

export const ChatQuota = mongoose.model('ChatQuota', chatQuotaSchema);
