import { describe, expect, it } from 'vitest';
import { sharedShellyServer, shellyClubSettings } from '@/lib/shelly-club-settings';

describe('one Shelly connection per club', () => {
  it('uses the shared club URL instead of a different court URL', () => {
    expect(sharedShellyServer(' https://club.shelly.cloud ', 'https://old.shelly.cloud')).toBe('https://club.shelly.cloud');
  });
  it('retains a legacy court URL until a shared URL is configured', () => {
    expect(sharedShellyServer(null, 'https://old.shelly.cloud')).toBe('https://old.shelly.cloud');
    expect(sharedShellyServer('', null)).toBeNull();
  });
  it('saves both shared settings from any device without device-specific fields', () => {
    expect(shellyClubSettings(' test-only-key ', ' https://club.shelly.cloud ')).toEqual({
      shelly_auth_key: 'test-only-key', shelly_server_url: 'https://club.shelly.cloud',
    });
  });
  it('does not clear the shared server when the optional URL is blank', () => {
    expect(shellyClubSettings('test-only-key', ' ').shelly_server_url).toBeUndefined();
  });
});

import { shellyKeyProblem } from '@/lib/shelly-club-settings';
describe('club Shelly Cloud key entered once at the top', () => {
  it('accepts a long key and trims around it', () => {
    expect(shellyKeyProblem(`  ${'A'.repeat(96)}  `)).toBeNull();
  });
  it('refuses an empty, short or spaced value', () => {
    expect(shellyKeyProblem(' ')).toMatch(/Paste/);
    expect(shellyKeyProblem('wifi-password')).toMatch(/too short/);
    expect(shellyKeyProblem(`${'A'.repeat(50)} ${'B'.repeat(50)}`)).toMatch(/spaces/);
  });
});
