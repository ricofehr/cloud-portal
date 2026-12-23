import { expect, test } from 'vitest';
import { isValidResourceName, nameOf } from './names';

test.each(['a', 'web-1', 'a'.repeat(63), 'db0'])('%s is a valid resource name', (name) => {
  expect(isValidResourceName(name)).toBe(true);
});

test.each(['', '1web', 'Web', 'web-', 'web_1', 'a'.repeat(64)])('%s is not a valid resource name', (name) => {
  expect(isValidResourceName(name)).toBe(false);
});

test('the name of a resource is the last segment of its link', () => {
  expect(nameOf('https://gateway.example.com/compute/v1/projects/p/zones/us-central1-a')).toBe('us-central1-a');
  expect(nameOf('e2-small')).toBe('e2-small');
  expect(nameOf(undefined)).toBe('');
});
