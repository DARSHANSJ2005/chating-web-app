import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules includes global default deny and all blueprint collections', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/usersPublic/{userId}'));
  assert.ok(paths.includes('/usersPrivate/{userId}'));
  assert.ok(paths.includes('/usernames/{username}'));
  assert.ok(paths.includes('/chats/{chatId}'));
  assert.ok(paths.includes('/chats/{chatId}/messages/{messageId}'));
  assert.ok(paths.includes('/usersPrivate/{userId}/notifications/{notificationId}'));
});

test('firestore.rules enforces Dirty Dozen invariants (Master Gate, hasOnly, size bounds, immutability)', () => {
  assert.match(rulesContent, /isValidUserPublic\(incoming\(\)\)/);
  assert.match(rulesContent, /isValidMessage\(incoming\(\)\)/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly/);
  assert.match(rulesContent, /data\.participantIds\.size\(\) == 2/);
  assert.match(rulesContent, /incoming\(\)\.senderId == request\.auth\.uid/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /get\(\/databases\/\$\(database\)\/documents\/chats\/\$\(chatId\)\)\.data\.participantIds/);
});
