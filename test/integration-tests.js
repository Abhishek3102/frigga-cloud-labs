/**
 * Integration Workflow Tests
 * Tests end-to-end workflow from user to department worker
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { waitFor } from '@testing-library/react';

// Mock dependencies
vi.mock('@clerk/nextjs', () => ({
  useAuth: vi.fn(() => ({
    getToken: vi.fn(() => Promise.resolve('fake-jwt-token')),
    isSignedIn: true,
    userId: 'user123',
  })),
  ClerkProvider: ({ children }) => children,
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(),
  models: {
    generateContentStream: vi.fn(),
    generateContent: vi.fn(),
    embedContent: vi.fn(),
  },
}));

vi.mock('@upstash/redis', () => ({
  Redis: vi.fn(() => ({
    rpush: vi.fn().mockResolvedValue(undefined),
    ltrim: vi.fn().mockResolvedValue(undefined),
    expire: vi.fn().mockResolvedValue(undefined),
  })),
  getRedis: vi.fn(() => ({
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../backend/src/services/aiService.js', () => ({
  getEmbedding: vi.fn(),
  classifyDepartment: vi.fn(),
  runTicketAnalysisPipeline: vi.fn(),
}));

vi.mock('../backend/src/models/Ticket.js', () => ({
  create: vi.fn().mockResolvedValue({ _id: 'ticket123', toJSON: () => ({ id: 'ticket123' }) }),
  findById: vi.fn().mockResolvedValue({ _id: 'ticket123', toJSON: () => ({ id: 'ticket123' }) }),
  findByIdAndUpdate: vi.fn().mockResolvedValue({}),
}));

vi.mock('../backend/src/routes/tickets.js', () => ({
  createTicketSchema: vi.fn(() => 
    require('zod').object({
      title: require('zod').string().trim().min(1, 'Title is required').max(200),
      description: require('zod').string().trim().min(1, 'Description is required').max(5000),
      department: require('zod').string().trim().max(50).optional().nullable(),
    })
  ),
}));

describe('Integration Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('user creates ticket via chat widget', async () => {
    // Mock API responses
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ticket_id: 'ticket123', status: 'pending_analysis' }),
    });

    // Mock chat widget behavior
    render(
      <>
        <button id="send-message">Send</button>
        <input type="text" value="Test issue" />
        <button id="send-message">Send</button>
      </>
    );

    fireEvent.change(screen.getByPlaceholderText('Ask for help or "find my tickets"...'), {
      target: { value: 'Test issue' },
    });
    fireEvent.click(screen.getByText('Send'));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:8000/tickets/',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer fake-jwt-token',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify(expect.objectContaining({
            title: 'Test issue',
            description: 'Test issue',
          }),
        })
      );
    });
  });

  it('department worker accepts ticket', async () => {
    // Mock ticket creation
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ticket_id: 'ticket123', status: 'pending_analysis' }),
    });

    // Mock ticket acceptance
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'success', assignee_email: 'worker@friggacloudlabs.com' }),
    });

    render(
      <>
        <button id="accept-ticket">Accept Ticket</button>
      </>
    );

    fireEvent.click(screen.getByText('Accept Ticket'));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:8000/tickets/ticket123/accept',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer fake-jwt-token',
          }),
        })
      );
    });
  });

  it('end-to-end workflow: user to department worker', async () => {
    // Mock initial chat response
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ 
        getReader: () => ({
          read: vi.fn().mockResolvedValue({
            done: true,
            value: new TextEncoder().encode('I do not know')
          }),
        }),
      }),
    });

    // Mock ticket creation
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ticket_id: 'ticket123', status: 'pending_analysis' }),
    });

    // Mock AI analysis pipeline
    const { runTicketAnalysisPipeline } = await import('../backend/src/services/aiService.js');
    runTicketAnalysisPipeline.mockResolvedValue(undefined);

    // Mock ticket acceptance
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'success', assignee_email: 'worker@friggacloudlabs.com' }),
    });

    // Render components
    render(
      <>
        <button id="send-message">Send</button>
        <input type="text" value="Test issue" />
        <button id="send-message">Send</button>
        <button id="accept-ticket">Accept Ticket</button>
      </>
    );

    // Send message
    fireEvent.change(screen.getByPlaceholderText('Ask for help or "find my tickets"...'), {
      target: { value: 'Test issue' },
    });
    fireEvent.click(screen.getByText('Send'));

    // Wait for ticket creation response
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:8000/tickets/',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer fake-jwt-token',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify(expect.objectContaining({
            title: 'Test issue',
            description: 'Test issue',
          })),
        })
      );
    });

    // Accept ticket
    fireEvent.click(screen.getByText('Accept Ticket'));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:8000/tickets/ticket123/accept',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer fake-jwt-token',
          }),
        })
      );
    });

    // Verify all steps occurred
    expect(runTicketAnalysisPipeline).toHaveBeenCalled();
    expect(runTicketAnalysisPipeline).toHaveBeenCalledWith('ticket123', 'Test issue');
  });
});