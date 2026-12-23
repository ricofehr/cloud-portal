import { describe, expect, it } from 'vitest';
import { isFirewallRange, isIpv4Range, isPortSpec, isSubnetworkRange } from './ranges';

describe('isSubnetworkRange', () => {
  it.each(['10.30.0.0/24', '10.0.0.0/8', '203.0.113.8/29'])('accepts %s', (range) => {
    expect(isSubnetworkRange(range)).toBe(true);
  });

  it.each(['10.30.0.1/24', '10.30.0.0/30', '10.0.0.0/7', 'fd00::/64', '10.30.0/24', '256.0.0.0/8', '010.0.0.0/8', '10.30.0.0'])(
    'refuses %s',
    (range) => {
      expect(isSubnetworkRange(range)).toBe(false);
    },
  );
});

describe('isIpv4Range', () => {
  it('accepts the whole address space and single addresses', () => {
    expect(isIpv4Range('0.0.0.0/0')).toBe(true);
    expect(isIpv4Range('203.0.113.7/32')).toBe(true);
  });

  it('refuses a prefix above 32', () => {
    expect(isIpv4Range('203.0.113.7/33')).toBe(false);
  });
});

describe('isFirewallRange', () => {
  it('reads a bare address as its /32', () => {
    expect(isFirewallRange('203.0.113.7')).toBe(true);
    expect(isFirewallRange('203.0.113.0/24')).toBe(true);
    expect(isFirewallRange('203.0.113.7/24')).toBe(false);
    expect(isFirewallRange('fd00::1')).toBe(false);
  });
});

describe('isPortSpec', () => {
  it.each(['22', '0', '65535', '8000-8080', '80-80'])('accepts %s', (port) => {
    expect(isPortSpec(port)).toBe(true);
  });

  it.each(['65536', '-1', '80-', '90-80', 'ssh', '1-2-3', '022', ''])('refuses %s', (port) => {
    expect(isPortSpec(port)).toBe(false);
  });
});
