import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COLUMNS,
  STORAGE_KEY,
  addCard,
  cardsIn,
  countByColumn,
  createBoard,
  describeVersion,
  loadBoard,
  moveCard,
  neighbourColumn,
  removeCard,
  renameCard,
  saveBoard,
} from '../site/board.js';

const NOW = new Date('2026-01-02T03:04:05.000Z');

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

test('addCard trims the title and puts the card in the idea column', () => {
  const board = addCard(createBoard(), '  Ship it  ', 'idea', NOW);
  assert.deepEqual(board.cards, [{ id: 1, title: 'Ship it', column: 'idea', createdAt: NOW.toISOString() }]);
  assert.equal(board.nextId, 2);
});

test('addCard rejects a blank title and an unknown column', () => {
  assert.throws(() => addCard(createBoard(), '   '), /title is required/);
  assert.throws(() => addCard(createBoard(), 'x', 'later'), /unknown column/);
});

test('moveCard changes the column and keeps the other cards', () => {
  let board = addCard(createBoard(), 'one', 'idea', NOW);
  board = addCard(board, 'two', 'idea', NOW);
  board = moveCard(board, 1, 'doing');
  assert.deepEqual(cardsIn(board, 'doing').map((c) => c.title), ['one']);
  assert.deepEqual(cardsIn(board, 'idea').map((c) => c.title), ['two']);
  assert.throws(() => moveCard(board, 1, 'later'), /unknown column/);
});

test('renameCard changes the title of one card', () => {
  let board = addCard(createBoard(), 'old', 'idea', NOW);
  board = renameCard(board, 1, 'new');
  assert.equal(board.cards[0].title, 'new');
});

test('removeCard drops the card and countByColumn counts every column', () => {
  let board = addCard(createBoard(), 'a', 'idea', NOW);
  board = addCard(board, 'b', 'doing', NOW);
  board = addCard(board, 'c', 'shipped', NOW);
  assert.deepEqual(countByColumn(board), { idea: 1, doing: 1, shipped: 1 });
  board = removeCard(board, 2);
  assert.deepEqual(countByColumn(board), { idea: 1, doing: 0, shipped: 1 });
});

test('neighbourColumn stops at the edges of the board', () => {
  assert.equal(neighbourColumn('idea', 'left'), null);
  assert.equal(neighbourColumn('idea', 'right'), 'doing');
  assert.equal(neighbourColumn('shipped', 'right'), null);
  assert.deepEqual(COLUMNS, ['idea', 'doing', 'shipped']);
});

test('saveBoard and loadBoard round-trip; corrupt data gives an empty board', () => {
  const storage = memoryStorage();
  const board = addCard(createBoard(), 'kept', 'idea', NOW);
  saveBoard(storage, board);
  assert.deepEqual(loadBoard(storage), board);
  assert.deepEqual(loadBoard(memoryStorage({ [STORAGE_KEY]: '{not json' })), createBoard());
  assert.deepEqual(loadBoard(memoryStorage({ [STORAGE_KEY]: '{"cards":"x","nextId":1}' })), createBoard());
});

test('describeVersion shows the short commit and the deploy time', () => {
  assert.equal(describeVersion({ sha: 'local', builtAt: null }), 'local build');
  assert.equal(describeVersion(null), 'local build');
  assert.equal(describeVersion({ sha: '0123456789abcdef', builtAt: '2026-01-02 03:04 UTC' }), 'v0123456 · deployed 2026-01-02 03:04 UTC');
});
