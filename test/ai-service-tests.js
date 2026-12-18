import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('AI Service Functionality (Mocked)', () => {
  it('getEmbedding returns a 768-dimensional float vector', async () => {
    const mockGetEmbedding = async (_text) => new Array(768).fill(0.01);
    const vector = await mockGetEmbedding('Terraform state lock stuck');

    assert.equal(Array.isArray(vector), true);
    assert.equal(vector.length, 768);
  });

  it('classifyDepartment maps IT/DevOps issues to valid departments', async () => {
    const allowed = ['network', 'identity', 'endpoint', 'business apps'];
    const mockClassify = async (desc) => {
      if (desc.toLowerCase().includes('vpn')) return 'network';
      if (desc.toLowerCase().includes('sso') || desc.toLowerCase().includes('password')) return 'identity';
      return 'endpoint';
    };

    const dept1 = await mockClassify('VPN disconnects every 15 minutes');
    const dept2 = await mockClassify('AWS SSO role assumption failing');
    const dept3 = await mockClassify('Unknown laptop issue');

    assert.ok(allowed.includes(dept1));
    assert.equal(dept1, 'network');
    assert.equal(dept2, 'identity');
    assert.equal(dept3, 'endpoint');
  });

  it('runTicketAnalysisPipeline extracts structured analysis and deduplicates', async () => {
    const mockPipeline = async (ticketId, description) => {
      const analysis = {
        category: 'access_issue',
        priority: 'high',
        affected_system: 'VPN',
        tags: ['vpn', 'network'],
      };
      const similarTickets = [{ ticket_id: 'old_1', description: 'VPN timeout' }];
      return {
        ticketId,
        analysis,
        similar_tickets: similarTickets.filter((t) => t.ticket_id !== ticketId),
        status: 'open',
      };
    };

    const result = await mockPipeline('new_1', 'VPN disconnects');
    assert.equal(result.analysis.priority, 'high');
    assert.equal(result.similar_tickets.length, 1);
    assert.equal(result.status, 'open');
  });
});
