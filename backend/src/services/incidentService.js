import crypto from 'node:crypto';
import { Incident } from '../models/Incident.js';
import { Ticket } from '../models/Ticket.js';
import { classifyDepartment } from './aiService.js';
import { createAndAnalyzeTicket } from './ticketWorkflow.js';
import { normalizeDepartment } from '../utils/sla.js';
import { redactSecrets } from '../utils/redact.js';
import { publishIncidentEvent, publishTicketEvent } from './realtime.js';

const first = (...values) => values.find((value) => typeof value === 'string' && value.trim());

function toSeverity(value) {
  const level = String(value || '').toLowerCase();
  if (['critical', 'p1', 'emergency', 'sev1', 'sev-1'].includes(level)) return 'P1';
  if (['high', 'error', 'p2', 'sev2', 'sev-2'].includes(level)) return 'P2';
  if (['medium', 'warning', 'warn', 'p3', 'sev3', 'sev-3'].includes(level)) return 'P3';
  return 'P4';
}

function stableFingerprint(source, service, title) {
  const normalized = `${source}|${service}|${title}`.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function normalizeMonitoringPayload(payload, sourceOverride) {
  const root = payload && typeof payload === 'object' ? payload : {};
  const source = String(sourceOverride || root.source || 'monitoring').toLowerCase();
  if (Array.isArray(root.alerts)) {
    return root.alerts.map((alert, index) => {
      const labels = alert.labels || {};
      const annotations = alert.annotations || {};
      const title = first(annotations.summary, annotations.title, labels.alertname, root.title, 'Monitoring alert');
      const service = first(labels.service, labels.service_name, labels.job, labels.namespace, 'unknown');
      return {
        source: 'grafana',
        eventId: String(alert.fingerprint || `${root.groupKey || root.receiver || 'grafana'}:${index}:${alert.startsAt || root.startsAt || ''}`),
        state: String(alert.status?.state || alert.status || root.status || 'firing').toLowerCase(),
        title,
        service,
        description: first(annotations.description, annotations.message, title),
        severity: toSeverity(labels.severity || annotations.severity),
      };
    });
  }

  if (root.AlarmName || root.NewStateValue) {
    const title = first(root.AlarmName, 'CloudWatch alarm');
    const trigger = root.Trigger || {};
    const service = first(trigger.Namespace, ...(trigger.Dimensions || []).map((item) => item.value), 'aws');
    return [{
      source: 'cloudwatch',
      eventId: String(root.StateChangeTime || root.AlarmArn || title),
      state: String(root.NewStateValue || 'ALARM').toLowerCase(),
      title,
      service,
      description: first(root.NewStateReason, root.NewStateDescription, title),
      severity: toSeverity(root.Severity || root.NewStateValue),
    }];
  }

  const title = first(root.title, root.event_title, root.alert_name, root.monitor_name, 'Monitoring alert');
  const tags = Array.isArray(root.tags) ? root.tags : [];
  const serviceTag = tags.find((tag) => typeof tag === 'string' && tag.startsWith('service:'));
  const service = first(root.service, root.service_name, serviceTag?.slice('service:'.length), root.host, 'unknown');
  const alertType = String(root.alert_type || root.alert_status || root.status || 'alert').toLowerCase();
  return [{
    source: source === 'monitoring' ? 'datadog' : source,
    eventId: String(root.event_id || root.alert_id || root.ALERT_ID || `${root.ALERT_CYCLE_KEY || root.alert_cycle_key || title}:${alertType}:${root.date || ''}`),
    state: ['recovery', 'recovered', 'ok', 'resolved', 'success'].includes(alertType) ? 'resolved' : 'firing',
    title,
    service,
    description: first(root.description, root.text, root.message, title),
    severity: toSeverity(root.priority || root.severity || root.alert_type),
  }];
}

async function appendAlert(incident, alert, action) {
  const entry = {
    event_id: alert.eventId,
    actor_id: `webhook:${alert.source}`,
    action,
    details: redactSecrets(alert.description).slice(0, 2000),
    source: alert.source,
    created_at: new Date(),
  };
  await Incident.updateOne(
    { _id: incident._id, ...(alert.eventId ? { event_ids: { $ne: alert.eventId } } : {}) },
    { ...(alert.eventId ? { $addToSet: { event_ids: alert.eventId } } : {}), $push: { timeline: { $each: [entry], $slice: -200 } }, $set: { updated_at: new Date() }, ...(action === 'alert_correlated' ? { $inc: { alert_count: 1 } } : {}) },
  );
}

async function correlateAlert(alert) {
  const title = redactSecrets(alert.title).slice(0, 200);
  const service = redactSecrets(alert.service).slice(0, 200);
  const description = redactSecrets(alert.description).slice(0, 5000);
  const fingerprint = stableFingerprint(alert.source, service, title);

  if (alert.state === 'resolved' || alert.state === 'ok' || alert.state === 'recovered') {
    const active = await Incident.findOne({ active_fingerprint: fingerprint });
    if (!active) return { incident: null, created: false, recovered: false };
    await Incident.updateOne({ _id: active._id }, {
      $unset: { active_fingerprint: 1 },
      $set: { status: 'resolved', resolved_at: new Date(), updated_at: new Date() },
      $push: { timeline: { event_id: alert.eventId, actor_id: `webhook:${alert.source}`, action: 'alert_recovered', details: description, source: alert.source } },
      $addToSet: { event_ids: alert.eventId },
    });
    const incident = await Incident.findById(active._id);
    publishIncidentEvent(incident, 'resolved');
    return { incident, created: false, recovered: true };
  }

  let incident = await Incident.findOne({ active_fingerprint: fingerprint });
  let created = false;
  if (!incident) {
    try {
      const classification = await classifyDepartment(`${title}\n${description}`);
      incident = await Incident.create({
        fingerprint,
        active_fingerprint: fingerprint,
        title,
        service,
        description,
        department: normalizeDepartment(classification.department),
        severity: alert.severity,
        source: alert.source,
        event_ids: alert.eventId ? [alert.eventId] : [],
        timeline: [{ event_id: alert.eventId, actor_id: `webhook:${alert.source}`, action: 'incident_opened', details: description, source: alert.source }],
      });
      created = true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      incident = await Incident.findOne({ active_fingerprint: fingerprint });
    }
  } else if (alert.eventId && incident.event_ids.includes(alert.eventId)) {
    return { incident, created: false, duplicate: true };
  } else {
    await appendAlert(incident, alert, 'alert_correlated');
    incident = await Incident.findById(incident._id);
  }

  if (created) {
    publishIncidentEvent(incident, 'opened');
    const { ticket } = await createAndAnalyzeTicket({
      userId: `alert:${alert.source}`,
      title,
      description,
      department: incident.department,
      severity: alert.severity,
      source: `monitoring alert (${alert.source})`,
      incidentId: incident._id,
    });
    await Incident.updateOne({ _id: incident._id }, { $addToSet: { ticket_ids: ticket._id }, $set: { updated_at: new Date() } });
    await Ticket.updateOne({ _id: ticket._id }, { $set: { incident_id: incident._id } });
    publishTicketEvent(ticket, 'incident_ticket_created');
    incident = await Incident.findById(incident._id);
    publishIncidentEvent(incident, 'ticket_linked');
  } else {
    publishIncidentEvent(incident, 'alert_correlated');
  }
  return { incident, created, duplicate: false };
}

export async function ingestMonitoringPayload(payload, sourceOverride) {
  const alerts = normalizeMonitoringPayload(payload, sourceOverride);
  const results = [];
  for (const alert of alerts) results.push({ ...alert, ...(await correlateAlert(alert)) });
  return results;
}

export function incidentFingerprint(source, service, title) {
  return stableFingerprint(source, service, title);
}
