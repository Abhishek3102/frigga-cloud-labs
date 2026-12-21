import mongoose from 'mongoose';
import { DEPARTMENT_SLUGS } from '../utils/sla.js';

const commentSchema = new mongoose.Schema(
  {
    author_id: { type: String, required: true },
    author_role: { type: String, enum: ['user', 'engineer', 'admin', 'system'], default: 'user' },
    body: { type: String, required: true, maxlength: 3000 },
    created_at: { type: String, default: () => new Date().toISOString() },
  },
  { _id: true }
);

const historySchema = new mongoose.Schema(
  {
    actor_id: { type: String, required: true },
    action: { type: String, required: true },
    details: { type: String },
    timestamp: { type: String, default: () => new Date().toISOString() },
  },
  { _id: false }
);

const ticketSchema = new mongoose.Schema(
  {
    record_type: { type: String, enum: ['ticket', 'knowledge'], default: 'ticket', index: true },
    seed_tag: { type: String, trim: true, unique: true, sparse: true },
    title: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000 },
    issue: { type: String, trim: true, maxlength: 5000 },
    // Atlas Vector Search autoEmbed indexes this text field; no external vector store is used.
    embedding: { type: String, trim: true, maxlength: 12000, index: false },
    knowledge_content: { type: String, trim: true, maxlength: 12000 },
    department: {
      type: String,
      enum: DEPARTMENT_SLUGS,
      default: 'endpoint',
      index: true,
    },
    classification_confidence: { type: Number, min: 0, max: 1, default: 1 },
    needs_triage: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: ['pending_analysis', 'analysis_failed', 'open', 'in_progress', 'resolved', 'closed'],
      default: 'pending_analysis',
      index: true,
    },
    severity: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], default: 'P3', index: true },
    severity_reason: { type: String, default: '' },
    sla_due_at: { type: String },
    sla_breached: { type: Boolean, default: false, index: true },
    user_id: { type: String, required: true, index: true },
    assignee_id: { type: String, trim: true },
    assignee_email: { type: String, trim: true },
    jira_issue_key: { type: String, trim: true, index: true },
    jira_sync: { type: String, enum: ['none', 'pending', 'synced', 'failed'], default: 'none' },
    analysis_retries: { type: Number, default: 0 },
    parent_ticket_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket', default: null },
    incident_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', index: true },
    affected_users_count: { type: Number, default: 1 },
    resolution_note: { type: String, default: '' },
    analysis: {
      category: String,
      priority: String,
      affected_system: String,
      tags: [String],
    },
    similar_tickets: { type: Array, default: [] },
    suggestions: { type: String },
    comments: { type: [commentSchema], default: [] },
    history: { type: [historySchema], default: [] },
    created_at: { type: String, default: () => new Date().toISOString() },
    first_responded_at: { type: String },
    resolved_at: { type: String },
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
