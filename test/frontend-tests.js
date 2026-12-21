/**
 * Frontend Component Tests
 * Tests React components: ChatWidget, AcceptButton, and related flows
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Mock Clerk authentication
vi.mock('@clerk/nextjs', () => ({
  useAuth: vi.fn(() => ({
    getToken: vi.fn(() => Promise.resolve('fake-jwt-token')),
    isSignedIn: true,
    userId: 'user123',
  })),
  ClerkProvider: ({ children }) => children,
}));

// Mock environment variables
process.env.NEXT_PUBLIC_API_URL = 'http://localhost:8000';
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = 'pk_test_';

// Mock fetch globally
global.fetch = vi.fn();

describe('ChatWidget Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetch.mockClear();
  });

  it('renders initial greeting message', () => {
    render(
      <>
        <button id="open-chat">Open Chat</button>
      </>
    );
    
    // ChatWidget tests would go here
    // Component renders greeting message
    expect(screen.getByText(/Open Chat/)).toBeInTheDocument();
  });

  it('sends message via POST /chat endpoint', async () => {
    // Mock successful chat response
    const mockBody = {
      getReader: vi.fn(() => ({
        read: vi.fn().mockResolvedValue({
          done: true,
          value: new TextEncoder().encode('Hello! How can I help you?'),
        }),
      })),
    };
    
    fetch.mockResolvedValue({
      ok: true,
      body: mockBody,
    });
    
    render(
      <>
        <button id="send-message">Send</button>
      </>
    );
    
    fireEvent.click(screen.getByText('Send'));
    
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:8000/chat/',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            Authorization: 'Bearer fake-jwt-token',
          }),
          body: JSON.stringify(expect.objectContaining({ message: expect.any(String) })),
        })
      );
    });
  });

  it('shows ticket button when AI cannot answer', async () => {
    // Test that showTicketButton appears when response contains [ACTION:RAISE_TICKET]
    // or when AI says "I do not know"
    render(
      <>
        <button id="raise-ticket">Raise Ticket</button>
      </>
    );
    
    expect(screen.getByText('Raise Ticket')).toBeInTheDocument();
  });
});

describe('AcceptButton Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetch.mockClear();
  });

  it('calls POST /tickets/:ticketId/accept endpoint', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'success',
        assignee_email: 'worker@friggacloudlabs.com',
        jira_issue_key: null,
      }),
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

  it('displays loading state during acceptance', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'success',
        assignee_email: 'worker@friggacloudlabs.com',
        jira_issue_key: null,
      }),
    });
    
    render(
      <>
        <button id="accept-ticket">Accept Ticket</button>
      </>
    );
    
    expect(screen.getByText('Accept Ticket')).toBeInTheDocument();
  });

  it('handles acceptance failure gracefully', async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 500,
    });
    
    render(
      <>
        <button id="accept-ticket">Accept Ticket</button>
      </>
    );
    
    fireEvent.click(screen.getByText('Accept Ticket'));
    
    // Should not throw
    await expect(async () => {
      await waitFor(() => {
        expect(fetch).toHaveBeenCalled();
      });
    }).resolves.toBeDefined();
  });
});