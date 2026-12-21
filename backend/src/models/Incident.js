import mongoose from 'mongoose';

const incidentTimelineSchema = new mongoose.Schema({
  event_id: String,
  actor_id: { type: String, default: 'system' },
  action: { type: String, required: true },
  details: { type: String, maxlength: 2000 },
  source: String,
  created_at: { type: Date, default: Date.now },
}, { _id: false });

const incidentSchema = new mongoose.Schema({
  fingerprint: { type: String, required: true, index: true },
  active_fingerprint: { type: String, unique: true, sparse: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  service: { type: String, default: 'unknown', trim: true, maxlength: 200 },
  description: { type: String, default: '', maxlength: 5000 },
  department: { type: String, enum: ['network', 'identity', 'endpoint', 'business_apps'], default: 'endpoint', index: true },
  severity: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], default: 'P2', index: true },
  status: { type: String, enum: ['open', 'investigating', 'resolved'], default: 'open', index: true },
  source: { type: String, default: 'monitoring' },
  owner_id: String,
  ticket_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' }],
  event_ids: { type: [String], default: [] },
  alert_count: { type: Number, default: 1 },
  affected_users_count: { type: Number, default: 1 },
  timeline: { type: [incidentTimelineSchema], default: [] },
  last_investigation: { type: mongoose.Schema.Types.Mixed },
  investigation_history: { type: [mongoose.Schema.Types.Mixed], default: [] },
  created_at: { type: Date, default: Date.now, index: true },
  updated_at: { type: Date, default: Date.now },
  resolved_at: Date,
}, { collection: 'incidents', versionKey: false });

export const Incident = mongoose.model('Incident', incidentSchema);
