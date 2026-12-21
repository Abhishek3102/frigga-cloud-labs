import mongoose from 'mongoose';

const jiraSyncTaskSchema = new mongoose.Schema({
  dedupe_key: { type: String, required: true, unique: true, index: true },
  ticket_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
  issue_key: { type: String, required: true, index: true },
  kind: { type: String, enum: ['status', 'comment'], required: true },
  desired_status: { type: String, enum: ['open', 'in_progress', 'resolved'] },
  comment_body: { type: String, maxlength: 3000 },
  state: { type: String, enum: ['queued', 'running', 'synced', 'failed'], default: 'queued', index: true },
  attempts: { type: Number, default: 0 },
  last_error: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
  synced_at: Date,
}, { collection: 'jira_sync_tasks', versionKey: false });

export const JiraSyncTask = mongoose.model('JiraSyncTask', jiraSyncTaskSchema);
