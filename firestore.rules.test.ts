import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesText = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules includes default deny safety net and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces verified users, isValidId, and validation blueprints', () => {
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidUserProfile\(data, userId\)/);
  assert.match(rulesText, /function isValidWatchlistItem\(data, userId, itemId\)/);
  assert.match(rulesText, /function isValidPriceAlert\(data, userId, alertId\)/);
  assert.match(rulesText, /function isValidNotification\(data, userId, notificationId\)/);
  assert.match(rulesText, /function isValidSearchHistory\(data, userId, entryId\)/);
});

test('firestore.rules blocks self-assigned admin role and enforces request.time', () => {
  assert.match(rulesText, /incoming\(\)\.role == 'user'/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /resource\.data\.userId == request\.auth\.uid/);
});
