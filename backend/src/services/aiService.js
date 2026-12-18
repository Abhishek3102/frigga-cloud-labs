import { GoogleGenAI } from '@google/genai';
import { randomUUID } from 'crypto';
import { env } from '../config/env.js';
import { getQdrant } from '../config/qdrant.js';
import { Ticket } from '../models/Ticket.js';

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

export async function getEmbedding(text) {
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: text,
  });
  return result.embeddings[0].values;
}

export async function classifyDepartment(description) {
  const allowed = ['network', 'identity', 'endpoint', 'business apps'];
  try {
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: `Classify the IT issue into one of these departments: 'network', 'identity', 'endpoint', 'business apps'. Output only the department name.\n\nIssue: ${description}`,
    });
    const dept = (response.text || '').trim().toLowerCase();
    return allowed.includes(dept) ? dept : 'endpoint';
  } catch (error) {
    console.error('Department classification error:', error.message);
    return 'endpoint';
  }
}

export async function runTicketAnalysisPipeline(ticketId, description) {
  try {
    const prompt = `Analyze the following support ticket and extract structured JSON with fields: category (string: bug, feature_request, access_issue, question), priority (string: low, medium, high, critical), affected_system (string), tags (array of strings), and suggestions (string: brief troubleshooting steps).\n\nTicket Description:\n${description}`;

    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const parsed = JSON.parse(response.text || '{}');
    const analysis = {
      category: parsed.category || 'question',
      priority: parsed.priority || 'medium',
      affected_system: parsed.affected_system || 'general',
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    };
    const suggestions = parsed.suggestions || '';

    let similarTickets = [];
    const qdrant = getQdrant();
    if (qdrant) {
      try {
        const textToEmbed = `${description} [Tags: ${analysis.tags.join(', ')}]`;
        const vector = await getEmbedding(textToEmbed);
        const pointId = randomUUID();

        await qdrant.upsert('ticket_embeddings', {
          points: [
            {
              id: pointId,
              vector,
              payload: {
                ticket_id: ticketId,
                description,
                category: analysis.category,
                priority: analysis.priority,
              },
            },
          ],
        });

        const searchResult = await qdrant.search('ticket_embeddings', {
          vector,
          limit: 3,
          score_threshold: 0.88,
        });

        similarTickets = searchResult
          .filter((hit) => hit.payload?.ticket_id !== ticketId)
          .map((hit) => hit.payload);
      } catch (qErr) {
        console.error('Qdrant ticket embedding warning:', qErr.message);
      }
    }

    await Ticket.findByIdAndUpdate(ticketId, {
      $set: {
        analysis,
        similar_tickets: similarTickets,
        suggestions,
        status: 'open',
      },
    });
  } catch (error) {
    console.error(`Ticket analysis pipeline failed for ${ticketId}:`, error.message);
  }
}
