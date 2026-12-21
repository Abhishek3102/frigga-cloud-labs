import axios from 'axios';
import { env } from '../config/env.js';

function jiraConfig() {
  if (!env.JIRA_DOMAIN || !env.JIRA_USER_EMAIL || !env.JIRA_API_TOKEN) return null;
  const baseUrl = env.JIRA_DOMAIN.replace(/\/+$/, '');
  const auth = Buffer.from(`${env.JIRA_USER_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
  return {
    baseUrl,
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json', 'Content-Type': 'application/json' },
  };
}

export async function syncTicketStatusToJira(issueKey, status) {
  if (!issueKey) return { synced: false, skipped: true };
  const config = jiraConfig();
  if (!config) throw new Error('Jira credentials are not configured');
  const url = `${config.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`;
  const [{ data: issue }, { data: transitions }] = await Promise.all([
    axios.get(url, { headers: config.headers, params: { fields: 'status' }, timeout: 10000 }),
    axios.get(`${url}/transitions`, { headers: config.headers, timeout: 10000 }),
  ]);

  const current = String(issue?.fields?.status?.name || '').toLowerCase();
  const done = ['resolved', 'closed', 'done'];
  if ((status === 'resolved' && done.includes(current)) || (status === 'in_progress' && current === 'in progress') || (status === 'open' && ['open', 'to do', 'backlog'].includes(current))) {
    return { synced: true, unchanged: true };
  }

  const accepted = status === 'resolved'
    ? done
    : status === 'in_progress'
      ? ['in progress']
      : ['open', 'to do', 'backlog'];
  const transition = (transitions?.transitions || []).find((item) => accepted.includes(String(item.name || '').toLowerCase()) || accepted.includes(String(item.to?.name || '').toLowerCase()));
  if (!transition) throw new Error(`Jira has no available transition to ${status}`);
  await axios.post(`${url}/transitions`, { transition: { id: transition.id } }, { headers: config.headers, timeout: 10000 });
  return { synced: true };
}

export async function addJiraComment(issueKey, text, operationId) {
  if (!issueKey) return { synced: false, skipped: true };
  const config = jiraConfig();
  if (!config) throw new Error('Jira credentials are not configured');
  const marker = operationId ? ` [Frigga sync ${operationId}]` : '';
  const finalText = `${text}${marker}`;
  if (operationId) {
    const { data } = await axios.get(`${config.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`, {
      headers: config.headers,
      params: { maxResults: 100 },
      timeout: 10000,
    });
    const alreadyExists = (data?.comments || []).some((comment) => JSON.stringify(comment.body || {}).includes(marker));
    if (alreadyExists) return { synced: true, unchanged: true };
  }
  await axios.post(
    `${config.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
    { body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: finalText }] }] } },
    { headers: config.headers, timeout: 10000 },
  );
  return { synced: true };
}
