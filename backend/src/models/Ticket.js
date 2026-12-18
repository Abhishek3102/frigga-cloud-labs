import mongoose from 'mongoose';

const ticketSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000 },
    issue: { type: String, trim: true, maxlength: 5000 },
    department: {
      type: String,
      trim: true,
      lowercase: true,
      default: 'endpoint',
    },
    status: {
      type: String,
      enum: ['pending_analysis', 'open', 'in_progress', 'resolved'],
      default: 'pending_analysis',
    },
    user_id: { type: String, required: true, index: true },
    assignee_email: { type: String, trim: true },
    jira_issue_key: { type: String, trim: true, index: true },
    analysis: {
      category: String,
      priority: String,
      affected_system: String,
      tags: [String],
    },
    similar_tickets: { type: Array, default: [] },
    suggestions: { type: String },
    created_at: {
      type: String,
      default: () => new Date().toISOString(),
    },
  },
  {
    collection: 'tickets',
    versionKey: false,
  }
);

ticketSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    return ret;
  },
});

export const Ticket = mongoose.model('Ticket', ticketSchema);
