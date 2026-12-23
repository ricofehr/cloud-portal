import { describe, expect, it } from 'vitest';
import { emptyFirewallForm, type FirewallForm, firewallFormErrors, fromFirewall, PORTS_ONLY_ON_TCP_UDP, toFirewall } from './firewalls';
import { FIREWALL_RANGE_RULE, PORT_RULE } from './ranges';

const form = (overrides: Partial<FirewallForm> = {}): FirewallForm => ({
  ...emptyFirewallForm('net-a'),
  name: 'allow-ssh',
  protocols: 'tcp:22',
  ...overrides,
});

describe('firewallFormErrors', () => {
  it('accepts a valid ingress rule', () => {
    expect(firewallFormErrors(form({ sourceRanges: '10.30.0.0/24', targetTags: ['ssh'] }))).toEqual({});
  });

  it.each(['icmp:22', 'all:80'])('refuses ports on %s', (protocols) => {
    expect(firewallFormErrors(form({ protocols })).protocols).toBe(PORTS_ONLY_ON_TCP_UDP);
  });

  it.each(['tcp:ssh', 'tcp:22:80'])('refuses the malformed ports of %s', (protocols) => {
    expect(firewallFormErrors(form({ protocols })).protocols).toBe(PORT_RULE);
  });

  it('accepts a bare address as a range', () => {
    expect(firewallFormErrors(form({ sourceRanges: '203.0.113.7' }))).toEqual({});
    expect(firewallFormErrors(form({ sourceRanges: '203.0.113.256' })).ranges).toBe(FIREWALL_RANGE_RULE);
  });

  it('refuses an unknown protocol and an empty list', () => {
    expect(firewallFormErrors(form({ protocols: 'sctp' })).protocols).toBeDefined();
    expect(firewallFormErrors(form({ protocols: ' ' })).protocols).toBeDefined();
    expect(firewallFormErrors(form({ protocols: '', allProtocols: true })).protocols).toBeUndefined();
  });

  it.each(['-1', '65536', '1.5', ''])('refuses priority %s', (priority) => {
    expect(firewallFormErrors(form({ priority })).priority).toBeDefined();
  });

  it('refuses a bad range or tag', () => {
    expect(firewallFormErrors(form({ sourceRanges: '10.30.0.1/24' })).ranges).toBe(FIREWALL_RANGE_RULE);
    expect(firewallFormErrors(form({ targetTags: ['Bad_Tag'] })).tags).toBeDefined();
  });

  it('checks only the fields of the direction', () => {
    expect(firewallFormErrors(form({ direction: 'EGRESS', sourceRanges: 'nonsense', sourceTags: ['Bad'] }))).toEqual({});
    expect(firewallFormErrors(form({ direction: 'EGRESS', destinationRanges: 'nonsense' })).ranges).toBe(FIREWALL_RANGE_RULE);
  });
});

describe('toFirewall', () => {
  it('builds an ingress rule with every list present', () => {
    expect(toFirewall('p1', form({ protocols: 'tcp:22,8000-8080\nicmp', sourceRanges: '10.30.0.0/24, 203.0.113.0/24' }))).toEqual({
      name: 'allow-ssh',
      description: '',
      network: 'projects/p1/global/networks/net-a',
      direction: 'INGRESS',
      priority: 1000,
      allowed: [{ IPProtocol: 'tcp', ports: ['22', '8000-8080'] }, { IPProtocol: 'icmp' }],
      targetTags: [],
      sourceRanges: ['10.30.0.0/24', '203.0.113.0/24'],
      sourceTags: [],
      disabled: false,
    });
  });

  it('builds an egress deny rule without source fields', () => {
    const rule = toFirewall('p1', form({ direction: 'EGRESS', action: 'deny', allProtocols: true, sourceRanges: '10.30.0.0/24', destinationRanges: '203.0.113.0/24' }));
    expect(rule.denied).toEqual([{ IPProtocol: 'all' }]);
    expect(rule.allowed).toBeUndefined();
    expect(rule.destinationRanges).toEqual(['203.0.113.0/24']);
    expect(rule).not.toHaveProperty('sourceRanges');
    expect(rule).not.toHaveProperty('sourceTags');
  });

  it('round-trips through fromFirewall', () => {
    const original = form({ protocols: 'tcp:22\nudp', sourceRanges: '10.30.0.0/24', sourceTags: ['web'], targetTags: ['db'], disabled: true, priority: '10' });
    expect(fromFirewall(toFirewall('p1', original))).toEqual({ ...original, sourceRanges: '10.30.0.0/24' });
  });
});
