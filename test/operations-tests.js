import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMonitoringPayload, incidentFingerprint } from '../backend/src/services/incidentService.js';
import { getRunbook, getRunbooks } from '../backend/src/services/runbooks.js';

test('Grafana alerts normalize and retain provider fingerprint and recovery state', () => {
  const alerts = normalizeMonitoringPayload({ alerts: [
    { fingerprint: 'abc-1', status: { state: 'firing' }, labels: { alertname: 'API latency', service: 'gateway', severity: 'critical' }, annotations: { description: 'P95 is high' } },
    { fingerprint: 'abc-1', status: { state: 'resolved' }, labels: { alertname: 'API latency', service: 'gateway' } },
  ] }, 'grafana');
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].eventId, 'abc-1');
  assert.equal(alerts[0].severity, 'P1');
  assert.equal(alerts[1].state, 'resolved');
});

test('Datadog style events map services, severities, and recovery status', () => {
  const [alert] = normalizeMonitoringPayload({ title: 'Queue stalled', service: 'worker', priority: 'P2', alert_type: 'recovery', event_id: 'evt-4' });
  assert.equal(alert.source, 'datadog');
  assert.equal(alert.service, 'worker');
  assert.equal(alert.severity, 'P2');
  assert.equal(alert.state, 'resolved');
  assert.equal(alert.eventId, 'evt-4');
});

test('incident fingerprints are stable regardless of input letter case', () => {
  assert.equal(incidentFingerprint('datadog', 'Gateway', 'Queue High'), incidentFingerprint('DATADOG', 'gateway', 'queue high'));
});

test('department runbooks include tailored manual checks and only known runbooks resolve', () => {
  const books = getRunbooks('network');
  const manual = getRunbook('network', 'manual-triage');
  assert.equal(books.length, 2);
  assert.ok(manual.steps.some((step) => step.includes('DNS')));
  assert.equal(getRunbook('network', 'shell-command'), null);
  assert.equal(getRunbook('unknown', 'evidence-review').mode, 'automated-safe');
});
