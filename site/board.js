// Shipboard board logic. Pure functions: every change returns a new board, nothing touches the DOM.

export const COLUMNS = ['idea', 'doing', 'shipped'];
export const COLUMN_TITLES = { idea: 'Idea', doing: 'Doing', shipped: 'Shipped' };
export const STORAGE_KEY = 'shipboard.v1';

export function createBoard() {
  return { nextId: 1, cards: [] };
}

export function isColumn(column) {
  return COLUMNS.includes(column);
}

export function addCard(board, title, column = 'idea', now = new Date()) {
  const clean = String(title ?? '').trim();
  if (!clean) throw new Error('title is required');
  if (!isColumn(column)) throw new Error(`unknown column: ${column}`);
  const card = { id: board.nextId, title: clean, column, createdAt: now.toISOString() };
  return { nextId: board.nextId + 1, cards: [...board.cards, card] };
}

export function renameCard(board, id, title) {
  const cards = board.cards.map((card) => (card.id === id ? { ...card, title } : card));
  return { ...board, cards };
}

export function moveCard(board, id, column) {
  if (!isColumn(column)) throw new Error(`unknown column: ${column}`);
  const cards = board.cards.map((card) => (card.id === id ? { ...card, column } : card));
  return { ...board, cards };
}

export function removeCard(board, id) {
  return { ...board, cards: board.cards.filter((card) => card.id !== id) };
}

export function cardsIn(board, column) {
  return board.cards.filter((card) => card.column === column);
}

export function countByColumn(board) {
  return Object.fromEntries(COLUMNS.map((column) => [column, cardsIn(board, column).length]));
}

// The next column to the left or right, or null at the edge of the board.
export function neighbourColumn(column, direction) {
  const index = COLUMNS.indexOf(column) + (direction === 'right' ? 1 : -1);
  return COLUMNS[index] ?? null;
}

export function loadBoard(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return createBoard();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.cards) || !Number.isInteger(parsed?.nextId)) return createBoard();
    const cards = parsed.cards.filter((card) => Number.isInteger(card?.id) && typeof card.title === 'string' && isColumn(card.column));
    return { nextId: parsed.nextId, cards };
  } catch {
    return createBoard();
  }
}

export function saveBoard(storage, board) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(board));
}

// Text for the footer: the commit and time of the deployment, or "local build" when running from a checkout.
export function describeVersion(version) {
  if (!version || !version.sha || version.sha === 'local') return 'local build';
  const when = version.builtAt ? ` · deployed ${version.builtAt}` : '';
  return `v${String(version.sha).slice(0, 7)}${when}`;
}
