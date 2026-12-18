export const DEPARTMENT_SLUGS = ['network', 'identity', 'endpoint', 'business_apps'];

export const DEPARTMENT_LABELS = {
  network: 'Network',
  identity: 'Identity',
  endpoint: 'Endpoint',
  business_apps: 'Business Apps',
};

export const SLA_TARGETS_MINUTES = {
  P1: { response: 15, resolution: 240 },    // 15m response, 4h resolution
  P2: { response: 60, resolution: 480 },    // 1h response, 8h resolution
  P3: { response: 240, resolution: 1440 },  // 4h response, 24h resolution
  P4: { response: 480, resolution: 4320 },  // 8h response, 72h resolution
};

export function normalizeDepartment(dept) {
  if (!dept || typeof dept !== 'string') return 'endpoint';
  const slug = dept.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return DEPARTMENT_SLUGS.includes(slug) ? slug : 'endpoint';
}

export function calculateSlaDueAt(severity = 'P3', createdAt = new Date()) {
  const target = SLA_TARGETS_MINUTES[severity] || SLA_TARGETS_MINUTES.P3;
  const base = createdAt instanceof Date ? createdAt : new Date(createdAt);
  return new Date(base.getTime() + target.resolution * 60 * 1000).toISOString();
}

export function isSlaBreached(slaDueAt, status) {
  if (!slaDueAt || status === 'resolved' || status === 'closed') return false;
  return Date.now() > new Date(slaDueAt).getTime();
}
