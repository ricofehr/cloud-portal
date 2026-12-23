export const SUBNETWORK_RANGE_RULE =
  'An IPv4 range in CIDR notation from /8 to /29, written at its network address, for example 10.30.0.0/24.';

export const FIREWALL_RANGE_RULE =
  'IPv4 addresses, or ranges in CIDR notation written at their network address, for example 203.0.113.7 or 203.0.113.0/24.';

export const PORT_RULE = 'A port from 0 to 65535, or a range written low-high such as 8000-8080.';

/** The 32-bit value of a dotted-quad IPv4 address, or nothing when the text is not one. */
function addressValue(text: string): number | undefined {
  const parts = text.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^(0|[1-9][0-9]{0,2})$/.test(part) || Number(part) > 255)) return undefined;
  return parts.reduce((value, part) => value * 256 + Number(part), 0);
}

/** Whether `text` is an IPv4 CIDR block with a prefix in [minPrefix, maxPrefix] and no host bit set. */
export function isIpv4Range(text: string, minPrefix = 0, maxPrefix = 32): boolean {
  const match = /^([0-9.]+)\/(0|[1-9][0-9]?)$/.exec(text.trim());
  if (!match) return false;
  const address = addressValue(match[1]!);
  const prefix = Number(match[2]);
  if (address === undefined || prefix < minPrefix || prefix > maxPrefix) return false;
  const hostSize = 2 ** (32 - prefix);
  return address % hostSize === 0;
}

/** A firewall range: a CIDR block, or a bare address standing for its /32. */
export function isFirewallRange(text: string): boolean {
  return isIpv4Range(text.includes('/') ? text : `${text}/32`);
}

export function isSubnetworkRange(text: string): boolean {
  return isIpv4Range(text, 8, 29);
}

const isPortNumber = (text: string) => /^(0|[1-9][0-9]{0,4})$/.test(text) && Number(text) <= 65535;

/** Whether `text` is a port or a `low-high` port range. */
export function isPortSpec(text: string): boolean {
  const [low, high, ...rest] = text.trim().split('-');
  if (rest.length > 0 || low === undefined || !isPortNumber(low)) return false;
  return high === undefined || (isPortNumber(high) && Number(high) >= Number(low));
}
