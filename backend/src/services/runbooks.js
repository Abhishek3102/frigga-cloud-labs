const common = [
  { key: 'evidence-review', title: 'AI evidence review', mode: 'automated-safe', steps: ['Collect this incident timeline and linked ticket evidence.', 'Produce a sourced investigation summary and next checks.', 'Leave infrastructure changes to an authorized engineer.'] },
  { key: 'manual-triage', title: 'Guided engineer triage', mode: 'manual', steps: ['Confirm the reported impact and affected users.', 'Run the department checks below in approved tools.', 'Record observations and the resolution in the ticket.'] },
];

const departmentSteps = {
  network: ['Check service reachability and DNS from an approved workstation.', 'Inspect VPN, gateway, and network health dashboards.', 'Compare affected and unaffected network paths.'],
  identity: ['Confirm account state and the exact authentication error.', 'Review identity-provider audit events with approved access.', 'Check group membership and recent access changes.'],
  endpoint: ['Confirm device name, operating system, and recent changes.', 'Check endpoint health and security agent status.', 'Collect relevant logs using approved endpoint tooling.'],
  business_apps: ['Confirm application, workspace, and affected user scope.', 'Check license and role assignment in the application.', 'Review application status and recent configuration changes.'],
};

export function getRunbooks(department) {
  return common.map((runbook) => ({ ...runbook, steps: runbook.key === 'manual-triage' ? [...runbook.steps, ...(departmentSteps[department] || [])] : runbook.steps }));
}

export function getRunbook(department, key) {
  return getRunbooks(department).find((runbook) => runbook.key === key) || null;
}
