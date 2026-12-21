import { Ticket } from '../models/Ticket.js';
import { classifyDepartment, runTicketAnalysisPipeline } from './aiService.js';
import { redactSecrets } from '../utils/redact.js';

/** Create a ticket consistently, then run the same analysis path for every source. */
export async function createAndAnalyzeTicket({ userId, title, description, department, source = 'ticket' }) {
  const safeTitle = redactSecrets(String(title || description || 'Support request').trim()).slice(0, 200);
  const safeDescription = redactSecrets(String(description || '').trim()).slice(0, 5000);
  const classification = department
    ? { department, confidence: 1, needs_triage: false }
    : await classifyDepartment(safeDescription);

  const ticket = await Ticket.create({
    title: safeTitle,
    description: safeDescription,
    embedding: `${safeTitle}\n${safeDescription}`,
    department: classification.department,
    classification_confidence: classification.confidence,
    needs_triage: classification.needs_triage,
    status: 'pending_analysis',
    user_id: userId,
    created_at: new Date().toISOString(),
    history: [{ actor_id: userId, action: 'created', details: `Created from ${source}; routed to ${classification.department}` }],
  });

  const ticketId = ticket._id.toString();
  setImmediate(() => {
    runTicketAnalysisPipeline(ticketId, safeDescription);
  });
  return { ticket, classification };
}
