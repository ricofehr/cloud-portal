import { describe, expect, it } from 'vitest';
import { coverageLabel, coverageOf, deletesRouter, natAddress, natBody, natRows, type Router, routersWithoutNat } from './routers';

const LINK = 'https://gateway.example.com/compute/v1/projects/p1';
const router = (name: string, overrides: Partial<Router> = {}): Router => ({
  name,
  region: `${LINK}/regions/us-central1`,
  network: `${LINK}/global/networks/net-a`,
  ...overrides,
});

describe('natBody', () => {
  it('covers every subnetwork with automatic addresses', () => {
    expect(natBody('p1', 'us-central1', 'nat-a', { all: true })).toEqual({
      name: 'nat-a',
      natIpAllocateOption: 'AUTO_ONLY',
      sourceSubnetworkIpRangesToNat: 'ALL_SUBNETWORKS_ALL_IP_RANGES',
      subnetworks: [],
    });
  });

  it('lists chosen subnetworks by link with all their ranges', () => {
    expect(natBody('p1', 'us-central1', 'nat-a', { all: false, subnetworks: ['sub-a'] })).toMatchObject({
      sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS',
      subnetworks: [{ name: 'projects/p1/regions/us-central1/subnetworks/sub-a', sourceIpRangesToNat: ['ALL_IP_RANGES'] }],
    });
  });
});

describe('coverage', () => {
  it('reads the subnetworks a NAT lists by name', () => {
    const nat = { name: 'n', sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS', subnetworks: [{ name: `${LINK}/regions/us-central1/subnetworks/sub-a` }] };
    expect(coverageOf(nat)).toEqual({ all: false, subnetworks: ['sub-a'] });
    expect(coverageLabel(nat)).toBe('sub-a');
    expect(coverageLabel({ name: 'n', sourceSubnetworkIpRangesToNat: 'ALL_SUBNETWORKS_ALL_IP_RANGES' })).toBe('All subnetworks');
  });
});

describe('deletesRouter', () => {
  it('deletes a router holding only the NAT', () => {
    expect(deletesRouter(router('r', { nats: [{ name: 'n' }] }))).toBe(true);
    expect(deletesRouter(router('r', { nats: [{ name: 'n' }], bgp: {} }))).toBe(true);
  });

  it('keeps a router holding BGP settings', () => {
    expect(deletesRouter(router('r', { nats: [{ name: 'n' }], bgp: { asn: 64512 } }))).toBe(false);
  });
});

describe('routers and NAT rows', () => {
  it('lists one row per NAT and offers only NAT-less routers of the network and region', () => {
    const routers = [
      router('with-nat', { nats: [{ name: 'n' }] }),
      router('free'),
      router('other-network', { network: `${LINK}/global/networks/net-b` }),
      router('other-region', { region: `${LINK}/regions/europe-west1` }),
    ];
    expect(natRows(routers).map((row) => row.router.name)).toEqual(['with-nat']);
    expect(routersWithoutNat(routers, 'net-a', 'us-central1').map((found) => found.name)).toEqual(['free']);
  });

  it('reads the NAT address from the router status', () => {
    const status = { result: { natStatus: [{ name: 'n', autoAllocatedNatIps: ['203.0.113.20'] }] } };
    expect(natAddress(status, 'n')).toBe('203.0.113.20');
    expect(natAddress({ result: { natStatus: [{ name: 'n' }] } }, 'n')).toBeUndefined();
  });
});
