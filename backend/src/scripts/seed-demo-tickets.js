import axios from 'axios';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';

const demoAccounts = [
  { email: 'admin@friggacloudlabs.com', role: 'admin' },
  { email: 'identity1@friggacloudlabs.com', role: 'worker', department: 'identity' },
  { email: 'identity2@friggacloudlabs.com', role: 'worker', department: 'identity' },
  { email: 'network1@friggacloudlabs.com', role: 'worker', department: 'network' },
  { email: 'network2@friggacloudlabs.com', role: 'worker', department: 'network' },
  { email: 'endpoint1@friggacloudlabs.com', role: 'worker', department: 'endpoint' },
  { email: 'endpoint2@friggacloudlabs.com', role: 'worker', department: 'endpoint' },
  { email: 'business_apps1@friggacloudlabs.com', role: 'worker', department: 'business_apps' },
  { email: 'business_apps2@friggacloudlabs.com', role: 'worker', department: 'business_apps' },
];

const issueTemplates = {
  network: [
    ['VPN disconnects during video calls', 'The corporate VPN disconnects every few minutes during video calls. The desktop client reports a tunnel timeout, while general internet access remains available.'],
    ['Intermittent DNS resolution in the staging network', 'Several staging services intermittently fail to resolve through the internal DNS servers. Restarting the resolver helps temporarily, but the failures return under load.'],
  ],
  identity: [
    ['MFA enrollment loop after phone replacement', 'A team member replaced their phone and is now sent back to the MFA enrollment prompt after every successful verification attempt.'],
    ['SSO access missing for the analytics workspace', 'A newly transferred employee can authenticate through SSO but receives an access denied page when opening the analytics workspace.'],
  ],
  endpoint: [
    ['Laptop disk encryption reports recovery required', 'The endpoint reports that disk encryption needs recovery after a firmware update. The device is online but cannot complete its compliance check.'],
    ['Managed laptop update is stuck on restart', 'A managed laptop has remained on the restart screen after the latest operating system update. The device management console shows the update as pending.'],
  ],
  business_apps: [
    ['CRM workspace license is not assigned', 'A project team member can sign in to the CRM but receives a license required message when opening the shared workspace.'],
    ['Jira project permission blocks issue creation', 'A contributor can browse the project board but cannot create issues. The project role appears correct in the directory.'],
  ],
};

const jiraBase = env.JIRA_DOMAIN.replace(/\/+$/, '');
const jiraAuth = Buffer.from(`${env.JIRA_USER_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
const jiraHeaders = { Authorization: `Basic ${jiraAuth}`, Accept: 'application/json', 'Content-Type': 'application/json' };

async function findClerkUser(email) {
  const response = await axios.get('https://api.clerk.com/v1/users', {
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
    params: { query: email, limit: 100 },
    timeout: 10000,
  });
  return (response.data || []).find((user) => user.email_addresses?.some(
    (address) => address.email_address.toLowerCase() === email.toLowerCase()
  ));
}

async function findJiraIssue(tag) {
  const response = await axios.get(`${jiraBase}/rest/api/3/search/jql`, {
    headers: jiraHeaders,
    params: { jql: `project = ${env.JIRA_PROJECT_KEY} AND labels = "${tag}"`, maxResults: 1, fields: 'key,status' },
    timeout: 15000,
  });
  return response.data?.issues?.[0] || null;
}

async function moveJiraIssue(issueKey, target) {
  const current = await axios.get(`${jiraBase}/rest/api/3/issue/${issueKey}`, {
    headers: jiraHeaders, params: { fields: 'status' }, timeout: 15000,
  });
  const currentCategory = current.data?.fields?.status?.statusCategory?.key;
  if (target === 'in_progress' && currentCategory === 'indeterminate') return 'in_progress';
  if (target === 'open' && currentCategory === 'new') return 'open';

  const transitions = await axios.get(`${jiraBase}/rest/api/3/issue/${issueKey}/transitions`, {
    headers: jiraHeaders, timeout: 15000,
  });
  const transition = (transitions.data?.transitions || []).find((item) => {
    const category = item.to?.statusCategory?.key;
    return target === 'in_progress'
      ? category === 'indeterminate' || /progress|start|work/i.test(item.to?.name || item.name || '')
      : category === 'new' || /to do|open|reopen/i.test(item.to?.name || item.name || '');
  });
  if (!transition) return currentCategory === 'indeterminate' ? 'in_progress' : 'open';

  await axios.post(`${jiraBase}/rest/api/3/issue/${issueKey}/transitions`, {
    transition: { id: transition.id },
  }, { headers: jiraHeaders, timeout: 15000 });
  return target;
}

async function createOrFindJiraIssue({ tag, summary, description, department, assigneeEmail, targetStatus }) {
  const existing = await findJiraIssue(tag);
  if (existing) {
    const status = targetStatus === 'in_progress'
      ? await moveJiraIssue(existing.key, targetStatus)
      : existing.fields?.status?.statusCategory?.key === 'indeterminate' ? 'in_progress' : 'open';
    return { key: existing.key, status };
  }

  const response = await axios.post(`${jiraBase}/rest/api/3/issue`, {
    fields: {
      project: { key: env.JIRA_PROJECT_KEY },
      summary,
      description: {
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: `${description}\n\nFrigga department: ${department}\nDemo owner: ${assigneeEmail || 'Admin workspace'}` }] }],
      },
      issuetype: { name: 'Task' },
      labels: ['frigga_demo', tag],
    },
  }, { headers: jiraHeaders, timeout: 20000 });
  const key = response.data?.key;
  if (!key) throw new Error(`Jira did not return an issue key for ${tag}`);

  const status = targetStatus === 'in_progress'
    ? await moveJiraIssue(key, targetStatus)
    : 'open';
  return { key, status };
}

async function seedAccountTickets(account, clerkUser) {
  const owner = account.email.split('@')[0];
  const department = account.department || 'network';
  const templates = issueTemplates[department];

  for (let index = 0; index < 2; index += 1) {
    const tag = `frigga_demo_${owner.replace(/[^a-z0-9]+/gi, '_')}_${index + 1}`.toLowerCase();
    const [baseTitle, description] = templates[index];
    let ticket = await Ticket.findOne({ seed_tag: tag });
    if (ticket?.jira_issue_key) {
      console.log(`exists: ${ticket.jira_issue_key} (${account.email})`);
      continue;
    }

    const targetStatus = account.role === 'worker' && index === 1 ? 'in_progress' : 'open';
    const jira = await createOrFindJiraIssue({
      tag,
      summary: `${baseTitle} — ${owner}`,
      description,
      department,
      assigneeEmail: account.role === 'worker' ? account.email : null,
      targetStatus,
    });

    const now = new Date().toISOString();
    const ticketFields = {
      seed_tag: tag,
      title: baseTitle,
      description,
      embedding: `${baseTitle}\n${description}`,
      department,
      severity: index === 0 ? 'P2' : 'P3',
      status: jira.status,
      user_id: clerkUser.id,
      ...(account.role === 'worker' ? { assignee_id: clerkUser.id, assignee_email: account.email } : {}),
      jira_issue_key: jira.key,
      jira_sync: 'synced',
      created_at: now,
      history: [
        { actor_id: clerkUser.id, action: 'created', details: `Seeded demo ticket in ${department}` },
        ...(jira.status === 'in_progress' ? [{ actor_id: clerkUser.id, action: 'accepted', details: 'Seeded as an active worker issue' }] : []),
      ],
    };
    if (ticket) {
      Object.assign(ticket, ticketFields);
      await ticket.save();
    } else {
      ticket = await Ticket.create(ticketFields);
    }
    console.log(`created: ${jira.key} (${account.email})`);
  }
}

async function main() {
  for (const key of ['CLERK_SECRET_KEY', 'JIRA_DOMAIN', 'JIRA_USER_EMAIL', 'JIRA_API_TOKEN', 'JIRA_PROJECT_KEY']) {
    if (!env[key]) throw new Error(`${key} is required to seed demo tickets and Jira issues.`);
  }
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME });
  await axios.get(`${jiraBase}/rest/api/3/project/${env.JIRA_PROJECT_KEY}`, { headers: jiraHeaders, timeout: 15000 });

  const accounts = [];
  for (const account of demoAccounts) {
    const clerkUser = await findClerkUser(account.email);
    if (!clerkUser) throw new Error(`Seeded Clerk user was not found: ${account.email}`);
    accounts.push({ account, clerkUser });
  }

  for (const { account, clerkUser } of accounts) await seedAccountTickets(account, clerkUser);
  console.log(`Finished demo issue seeding for ${accounts.length} Clerk accounts.`);
}

main()
  .catch((error) => {
    const status = error?.response?.status;
    const message = error?.response?.data?.errorMessages?.[0]
      || error?.response?.data?.errors?.[0]?.message
      || error?.message
      || 'Unknown demo issue seeding error';
    console.error(`Demo issue seeding failed${status ? ` (${status})` : ''}: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });
