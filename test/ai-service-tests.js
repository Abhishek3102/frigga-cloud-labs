/**
 * AI Service Tests
 * Tests the AI functionality including embedding, classification, and ticket analysis pipeline
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GoogleGenAI } from '@google/genai';
import { getEmbedding, classifyDepartment, runTicketAnalysisPipeline } from '../backend/src/services/aiService.js';

// Mock dependencies
vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(),
  models: {
    embedContent: vi.fn(),
    generateContent: vi.fn(),
  },
  models: {
    generateContent: vi.fn(),
    embedContent: vi.fn(),
  },
});

import { getQdrant } from '../backend/src/config/qdrant.js';
import { getRedis } from '../backend/src/config/redis.js';

describe('AI Services', () => {
  let mockAi;
  let mockQdrant;
  let mockRedis;
  let mockGenerateContent;
  let mockEmbedContent;

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Mock Google GenAI
    mockAi = {
      models: {
        generateContentStream: vi.fn(),
        generateContent: vi.fn(),
        embedContent: vi.fn(),
      },
    };
    GoogleGenAI.mockImplementation(() => mockAi);

    // Mock Qdrant
    mockQdrant = {
      search: vi.fn(),
      getCollections: vi.fn(),
      createCollection: vi.fn(),
      upsert: vi.fn(),
    };
    getQdrant.mockReturnValue(mockQdrant);

    // Mock Redis
    mockRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(undefined),
    };
    getRedis.mockReturnValue(mockRedis);

    // Mock generateContent and embedContent functions
    mockGenerateContent = vi.fn();
    mockEmbedContent = vi.fn();
  });

  describe('getEmbedding', () => {
    it('should call Google GenAI to get embedding', async () => {
      const text = 'test text';
      mockEmbedContent.mockResolvedValue([0.1, 0.2, 0.3]);
      
      const result = await getEmbedding(text);
      
      expect(mockEmbedContent).toHaveBeenCalledWith('test text');
      expect(mockAi.models.embedContent).toHaveBeenCalledWith({
        model: 'gemini-embedding-2',
        contents: text,
      });
      expect(result).toEqual([0.1, 0.2, 0.3]);
    });
  });

  describe('classifyDepartment', () => {
    it('should classify network issues correctly', async () => {
      mockAi.models.generateContent.mockResolvedValue({
        text: 'network',
      });
      
      const dept = await classifyDepartment('VPN connection timeout');
      expect(dept).toBe('network');
    });

    it('should default to endpoint for unclassified issues', async () => {
      mockAi.models.generateContent.mockResolvedValue({
        text: 'endpoint',
      });
      
      const dept = await classifyDepartment('Random issue');
      expect(dept).toBe('endpoint');
    });

    it('should handle errors gracefully', async () => {
      mockAi.models.generateContent.mockRejectedValue(new Error('API error'));
      
      const dept = await classifyDepartment('Any issue');
      expect(dept).toBe('endpoint');
    });
  });

  describe('runTicketAnalysisPipeline', () => {
    it('should analyze ticket description and update ticket', async () => {
      const ticketId = 'ticket123';
      const description = 'Test ticket description';
      
      mockAi.models.generateContent.mockResolvedValue({
        text: JSON.stringify({
          category: 'bug',
          priority: 'high',
          affected_system: 'database',
          tags: ['slow', 'timeout'],
          suggestions: 'Check database connection',
        }),
      });

      mockQdrant.search.mockResolvedValue([]);
      
      mockAi.models.embedContent.mockResolvedValue([0.1, 0.2, 0.3]);
      
      await runTicketAnalysisPipeline(ticketId, description);
      
      // Check that analysis was set correctly
      const ticketUpdate = await import('../backend/src/models/Ticket.js');
      const updatedTicket = await ticketUpdate.Ticket.findByIdAndUpdate(ticketId, expect.any(Object));
      
      expect(updatedTicket.analysis.category).toBe('bug');
      expect(updatedTicket.analysis.priority).toBe('high');
      expect(updatedTicket.analysis.affected_system).toBe('database');
      expect(updatedTicket.analysis.tags).toEqual(['slow', 'timeout']);
      expect(updatedTicket.analysis.suggestions).toBe('Check database connection');
    });

    it('should handle Qdrant search errors', async () => {
      mockAi.models.generateContent.mockResolvedValue({
        text: JSON.stringify({ category: 'question' }),
      });
      
      mockQdrant.search.mockRejectedValue(new Error('Qdrant error'));
      
      await runTicketAnalysisPipeline('ticket123', 'description');
      
      // Should still update ticket with analysis
      const ticketUpdate = await import('../backend/src/models/Ticket.js');
      const updatedTicket = await ticketUpdate.Ticket.findByIdAndUpdate('ticket123', expect.any(Object));
      
      expect(updatedTicket.analysis.category).toBe('question');
    });

    it('should embed ticket description and search for similar tickets', async () => {
      const ticketId = 'ticket123';
      const description = 'Test description';
      
      mockAi.models.embedContent.mockResolvedValue([0.1, 0.2, 0.3]);
      
      mockQdrant.search.mockResolvedValue([
        { payload: { ticket_id: 'ticket456', description: 'similar ticket' } }
      ]);
      
      await runTicketAnalysisPipeline(ticketId, description);
      
      // Check that similar tickets were found
      const similarTickets = await import('../backend/src/models/Ticket.js');
      const updatedTicket = await ticketUpdate.Ticket.findByIdAndUpdate('ticket123', expect.any(Object));
      
      expect(updatedTicket.similar_tickets).toHaveLength(1);
      expect(updatedTicket.similar_tickets[0].ticket_id).toBe('ticket456');
    });
  });
});