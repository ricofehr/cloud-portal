import { describe, expect, it } from 'vitest';
import { accessConfigFor, accessConfigOf, type Instance } from './instances';

describe('accessConfigFor', () => {
  it('asks for nothing, an ephemeral address or a static one', () => {
    expect(accessConfigFor({ kind: 'none' })).toBeUndefined();
    expect(accessConfigFor({ kind: 'ephemeral' })).toEqual({ name: 'External NAT', type: 'ONE_TO_ONE_NAT' });
    expect(accessConfigFor({ kind: 'static', address: '203.0.113.5' })).toEqual({
      name: 'External NAT',
      type: 'ONE_TO_ONE_NAT',
      natIP: '203.0.113.5',
    });
  });
});

describe('accessConfigOf', () => {
  it('reads the access configuration of the interface', () => {
    const instance: Instance = { name: 'vm', zone: 'z', networkInterfaces: [{ accessConfigs: [{ name: 'External NAT', natIP: '203.0.113.5' }] }] };
    expect(accessConfigOf(instance)?.natIP).toBe('203.0.113.5');
    expect(accessConfigOf({ name: 'vm', zone: 'z', networkInterfaces: [{}] })).toBeUndefined();
  });
});
