import mongoose from 'mongoose';

const runbookExecutionSchema = new mongoose.Schema({
  incident_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true, index: true },
  runbook_key: { type: String, required: true },
  title: { type: String, required: true },
  requested_by: { type: String, required: true },
  approved_by: String,
  completed_by: String,
  status: { type: String, enum: ['awaiting_approval', 'approved', 'completed', 'rejected'], default: 'awaiting_approval', index: true },
  notes: { type: String, default: '', maxlength: 3000 },
  timeline: [{ actor_id: String, action: String, details: String, created_at: { type: Date, default: Date.now } }],
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
}, { collection: 'runbook_executions', versionKey: false });

export const RunbookExecution = mongoose.model('RunbookExecution', runbookExecutionSchema);
